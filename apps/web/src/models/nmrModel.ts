import {logUnitFactor,unitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {spectrumReader} from '../../../../src/geolab/log_spectra.ts';
import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {NmrBasis,NmrEquation,NmrInput,NmrResult} from '../adapters/compute/nmrPermeability.ts';
import type {CoreLink} from '../logs/coreOverlay.ts';
import type {LogSource,SourceSpectrum} from '../logs/logSource.ts';
import {spectrumTrack,timeScale} from '../logs/trackModel.ts';
import type {Interval,Track,TrackMark} from '../logs/trackModel.ts';
import type {PlotLine} from './modelTables.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';
import {keepFit,nmrCoreFields} from './nmrCore.ts';
import type {CoreFitSettings,FittedCoefficient,NmrCore,StoredFit} from './nmrCore.ts';
import {clearCurve,curveOptions,readInterval,shorten,typed} from './logInput.ts';
import {cellText,makeTable,placeValues} from './logTable.ts';
import type {Translate} from './logTable.ts';
import type {coreOverlay} from './permeabilityLogModel.ts';
import type {PreparedSaturation} from './saturationModel.ts';

const MD=unitFactor('absolute_permeability_m2','mD')!,porosityQuantity='porosity_fraction',boundQuantity='bound_fluid_fraction',timeQuantity='relaxation_time_s';
export const nmrBases:Record<NmrBasis,string>={total:'Total, with clay water',effective:'Effective, without clay water'};
export type NmrParameter='coefficient'|'m'|'n'|'cutoff'|'clayCutoff'|'firstEdge';
/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type NmrSettings={
  equation:NmrEquation;/** `spectrum:<id>` or `curves`. Empty means not chosen. */input:string;
  /** Positions in the file. Zero means not chosen. Only the `curves` input reads them. */porosity:number;/** Only for Coates. */bound:number;/** Mean T2, only for SDR. */relaxation:number;
  /** Whether porosity and bound fluid hold clay water. Only the person knows it. */basis:NmrBasis|'';
  values:Readonly<Record<NmrParameter,string>>;from:string;to:string;
  /** The user has checked the values for this interval. */confirmed:boolean;
  /** Core of the well for the depth plot. Chosen only by the person. */well?:CoreLink;/** How the coefficient is fitted to it. */fit?:CoreFitSettings;fitted?:FittedCoefficient;
};
export const defaultNmr:NmrSettings={equation:'coates',input:'',porosity:0,bound:0,relaxation:0,basis:'',values:{coefficient:'',m:'4',n:'2',cutoff:'',clayCutoff:'3',firstEdge:''},from:'',to:'',confirmed:false};
/** Usual values. They only fill the fields. Published coefficients of carbonates differ too much to give one. */
export const nmrRocks:Record<NmrEquation,Record<string,{label:string;values:Partial<NmrSettings['values']>&{coefficient:string}}>>={coates:{
  sandstone:{label:'Sandstone',values:{coefficient:'10',cutoff:'33',clayCutoff:'3'}},
  carbonate:{label:'Carbonate',values:{coefficient:'',cutoff:'92',clayCutoff:'3'}}},sdr:{sandstone:{label:'Sandstone',values:{coefficient:'4'}}}};

export const nmrPorosities=(source:LogSource)=>curveOptions(source,porosityQuantity);
export const boundCurves=(source:LogSource)=>curveOptions(source,boundQuantity);
export const timeCurves=(source:LogSource)=>curveOptions(source,timeQuantity);
/** The second curve of an equation. */
const secondCurves=(source:LogSource,equation:NmrEquation)=>equation==='sdr'?timeCurves(source):boundCurves(source);
/** Amplitudes of other units are not volumes of fluid. */
export const nmrSpectra=(source:LogSource)=>source.spectra.filter(({unit})=>logUnitFactor(porosityQuantity,unit)!==undefined);
export const timed=(spectrum:SourceSpectrum)=>spectrum.edgesMs!==null;
export const spectrumId=(input:string)=>input.startsWith('spectrum:')?input.slice('spectrum:'.length):undefined;
/** Something of the file that the model can read. */
export const hasNmr=(source:LogSource,equation:NmrEquation='coates')=>nmrSpectra(source).length>0||nmrPorosities(source).length>0&&secondCurves(source,equation).length>0;
/** Only what is clear is filled: a single spectrum with known times, or a single declared pair of curves. */
export function suggestNmr(source:LogSource,equation:NmrEquation='coates'):NmrSettings{
  const spectra=nmrSpectra(source).filter(timed),porosity=clearCurve(source,porosityQuantity);
  if(equation==='sdr'){
    // A ready mean is made from the detailed spectrum, which a file with a few bins no longer has.
    const relaxation=clearCurve(source,timeQuantity),input=porosity&&relaxation?'curves':spectra.length===1?'spectrum:'+spectra[0].id:'';
    return {...defaultNmr,equation,porosity,relaxation,input,basis:spectrumId(input)===undefined?'':'total'};
  }
  const bound=clearCurve(source,boundQuantity);
  return {...defaultNmr,porosity,bound,input:spectra.length===1?'spectrum:'+spectra[0].id:!spectra.length&&boundCurves(source).length?'curves':''};
}
/** `open` tells that the first bin of the spectrum has no lower boundary. */
export const nmrParameters=({equation,input,basis}:Pick<NmrSettings,'equation'|'input'|'basis'>,open=false):NmrParameter[]=>equation==='sdr'?[...open?['firstEdge' as const]:[],'coefficient','m','n']:[...spectrumId(input)!==undefined?['cutoff' as const,...basis==='effective'?['clayCutoff' as const]:[]]:[],'coefficient','m','n'];

/** Separate amplitudes of an interval as fractions, one array for each bin. */
function amplitudes(source:LogSource,spectrum:SourceSpectrum){
  const read=spectrumReader(source.logs,spectrum),factor=logUnitFactor(porosityQuantity,spectrum.unit)!,bins=new Float64Array(spectrum.positions.length);
  const columns=spectrum.positions.map(()=>new Float64Array(source.logs.depthsM.length).fill(NaN));
  for(let row=0;row<source.logs.depthsM.length;row++)if(read(row,bins))for(let bin=0;bin<bins.length;bin++)columns[bin][row]=bins[bin]*factor;
  return columns;
}
const read=new WeakMap<LogSource,Map<string,Float64Array[]>>();
/** The file and its spectra never change in place, so every spectrum is read once. */
function columnsOf(source:LogSource,spectrum:SourceSpectrum){
  const known=read.get(source)??new Map<string,Float64Array[]>();
  read.set(source,known);
  if(!known.has(spectrum.id))known.set(spectrum.id,amplitudes(source,spectrum));
  return known.get(spectrum.id)!;
}
const slice=(values:Float64Array,start:number,count:number,factor=1)=>Array.from(values.subarray(start,start+count),value=>Number.isNaN(value)?null:value*factor);

/** The coefficient in use is the one that was fitted. Another number or exponent is the person's own. */
export const fromCore=({fitted,values}:NmrSettings)=>fitted&&fitted.value===values.coefficient&&fitted.m===values.m&&fitted.n===values.n?fitted:undefined;
/** `core` is what `readNmrCore` has found. Core never stops the calculation of the curve. */
export type PreparedNmr=Omit<PreparedSaturation,'input'>&{input?:NmrInput;core?:NmrCore};
export function prepareNmr(source:LogSource|undefined,settings:NmrSettings,given?:NmrCore):PreparedNmr{
  const none={start:0,count:0},{basis,values,input,equation}=settings,chosen=spectrumId(input);
  if(!source)return {...none,problem:'The data of the model are not loaded.'};
  if(!input)return {...none,problem:equation==='sdr'?hasNmr(source,equation)?'Choose where mean T2 comes from.':'This file has no NMR spectrum in units of porosity and no curves of NMR porosity and mean T2.':hasNmr(source)?'Choose where bound fluid comes from.':'This file has no NMR spectrum in units of porosity and no curves of NMR porosity and bound fluid.'};
  let columns:Float64Array[],factors:number[],key:unknown,edges:(number|null)[]|undefined;
  if(chosen!==undefined){
    const spectrum=nmrSpectra(source).find(({id})=>id===chosen);
    if(!spectrum)return {...none,problem:'The spectrum is removed. Choose another input.'};
    if(!timed(spectrum))return {...none,problem:'The relaxation times of this spectrum are not known, so it cannot be used. Build it again with T2 boundaries or take curves of the file.'};
    columns=columnsOf(source,spectrum);factors=columns.map(()=>1);edges=spectrum.edgesMs!;
    key=[spectrum.positions,spectrum.kind,edges];
  }else{
    const pores=nmrPorosities(source).find(({position})=>position===settings.porosity),at=equation==='sdr'?settings.relaxation:settings.bound,second=secondCurves(source,equation).find(({position})=>position===at);
    if(!pores)return {...none,problem:'Choose the curve of NMR porosity.'};
    if(!second)return {...none,problem:equation==='sdr'?'Choose the curve of mean T2.':'Choose the curve of bound fluid.'};
    columns=[pores,second].map(({position})=>source.logs.curves[position-1].values);
    factors=[logUnitFactor(porosityQuantity,pores.unit)!,equation==='sdr'?logUnitFactor(timeQuantity,second.unit)!/.001:logUnitFactor(boundQuantity,second.unit)!];
    key=[pores.position,second.position];
  }
  const rows=readInterval(source.logs.depthsM,columns,settings.from,settings.to),{start,count,interval}=rows;
  if(rows.problem)return rows;
  const series=columns.map((column,index)=>slice(column,start,count,factors[index]));
  if(!series[0].some((_,row)=>series.every(column=>column[row]!==null)))return {...rows,problem:'There are no readings in the interval.'};
  const open=!!edges&&edges[0]===null,asked=nmrParameters(settings,open);
  if(!basis)return {...rows,problem:'Tell whether porosity is total or effective.'};
  const numbers:Partial<Record<NmrParameter,number>>={};
  for(const name of asked){
    const value=typed(values[name]);
    if(value===null)return {...rows,problem:name==='firstEdge'?'Enter the lower boundary of the first bin.':name==='coefficient'?equation==='sdr'?'Enter the coefficient a.':'Enter the coefficient C.':name==='cutoff'?'Enter the T2 cutoff of bound fluid.':name==='clayCutoff'?'Enter the T2 cutoff of clay water.':'Enter the exponents.'};
    if(value<=0)return {...rows,problem:'The values must be positive.'};
    numbers[name]=value;
  }
  if(!settings.confirmed)return {...rows,problem:'Confirm that the values fit this interval. The calculation starts after that.'};
  const {coefficient,m,n,cutoff,clayCutoff,firstEdge}=numbers,parameters={coefficient:coefficient!,m:m!,n:n!},window=typed(settings.fit?.window??''),core=window!==null&&window>0?given:undefined;
  return {...rows,interval,...core&&{core},input:{equation,basis,parameters,...core&&{core:{depths:Array.from(source.logs.depthsM.subarray(start,start+count)),window:window!,samples:core.samples.map(({logDepth,core})=>({depth:logDepth,permeability:core}))}},...edges?{spectrum:{columns:series,edges,...cutoff!==undefined&&{cutoff},...clayCutoff!==undefined&&{clayCutoff},...firstEdge!==undefined&&{firstEdge}}}:equation==='sdr'?{porosity:series[0],relaxation:series[1]}:{porosity:series[0],bound:series[1]}},
    fingerprint:hash(JSON.stringify(['nmr-permeability-1',source.id,source.checksum,equation,basis,key,start,count,asked.map(name=>numbers[name]),...core?[window,core]:[]]))};
}

/** A finished calculation with what it was made from. It is enough to draw the charts without Python. */
export type NmrStored={fingerprint:string;result:NmrResult;/** Only when core was chosen. */fit?:StoredFit;input:{source:string;start:number;interval:Interval;
  /** Settings that named the source. */from:string;/** Columns of the file, one or more of the spectrum or the two curves. */positions:number[];
  parameters:NmrInput['parameters'];/** Only for a spectrum, ms. */cutoff?:number;clayCutoff?:number;firstEdge?:number}};
export function keepNmr({fingerprint,input,start,interval,core}:PreparedNmr,{fit,...result}:NmrResult,source:LogSource,settings:NmrSettings):NmrStored{
  const spectrum=source.spectra.find(({id})=>id===spectrumId(settings.input)),given=input!;
  return {fingerprint:fingerprint!,...fit&&core&&{fit:keepFit(fit,core)},input:{source:source.id,start,interval:interval!,from:settings.input,positions:spectrum?[...spectrum.positions]:[settings.porosity,settings.equation==='sdr'?settings.relaxation:settings.bound],parameters:given.parameters,
      ...'spectrum' in given&&Object.fromEntries((['cutoff','clayCutoff','firstEdge'] as const).flatMap(name=>given.spectrum[name]===undefined?[]:[[name,given.spectrum[name]]]))},
    result:{...result,porosity:shorten(result.porosity),permeability:shorten(result.permeability),...result.equation==='sdr'?{relaxation:shorten(result.relaxation)}:{bound:shorten(result.bound),free:shorten(result.free)}} as NmrResult};
}

const names=['Depth [m]','NMR porosity [%]','Bound fluid [%]','Free fluid [%]','Permeability [mD]'] as const,sdrNames=['Depth [m]','NMR porosity [%]','Mean T2 [ms]','Permeability [mD]'] as const;
/** A row for every depth of the interval. Rows are those of the file, so a selection is seen on its depth tracks. */
export function nmrTable(model:string,name:string,source:LogSource,{input:{start},result}:NmrStored,t:Translate):IdentifiedTable{
  const log=localSourceRef(source.id),ordinals=result.permeability.map((_,index)=>String(start+index+1)),percent=(value:number|null)=>cellText(value===null?null:value*100);
  if(result.equation==='sdr')return makeTable(modelSourceId(model,'curves'),name,sdrNames,[0,1,2,3],result.permeability.map((value,index)=>[cellText(source.logs.depthsM[start+index]),percent(result.porosity[index]),cellText(result.relaxation[index]),cellText(value===null?null:value/MD)]),
    ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t);
  return makeTable(modelSourceId(model,'curves'),name,names,[0,1,2,3,4],result.permeability.map((value,index)=>[cellText(source.logs.depthsM[start+index]),percent(result.porosity[index]),percent(result.bound[index]),percent(result.free[index]),cellText(value===null?null:value/MD)]),
    ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t);
}
export function nmrLog(model:string,name:string,source:LogSource,{input,result}:NmrStored,t:Translate):LogSource{
  const curve=(position:number,name:string,unit:string,description:string,numbers:readonly (number|null)[])=>({position,name,unit,description:t(description),values:placeValues(source,input.start,numbers),shape:[1],origin:'derived' as const});
  const own={id:modelSourceId(model,'log'),name,fileName:source.fileName,checksum:'',spectra:[],images:[]},flow=result.permeability.map(value=>value===null?null:value/MD);
  if(result.equation==='sdr')return {...own,quantities:{2:timeQuantity,3:porosityQuantity},logs:{...source.logs,curves:[curve(1,'PERM_SDR','mD','Permeability by SDR, calculated',flow),
    curve(2,'T2LM','ms','Mean T2, calculated',result.relaxation),curve(3,'PHI_NMR','v/v','NMR porosity, calculated',result.porosity)]}};
  return {...own,quantities:{2:boundQuantity,3:porosityQuantity,4:porosityQuantity},
    logs:{...source.logs,curves:[curve(1,'PERM_TC','mD','Permeability by Timur and Coates, calculated',flow),
      curve(2,'BVI','v/v','Bound fluid, calculated',result.bound),curve(3,'FFI','v/v','Free fluid, calculated',result.free),curve(4,'PHI_NMR','v/v','NMR porosity, calculated',result.porosity)]}};
}
/** Two permeabilities of one file on their common depths. Rows are those of the file. */
export function nmrComparison(model:string,other:string,name:string,titles:readonly [string,string],source:LogSource,first:NmrStored,second:NmrStored,t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  const log=localSourceRef(source.id),rows:string[][]=[],ordinals:string[]=[];let low=Infinity,high=0;
  first.result.permeability.forEach((value,index)=>{
    const at=first.input.start+index,against=second.result.permeability[at-second.input.start];
    if(value===null||against===null||against===undefined)return;
    const pair=[value/MD,against/MD];low=Math.min(low,...pair);high=Math.max(high,...pair);
    rows.push([cellText(source.logs.depthsM[at]),...pair.map(cellText),cellText(pair[1]/pair[0])]);ordinals.push(String(at+1));
  });
  return {table:makeTable(modelSourceId(model,'with-'+other),name,['Depth [m]',titles[0]+' [mD]',titles[1]+' [mD]','Second divided by first'],[0,1,2,3],rows,ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t),
    lines:rows.length?[{id:'equal',name:t('Exact match'),color:'#6b7280',dash:[],x:1,y:2,points:[[low,low],[high,high]]}]:[]};
}
/** Cutoffs stand on the spectrum that they divide. */
export function nmrMarks({input}:NmrStored):TrackMark[]{
  const spectrum=spectrumId(input.from);
  return spectrum===undefined?[]:[[input.cutoff,'#b91c1c'] as const,[input.clayCutoff,'#a16207'] as const].flatMap(([value,color])=>value===undefined?[]:[{logId:input.source,position:0,spectrum,value,interval:input.interval,color,dash:[6,4]}]);
}

/** `with-<model>` puts this permeability against another one. */
export type NmrChart={title:string;kind:ChartKind;part:string};
export const comparedModel=(part:string)=>part.startsWith('with-')?part.slice('with-'.length):undefined;
export const nmrCharts:readonly NmrChart[]=[{title:'Depth plot',kind:'tracks',part:'log'},{title:'Permeability and core',kind:'crossplot',part:'core'},{title:'Table of values',kind:'table',part:'curves'}];
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function nmrChartSettings(model:string,{kind,part}:NmrChart,source:LogSource,{input,result}:NmrStored,core?:{link:CoreLink;overlay:NonNullable<ReturnType<typeof coreOverlay>>},/** Names of the two models. */compared:readonly string[]=[]):KeptSettings{
  const kept:KeptSettings=new Map();
  if(kind==='crossplot'){
    const own=localSourceRef(modelSourceId(model,part)),[x,y]=part==='core'?[2,3].map(index=>({field:fieldRef(own,index),name:nmrCoreFields[index]})):[1,2].map(index=>({field:fieldRef(own,index),name:compared[index-1]??''}));
    for(const [key,value] of Object.entries({axes:{x:x.field,y:y.field,logX:true,logY:true},axisNames:[x,y],histX:false,histY:false,scaleChosen:true}))kept.set(key,value);
    return kept;
  }
  if(kind!=='tracks')return kept;
  const id=()=>crypto.randomUUID(),log=modelSourceId(model,'log'),view=(position:number,color:string,scale:Track['curves'][number]['scale'])=>({id:id(),logId:log,position,color,scale,unit:null});
  const {p10,p90}=result.summary,low=10**(Math.floor(Math.log10(p10/MD))-1),high=10**(Math.ceil(Math.log10(p90/MD))+1),pores={left:.5,right:0,log:false},overlay=core?.overlay,spectrum=source.spectra.find(item=>item.id===spectrumId(input.from));
  const sdr=result.equation==='sdr',times=spectrum&&timeScale(spectrum);
  kept.set('tracks',[...spectrum?[{...spectrumTrack(source,spectrum),curves:sdr&&times?[view(2,'#e11d48',times)]:[]}]:sdr?[{id:id(),core:[],curves:[view(2,'#e11d48',{left:.3,right:3000,log:true})]}]:[],
    {id:id(),core:overlay?.porosity?[{id:id(),field:overlay.porosity.field,color:'#c2410c',scale:{left:.5/overlay.porosity.factor,right:0,log:false},unit:null}]:[],curves:sdr?[view(3,'#0f766e',pores)]:[view(4,'#0f766e',pores),view(2,'#7a5a1f',pores)]},
    {id:id(),core:overlay?[{id:id(),field:overlay.permeability.field,color:'#c2410c',scale:{left:low*MD/overlay.permeability.factor,right:high*MD/overlay.permeability.factor,log:true},unit:null}]:[],curves:[view(1,'#1f6fb2',{left:low,right:high,log:true})]},
  ] satisfies Track[]);
  kept.set('interval',{...input.interval});
  if(core)kept.set('link',core.link);
  return kept;
}
