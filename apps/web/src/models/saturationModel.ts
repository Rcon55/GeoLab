import {logUnitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {SaturationEquation,SaturationInput,SaturationResult,WaterInput} from '../adapters/compute/waterSaturation.ts';
import type {LogSource} from '../logs/logSource.ts';
import {defaultScale} from '../logs/trackModel.ts';
import type {Interval,Track,TrackMark} from '../logs/trackModel.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';
import type {BedRows} from './bedInput.ts';
import {clearCurve,curveOptions,readInterval,shorten,typed} from './logInput.ts';
import {cellText,curveReader,makeTable,placeValues} from './logTable.ts';
import type {Translate} from './logTable.ts';
import type {PlotLine} from './modelTables.ts';
import {curveQuantities,inputLine,inputModel,modelCurve,shaleCurves} from './porosityModel.ts';
import type {ModelSupply,PorosityCurve,PorosityStored} from './porosityModel.ts';
import type {ShaleStored} from './shaleModel.ts';

export const equationTitles:Record<SaturationEquation,string>={archie:'Archie',simandoux:'Simandoux, 1963'};
export type SaturationParameter='a'|'m'|'n'|'waterResistivity'|'shaleResistivity';
/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type SaturationSettings={
  equation:SaturationEquation;/** Position in the file. Zero means not chosen. */resistivity:number;
  /** `curve:<position>` or `model:<id>`. Empty means not chosen. */porosity:string;/** The same for shale volume, which only Simandoux reads. */shale:string;
  from:string;to:string;values:Readonly<Record<SaturationParameter,string>>;
  /** Depths of the hint for water resistivity and the largest shale volume there. */water:Readonly<{from:string;to:string;shale:string}>;
  /** The user has checked the values for these curves and this interval. */confirmed:boolean;
  /** Division whose readings are used instead of the curves. */beds?:string;
};
export const defaultSaturation:SaturationSettings={equation:'archie',resistivity:0,porosity:'',shale:'',from:'',to:'',
  values:{a:'1',m:'2',n:'2',waterResistivity:'',shaleResistivity:''},water:{from:'',to:'',shale:'0.2'},confirmed:false};
const quantity='resistivity_ohm_m';
export const resistivityCurves=(source:LogSource)=>curveOptions(source,quantity);
export const readyPorosity=(source:LogSource)=>curveOptions(source,'porosity_fraction');
/** Only what is clear is filled: a single declared curve and a single model of this file. */
export const suggestSaturation=(source:LogSource,porosities:readonly string[],shales:readonly string[]):SaturationSettings=>({...defaultSaturation,resistivity:clearCurve(source,quantity),
  porosity:porosities.length===1?'model:'+porosities[0]:'',shale:shales.length===1?'model:'+shales[0]:''});
export const parametersOf=(equation:SaturationEquation):SaturationParameter[]=>['a','m','n','waterResistivity',...equation==='simandoux'?['shaleResistivity'] as const:[]];

type Supplied={fingerprint:string;values:Float64Array}|{problem:string};
/** A curve of the file or the result of another model, as fractions on the depths of the file. */
export function inputCurve(source:LogSource,setting:string,what:'total'|'effective'|'shale',supply:ModelSupply):Supplied{
  const model=inputModel(setting);
  if(model!==undefined)return supply(model,what,inputLine(setting));
  const option=(what==='shale'?shaleCurves:readyPorosity)(source).find(({position})=>'curve:'+position===setting);
  if(!option)return {problem:what==='shale'?'Choose where shale volume comes from.':'Choose where porosity comes from.'};
  const factor=logUnitFactor(what==='shale'?'shale_volume_fraction':'porosity_fraction',option.unit)!;
  return {fingerprint:setting,values:source.logs.curves[option.position-1].values.map(value=>value*factor)};
}
const slice=(values:Float64Array,start:number,count:number,factor=1)=>Array.from(values.subarray(start,start+count),value=>Number.isNaN(value)?null:value*factor);

export type PreparedSaturation={input?:SaturationInput;problem?:string;fingerprint?:string;start:number;count:number;interval?:Interval;range?:Interval};
export function prepareSaturation(source:LogSource|undefined,settings:SaturationSettings,supply:ModelSupply):PreparedSaturation{
  const none={start:0,count:0},{equation,resistivity,porosity,shale,from,to}=settings,shaly=equation==='simandoux';
  if(!source)return {...none,problem:'The data of the model are not loaded.'};
  const options=resistivityCurves(source),option=options.find(({position})=>position===resistivity);
  if(!option)return {...none,problem:options.length?'Choose the resistivity curve.':'This file has no resistivity curve in Ω·m.'};
  const {values}=source.logs.curves[option.position-1],pores=inputCurve(source,porosity,shaly?'effective':'total',supply);
  if('problem' in pores)return {...none,problem:pores.problem};
  const volumes=shaly?inputCurve(source,shale,'shale',supply):undefined;
  if(volumes&&'problem' in volumes)return {...none,problem:volumes.problem};
  const rows=readInterval(source.logs.depthsM,[values,pores.values,...volumes?[volumes.values]:[]],from,to,source.beds?.rows),{start,count,interval}=rows;
  if(rows.problem)return rows;
  const readings=slice(values,start,count,logUnitFactor(quantity,option.unit)!),shares=slice(pores.values,start,count);
  if(!readings.some((value,index)=>value!==null&&shares[index]!==null))return {...rows,problem:'No depth of the interval has both resistivity and porosity.'};
  const parameters:Partial<Record<SaturationParameter,number>>={};
  for(const name of parametersOf(equation)){
    const value=typed(settings.values[name]);
    if(value===null)return {...rows,problem:name==='waterResistivity'?'Enter the resistivity of water.':name==='shaleResistivity'?'Enter the resistivity of shale.':'Enter a, m and n.'};
    if(value<=0)return {...rows,problem:'The values must be positive.'};
    parameters[name]=value;
  }
  if(!settings.confirmed)return {...rows,problem:'Confirm that the values fit this interval. The calculation starts after that.'};
  return {...rows,interval,input:{equation,resistivity:readings,porosity:shares,...volumes&&{shaleVolume:slice(volumes.values,start,count)},parameters:parameters as SaturationInput['parameters']},
    fingerprint:hash(JSON.stringify(['water-saturation-1',source.id,source.checksum,equation,resistivity,pores.fingerprint,volumes?.fingerprint??'none',start,count,parametersOf(equation).map(name=>parameters[name])]))};
}
/** Input of the hint. Shale volume comes from this model or, for Archie, from the porosity model. */
export function prepareWater(source:LogSource,settings:SaturationSettings,supply:ModelSupply,shaleOfPorosity?:string):{input:WaterInput}|{problem:string}{
  const {water,values}=settings,option=resistivityCurves(source).find(({position})=>position===settings.resistivity);
  if(!option)return {problem:'Choose the resistivity curve.'};
  if(!water.from.trim()||!water.to.trim())return {problem:'Enter both depths of the water-bearing interval.'};
  const pores=inputCurve(source,settings.porosity,'total',supply);
  if('problem' in pores)return pores;
  const chosen=waterShale(settings,shaleOfPorosity),volumes=chosen?inputCurve(source,chosen,'shale',supply):undefined;
  if(volumes&&'problem' in volumes)return volumes;
  const curve=source.logs.curves[option.position-1].values,rows=readInterval(source.logs.depthsM,[curve,pores.values],water.from,water.to,source.beds?.rows);
  if(rows.problem)return {problem:rows.problem};
  if(!rows.count)return {problem:'There are no readings in the interval.'};
  const a=typed(values.a),m=typed(values.m),limit=typed(water.shale);
  if(!a||!m||a<0||m<0)return {problem:'Enter a, m and n.'};
  if(volumes&&(limit===null||limit<0||limit>1))return {problem:'The limit of shale volume must be from 0 to 1.'};
  return {input:{resistivity:slice(curve,rows.start,rows.count,logUnitFactor(quantity,option.unit)!),porosity:slice(pores.values,rows.start,rows.count),
    ...volumes&&{shaleVolume:slice(volumes.values,rows.start,rows.count),shaleLimit:limit!},parameters:{a,m}}};
}
export function waterShale({equation,shale}:SaturationSettings,shaleOfPorosity?:string){
  const chosen=equation==='simandoux'?shale:shaleOfPorosity;
  return chosen&&chosen!=='none'?chosen:undefined;
}

/** A finished calculation with what it was made from. It is enough to draw the charts without Python. */
export type SaturationStored={fingerprint:string;result:SaturationResult;input:{source:string;start:number;interval:Interval;resistivity:number;
  /** Settings that named the sources. */porosity:string;shale:string;porosityValues:(number|null)[];shaleVolume?:(number|null)[];parameters:SaturationInput['parameters'];/** What was read when the rows are beds. */beds?:BedRows}};
export const keepSaturation=({fingerprint,input,start,interval}:PreparedSaturation,result:SaturationResult,source:string,{resistivity,porosity,shale,equation}:SaturationSettings):SaturationStored=>({fingerprint:fingerprint!,
  input:{source,start,interval:interval!,resistivity,porosity,shale:equation==='simandoux'?shale:'none',porosityValues:shorten(input!.porosity),...input!.shaleVolume&&{shaleVolume:shorten(input!.shaleVolume)},parameters:input!.parameters},
  result:{...result,saturation:shorten(result.saturation)}});

const names=(equation:SaturationEquation)=>['Depth [m]','Resistivity [Ω·m]',equation==='simandoux'?'Effective porosity φe':'Total porosity φt','Shale volume Vsh','Water saturation Sw','Above one'];
/** Saturation of the lines on the Pickett plot. */
export const pickettLines=[1,.5,.25] as const;
const lineColors=['#1f6fb2','#6b7280','#b45309'],dashes=[[],[8,4],[2,3]];
/** A row for every depth of the interval. Rows are those of the file, so a selection is seen on its depth tracks. */
export function saturationTable(model:string,name:string,source:LogSource,{input,result}:SaturationStored,t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  const {start,shaleVolume,porosityValues,parameters:{a,m,n,waterResistivity}}=input,log=localSourceRef(source.id),read=curveReader(source,quantity,input.resistivity);
  const shown=[0,1,2,...shaleVolume?[3]:[],4,5],ordinals=result.saturation.map((_,index)=>String(start+index+1));
  const rows=result.saturation.map((value,index)=>[cellText(source.logs.depthsM[start+index]),cellText(read(start+index)),cellText(porosityValues[index]),...shaleVolume?[cellText(shaleVolume[index])]:[],cellText(value),value!==null&&value>1?t('yes'):'']);
  return {table:makeTable(modelSourceId(model,'curves'),name,names(result.equation),shown,rows,ordinals.map(ordinal=>rowRef(log,ordinal)),ordinals,t),
    // Straight on two logarithmic axes: Rt = a Rw / (φ^m Sw^n).
    lines:pickettLines.map((water,index)=>({id:'water-'+water,name:`Sw = ${water}, ${t('Archie')}`,color:lineColors[index],dash:dashes[index],x:1,y:2,
      points:[.01,.02,.05,.1,.2,.5,1].map((porosity):[number,number]=>[a*waterResistivity/(porosity**m*water**n),porosity])}))};
}
export const saturationLog=(model:string,name:string,source:LogSource,{input,result}:SaturationStored,t:Translate):LogSource=>({id:modelSourceId(model,'log'),name,fileName:source.fileName,checksum:'',quantities:{},spectra:[],images:[],
  logs:{...source.logs,curves:[{position:1,name:'Sw',unit:'v/v',description:t('Water saturation, calculated'),values:placeValues(source,input.start,result.saturation),shape:[1],origin:'derived'}]}});
/** Everything to the left of this line is above one. */
export const saturationMarks=(model:string,{input}:SaturationStored):TrackMark[]=>[{logId:modelSourceId(model,'log'),position:1,value:1,interval:input.interval,color:'#b91c1c',dash:[6,4]}];

export type SaturationChart={title:string;kind:ChartKind;part:'curves'|'log'};
export const saturationCharts:readonly SaturationChart[]=[{title:'Depth plot',kind:'tracks',part:'log'},{title:'Pickett plot',kind:'crossplot',part:'curves'},{title:'Table of values',kind:'table',part:'curves'}];
/** Models that the result was made from, when they still have results of their own. */
export type Chain={porosity?:{id:string;stored:PorosityStored};shale?:{id:string;stored:ShaleStored}};
/** Six groups: gamma ray, resistivity, curves of porosity, shale volume, porosity, saturation. A group can be empty. */
export function saturationTracks(model:string,source:LogSource,{input}:Pick<SaturationStored,'input'>,{porosity,shale}:Chain):Track['curves'][]{
  const view=(logId:string,position:number,color:string,scale:Track['curves'][number]['scale'])=>({id:crypto.randomUUID(),logId,position,color,scale,unit:null}),linear=(left:number,right:number)=>({left,right,log:false});
  const own=(position:number,color:string,quantity:string)=>view(source.id,position,color,defaultScale({...source,quantities:{...source.quantities,[position]:quantity}},position));
  const line=(setting:string,color:string,scale:Track['curves'][number]['scale'])=>inputLine(setting)===undefined?[]:[{...view('',1,color,scale),...modelCurve(setting,1)}];
  const curve=(setting:string)=>setting.startsWith('curve:')?Number(setting.slice('curve:'.length)):undefined;
  const colors:Record<PorosityCurve,string>={density:'#b4234b',neutron:'#1f6fb2',slowness:'#7c3aed'},volume=input.shale!=='none'?input.shale:porosity?.stored.input.shale??'none',ready=curve(volume),pores=curve(input.porosity);
  return [
    shale?[own(shale.stored.input.curve,'#15803d','gamma_ray_gapi')]:[],
    [own(input.resistivity,'#c2410c',quantity)],
    porosity?Object.entries(porosity.stored.input.curves).map(([name,position])=>own(position,colors[name as PorosityCurve],curveQuantities[name as PorosityCurve])):[],
    shale?[view(modelSourceId(shale.id,'log'),1,'#7a5a1f',linear(0,1))]:ready?[own(ready,'#7a5a1f','shale_volume_fraction')]:line(volume,'#7a5a1f',linear(0,1)),
    porosity?[view(modelSourceId(porosity.id,'log'),1,'#6b7280',linear(.5,0)),view(modelSourceId(porosity.id,'log'),2,'#0f766e',linear(.5,0))]:pores?[own(pores,'#0f766e','porosity_fraction')]:line(input.porosity,'#0f766e',linear(.5,0)),
    [view(modelSourceId(model,'log'),1,'#1f6fb2',linear(1.5,0))]];
}
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function saturationChartSettings(model:string,{kind,part}:SaturationChart,source:LogSource,{input,result}:SaturationStored,chain:Chain):KeptSettings{
  const kept:KeptSettings=new Map();
  if(kind==='tracks'){
    kept.set('tracks',saturationTracks(model,source,{input},chain).filter(curves=>curves.length).map((curves):Track=>({id:crypto.randomUUID(),core:[],curves})));
    kept.set('interval',{...input.interval});
  }else if(kind==='crossplot'){
    const field=(index:number)=>({field:fieldRef(localSourceRef(modelSourceId(model,part)),index),name:names(result.equation)[index]}),[x,y]=[field(1),field(2)];
    kept.set('axes',{x:x.field,y:y.field,logX:true,logY:true});
    kept.set('axisNames',[x,y]);
    kept.set('histX',false);kept.set('histY',false);kept.set('scaleChosen',true);
    if(input.shaleVolume)kept.set('table:colorField',field(3));
  }
  return kept;
}
