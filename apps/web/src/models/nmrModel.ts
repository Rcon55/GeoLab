import {logUnitFactor} from '../../../../src/geolab/well_logs.ts';
import {spectrumReader} from '../../../../src/geolab/log_spectra.ts';
import {localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {NmrBasis,NmrEquation,NmrInput,NmrResult} from '../adapters/compute/nmrPermeability.ts';
import type {CoreLink} from '../logs/coreOverlay.ts';
import type {LogSource,SourceSpectrum} from '../logs/logSource.ts';
import {spectrumTrack} from '../logs/trackModel.ts';
import type {Interval,Track,TrackMark} from '../logs/trackModel.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';
import {clearCurve,curveOptions,readInterval,shorten,typed} from './logInput.ts';
import {cellText,makeTable,placeValues} from './logTable.ts';
import type {Translate} from './logTable.ts';
import type {coreOverlay} from './permeabilityLogModel.ts';
import type {PreparedSaturation} from './saturationModel.ts';

const MD=9.869233e-16,porosityQuantity='porosity_fraction',boundQuantity='bound_fluid_fraction';
export const nmrBases:Record<NmrBasis,string>={total:'Total, with clay water',effective:'Effective, without clay water'};
export type NmrParameter='coefficient'|'m'|'n'|'cutoff'|'clayCutoff';
/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type NmrSettings={
  equation:NmrEquation;/** `spectrum:<id>` or `curves`. Empty means not chosen. */input:string;
  /** Positions in the file. Zero means not chosen. Only the `curves` input reads them. */porosity:number;bound:number;
  /** Whether porosity and bound fluid hold clay water. Only the person knows it. */basis:NmrBasis|'';
  values:Readonly<Record<NmrParameter,string>>;from:string;to:string;
  /** The user has checked the values for this interval. */confirmed:boolean;
  /** Core of the well for the depth plot. Chosen only by the person. */well?:CoreLink;
};
export const defaultNmr:NmrSettings={equation:'coates',input:'',porosity:0,bound:0,basis:'',values:{coefficient:'',m:'4',n:'2',cutoff:'',clayCutoff:'3'},from:'',to:'',confirmed:false};
/** Usual values. They only fill the fields. No source was found for C of carbonates, so it is left empty. */
export const nmrRocks:Record<string,{label:string;values:Pick<NmrSettings['values'],'coefficient'|'cutoff'|'clayCutoff'>}>={
  sandstone:{label:'Sandstone',values:{coefficient:'10',cutoff:'33',clayCutoff:'3'}},
  carbonate:{label:'Carbonate',values:{coefficient:'',cutoff:'92',clayCutoff:'3'}}};

export const nmrPorosities=(source:LogSource)=>curveOptions(source,porosityQuantity);
export const boundCurves=(source:LogSource)=>curveOptions(source,boundQuantity);
/** Amplitudes of other units are not volumes of fluid. */
export const nmrSpectra=(source:LogSource)=>source.spectra.filter(({unit})=>logUnitFactor(porosityQuantity,unit)!==undefined);
export const timed=(spectrum:SourceSpectrum)=>spectrum.edgesMs!==null;
export const spectrumId=(input:string)=>input.startsWith('spectrum:')?input.slice('spectrum:'.length):undefined;
/** Something of the file that the model can read. */
export const hasNmr=(source:LogSource)=>nmrSpectra(source).length>0||nmrPorosities(source).length>0&&boundCurves(source).length>0;
/** Only what is clear is filled: a single spectrum with known times, or a single declared pair of curves. */
export function suggestNmr(source:LogSource):NmrSettings{
  const spectra=nmrSpectra(source).filter(timed),porosity=clearCurve(source,porosityQuantity),bound=clearCurve(source,boundQuantity);
  return {...defaultNmr,porosity,bound,input:spectra.length===1?'spectrum:'+spectra[0].id:!spectra.length&&boundCurves(source).length?'curves':''};
}
export const nmrParameters=({input,basis}:Pick<NmrSettings,'input'|'basis'>):NmrParameter[]=>[...spectrumId(input)!==undefined?['cutoff' as const,...basis==='effective'?['clayCutoff' as const]:[]]:[],'coefficient','m','n'];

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

export type PreparedNmr=Omit<PreparedSaturation,'input'>&{input?:NmrInput};
export function prepareNmr(source:LogSource|undefined,settings:NmrSettings):PreparedNmr{
  const none={start:0,count:0},{basis,values,input,equation}=settings,chosen=spectrumId(input);
  if(!source)return {...none,problem:'The data of the model are not loaded.'};
  if(!input)return {...none,problem:hasNmr(source)?'Choose where bound fluid comes from.':'This file has no NMR spectrum in units of porosity and no curves of NMR porosity and bound fluid.'};
  let columns:Float64Array[],factors:number[],key:unknown,edges:(number|null)[]|undefined;
  if(chosen!==undefined){
    const spectrum=nmrSpectra(source).find(({id})=>id===chosen);
    if(!spectrum)return {...none,problem:'The spectrum is removed. Choose another source of bound fluid.'};
    if(!timed(spectrum))return {...none,problem:'The relaxation times of this spectrum are not known, so a cutoff cannot be applied. Build it again with T2 boundaries or take a curve of bound fluid.'};
    columns=columnsOf(source,spectrum);factors=columns.map(()=>1);edges=spectrum.edgesMs!;
    key=[spectrum.positions,spectrum.kind,edges];
  }else{
    const pores=nmrPorosities(source).find(({position})=>position===settings.porosity),bound=boundCurves(source).find(({position})=>position===settings.bound);
    if(!pores)return {...none,problem:'Choose the curve of NMR porosity.'};
    if(!bound)return {...none,problem:'Choose the curve of bound fluid.'};
    columns=[pores,bound].map(({position})=>source.logs.curves[position-1].values);
    factors=[logUnitFactor(porosityQuantity,pores.unit)!,logUnitFactor(boundQuantity,bound.unit)!];
    key=[pores.position,bound.position];
  }
  const rows=readInterval(source.logs.depthsM,columns,settings.from,settings.to),{start,count,interval}=rows;
  if(rows.problem)return rows;
  const series=columns.map((column,index)=>slice(column,start,count,factors[index]));
  if(!series[0].some((_,row)=>series.every(column=>column[row]!==null)))return {...rows,problem:'There are no readings in the interval.'};
  if(!basis)return {...rows,problem:'Tell whether porosity is total or effective.'};
  const numbers:Partial<Record<NmrParameter,number>>={};
  for(const name of nmrParameters(settings)){
    const value=typed(values[name]);
    if(value===null)return {...rows,problem:name==='coefficient'?'Enter the coefficient C.':name==='cutoff'?'Enter the T2 cutoff of bound fluid.':name==='clayCutoff'?'Enter the T2 cutoff of clay water.':'Enter the exponents.'};
    if(value<=0)return {...rows,problem:'The values must be positive.'};
    numbers[name]=value;
  }
  if(!settings.confirmed)return {...rows,problem:'Confirm that the values fit this interval. The calculation starts after that.'};
  const {coefficient,m,n,cutoff,clayCutoff}=numbers,parameters={coefficient:coefficient!,m:m!,n:n!};
  return {...rows,interval,input:{equation,basis,parameters,...edges?{spectrum:{columns:series,edges,cutoff:cutoff!,...clayCutoff!==undefined&&{clayCutoff}}}:{porosity:series[0],bound:series[1]}},
    fingerprint:hash(JSON.stringify(['nmr-permeability-1',source.id,source.checksum,equation,basis,key,start,count,nmrParameters(settings).map(name=>numbers[name])]))};
}

/** A finished calculation with what it was made from. It is enough to draw the charts without Python. */
export type NmrStored={fingerprint:string;result:NmrResult;input:{source:string;start:number;interval:Interval;
  /** Settings that named the source. */from:string;/** Columns of the file, one or more of the spectrum or the two curves. */positions:number[];
  parameters:NmrInput['parameters'];/** Only for a spectrum, ms. */cutoff?:number;clayCutoff?:number}};
export function keepNmr({fingerprint,input,start,interval}:PreparedNmr,result:NmrResult,source:LogSource,settings:NmrSettings):NmrStored{
  const spectrum=source.spectra.find(({id})=>id===spectrumId(settings.input)),given=input!;
  return {fingerprint:fingerprint!,input:{source:source.id,start,interval:interval!,from:settings.input,positions:spectrum?[...spectrum.positions]:[settings.porosity,settings.bound],parameters:given.parameters,
      ...'spectrum' in given&&{cutoff:given.spectrum.cutoff,...given.spectrum.clayCutoff!==undefined&&{clayCutoff:given.spectrum.clayCutoff}}},
    result:{...result,porosity:shorten(result.porosity),bound:shorten(result.bound),free:shorten(result.free),permeability:shorten(result.permeability)}};
}

const names=['Depth [m]','NMR porosity [%]','Bound fluid [%]','Free fluid [%]','Permeability [mD]'] as const;
/** A row for every depth of the interval. Rows are those of the file, so a selection is seen on its depth tracks. */
export function nmrTable(model:string,name:string,source:LogSource,{input:{start},result}:NmrStored,t:Translate):IdentifiedTable{
  const log=localSourceRef(source.id),ordinals=result.permeability.map((_,index)=>String(start+index+1)),percent=(value:number|null)=>cellText(value===null?null:value*100);
  return makeTable(modelSourceId(model,'curves'),name,names,[0,1,2,3,4],result.permeability.map((value,index)=>[cellText(source.logs.depthsM[start+index]),percent(result.porosity[index]),percent(result.bound[index]),percent(result.free[index]),cellText(value===null?null:value/MD)]),
    ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t);
}
export function nmrLog(model:string,name:string,source:LogSource,{input,result}:NmrStored,t:Translate):LogSource{
  const curve=(position:number,name:string,unit:string,description:string,numbers:readonly (number|null)[])=>({position,name,unit,description:t(description),values:placeValues(source,input.start,numbers),shape:[1],origin:'derived' as const});
  return {id:modelSourceId(model,'log'),name,fileName:source.fileName,checksum:'',quantities:{2:boundQuantity,3:porosityQuantity,4:porosityQuantity},spectra:[],images:[],
    logs:{...source.logs,curves:[curve(1,'PERM_TC','mD','Permeability by Timur and Coates, calculated',result.permeability.map(value=>value===null?null:value/MD)),
      curve(2,'BVI','v/v','Bound fluid, calculated',result.bound),curve(3,'FFI','v/v','Free fluid, calculated',result.free),curve(4,'PHI_NMR','v/v','NMR porosity, calculated',result.porosity)]}};
}
/** Cutoffs stand on the spectrum that they divide. */
export function nmrMarks({input}:NmrStored):TrackMark[]{
  const spectrum=spectrumId(input.from);
  return spectrum===undefined?[]:[[input.cutoff,'#b91c1c'] as const,[input.clayCutoff,'#a16207'] as const].flatMap(([value,color])=>value===undefined?[]:[{logId:input.source,position:0,spectrum,value,interval:input.interval,color,dash:[6,4]}]);
}

export type NmrChart={title:string;kind:ChartKind;part:'curves'|'log'};
export const nmrCharts:readonly NmrChart[]=[{title:'Depth plot',kind:'tracks',part:'log'},{title:'Table of values',kind:'table',part:'curves'}];
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function nmrChartSettings(model:string,{kind}:NmrChart,source:LogSource,{input,result}:NmrStored,core?:{link:CoreLink;overlay:NonNullable<ReturnType<typeof coreOverlay>>}):KeptSettings{
  const kept:KeptSettings=new Map();
  if(kind!=='tracks')return kept;
  const id=()=>crypto.randomUUID(),log=modelSourceId(model,'log'),view=(position:number,color:string,scale:Track['curves'][number]['scale'])=>({id:id(),logId:log,position,color,scale,unit:''});
  const {p10,p90}=result.summary,low=10**(Math.floor(Math.log10(p10/MD))-1),high=10**(Math.ceil(Math.log10(p90/MD))+1),pores={left:.5,right:0,log:false},overlay=core?.overlay,spectrum=source.spectra.find(item=>item.id===spectrumId(input.from));
  kept.set('tracks',[...spectrum?[spectrumTrack(source,spectrum)]:[],
    {id:id(),core:overlay?.porosity?[{id:id(),field:overlay.porosity.field,color:'#c2410c',scale:{left:.5/overlay.porosity.factor,right:0,log:false}}]:[],curves:[view(4,'#0f766e',pores),view(2,'#7a5a1f',pores)]},
    {id:id(),core:overlay?[{id:id(),field:overlay.permeability.field,color:'#c2410c',scale:{left:low*MD/overlay.permeability.factor,right:high*MD/overlay.permeability.factor,log:true}}]:[],curves:[view(1,'#1f6fb2',{left:low,right:high,log:true})]},
  ] satisfies Track[]);
  kept.set('interval',{...input.interval});
  if(core)kept.set('link',core.link);
  return kept;
}
