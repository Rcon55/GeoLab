import {logUnitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {ShaleInput,ShaleRelation,ShaleResult} from '../adapters/compute/shaleVolume.ts';
import type {LogSource} from '../logs/logSource.ts';
import type {Track,TrackMark} from '../logs/trackModel.ts';
import type {BedRows} from './bedInput.ts';
import {clearCurve,curveOptions,readInterval,shorten,typed} from './logInput.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';

export const relationTitles:Record<ShaleRelation,string>={linear:'Linear',larionov_tertiary:'Larionov, Tertiary rocks',larionov_older:'Larionov, older rocks',clavier:'Clavier',stieber:'Stieber'};
export const shaleRelations=Object.keys(relationTitles) as ShaleRelation[];
/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type ShaleSettings={
  /** Position of the gamma ray curve in its file. Zero means not chosen. */curve:number;
  /** Metres along the depth of the file. Empty means the end of the curve. */from:string;to:string;
  clean:string;shale:string;relation:ShaleRelation;
  /** The user has checked the lines for this curve and interval. */confirmed:boolean;
  /** Division whose readings are used instead of the curve. */beds?:string;
};
export const defaultShale:ShaleSettings={curve:0,from:'',to:'',clean:'',shale:'',relation:'linear',confirmed:false};

const quantity='gamma_ray_gapi';
export const gammaRayCurves=(source:LogSource)=>curveOptions(source,quantity);
export const suggestShale=(source:LogSource):ShaleSettings=>({...defaultShale,curve:clearCurve(source,quantity)});

export type PreparedShale={input?:ShaleInput;problem?:string;fingerprint?:string;/** First row of the interval in the file. */start:number;
  /** Readings of the interval in gAPI. */readings:(number|null)[];/** Depths of the interval. */interval?:{from:number;to:number};/** Ends of the curve. */range?:{from:number;to:number}};
export function prepareShale(source:LogSource|undefined,settings:ShaleSettings):PreparedShale{
  const none={start:0,readings:[]};
  if(!source)return {...none,problem:'The data of the model are not loaded.'};
  const option=gammaRayCurves(source).find(({position})=>position===settings.curve);
  if(!option)return {...none,problem:gammaRayCurves(source).length?'Choose the gamma ray curve.':'This file has no curve in gAPI.'};
  const {values}=source.logs.curves[option.position-1],depths=source.logs.depthsM,factor=logUnitFactor(quantity,option.unit)!;
  const {start,count,range,interval,problem}=readInterval(depths,[values],settings.from,settings.to,source.beds?.rows);
  if(problem)return {...none,range,problem};
  const readings=Array.from(values.subarray(start,start+count),value=>Number.isNaN(value)?null:value*factor),own={start,readings,range,interval};
  if(!readings.some(value=>value!==null))return {...own,problem:'There are no gamma ray readings in the interval.'};
  const clean=typed(settings.clean),shale=typed(settings.shale);
  if(clean===null||shale===null)return {...own,problem:'Enter the clean line and the shale line.'};
  if(clean<0||shale<=clean)return {...own,problem:'The shale line must be above the clean line.'};
  if(!settings.confirmed)return {...own,problem:'Confirm that the lines fit this interval. The calculation starts after that.'};
  const {relation}=settings;
  return {...own,input:{gammaRay:readings,clean,shale,relation},
    // Curves of a file never change, so the file and the interval stand for the readings.
    fingerprint:hash(JSON.stringify(['shale-volume-1',source.id,source.checksum,option.position,start,readings.length,clean,shale,relation]))};
}

/** Readings below which 5% and 95% of the interval lie. A hint for the lines, not a choice. */
export function lineHint(readings:readonly (number|null)[]){
  const known=readings.filter(value=>value!==null).sort((a,b)=>a-b);
  if(known.length<20)return undefined;
  const at=(share:number)=>{const place=share*(known.length-1),low=Math.floor(place);return known[low]+(known[Math.min(low+1,known.length-1)]-known[low])*(place-low);};
  const [clean,shale]=[at(.05),at(.95)].map(value=>Number(value.toFixed(1)));
  return shale>clean?{clean,shale}:undefined;
}

/** A finished calculation with what it was made from. It is enough to draw the charts without Python. */
export type ShaleStored={fingerprint:string;result:ShaleResult;/** Rows of the file from `start` on. */input:{source:string;curve:number;start:number;clean:number;shale:number;interval:{from:number;to:number};/** What was read when the rows are beds. */beds?:BedRows}};
export const keepShale=({fingerprint,input,start,interval}:PreparedShale,result:ShaleResult,source:string,curve:number):ShaleStored=>({fingerprint:fingerprint!,
  input:{source,curve,start,clean:input!.clean,shale:input!.shale,interval:interval!},
  result:{...result,shaleVolume:shorten(result.shaleVolume)}});

type Translate=(text:string)=>string;
const lineStyles={clean:{color:'#a07400',dash:[6,4]},shale:{color:'#6f7d91',dash:[2,3]}} as const;
const tableFields=['Gamma ray [gAPI]','Depth [m]','Shale volume Vsh'];
export type ValueLine={/** Column of the table. */column:number;value:number;name:string;color:string;dash:readonly number[]};
/** A row for every reading of the interval. */
export function shaleTable(model:string,name:string,source:LogSource,{input,result}:ShaleStored,t:Translate):{table:IdentifiedTable;marks:ValueLine[]}{
  const id=modelSourceId(model,'curves'),own=localSourceRef(id),log=localSourceRef(source.id),{values,unit}=source.logs.curves[input.curve-1],factor=logUnitFactor(quantity,unit)!;
  const text=(value:number)=>Number.isNaN(value)?'':String(Number(value.toPrecision(10)));
  const rows=result.shaleVolume.map((value,index)=>[text(values[input.start+index]*factor),text(source.logs.depthsM[input.start+index]),value===null?'':text(value)]);
  return {marks:(['clean','shale'] as const).map(key=>({column:0,value:input[key],name:t(key==='clean'?'Clean line':'Shale line'),...lineStyles[key]})),
    table:{id,name,decimal:'.',table:{headers:tableFields.map(field=>field.replace(/^[^[]+/,part=>t(part.trim())+(field.includes('[')?' ':''))),rows},units:{1:{quantity:'depth_m',unit:'m'}},
      // A row is a depth of the file, whichever model reads it.
      identity:{source:own,rows:rows.map((_,index)=>rowRef(log,String(input.start+index+1))),fields:tableFields.map((_,index)=>fieldRef(own,index)),
        ordinals:rows.map((_,index)=>String(input.start+index+1)),checksum:null,parsing:{}}}};
}

/** Calculated curves stand on the depths of the file. They are never listed among its data. */
export function shaleLog(model:string,name:string,source:LogSource,{input,result}:ShaleStored,t:Translate):LogSource{
  const values=new Float64Array(source.logs.depthsM.length).fill(NaN);
  result.shaleVolume.forEach((value,index)=>{if(value!==null)values[input.start+index]=value;});
  return {id:modelSourceId(model,'log'),name,fileName:source.fileName,checksum:'',quantities:{1:'shale_volume_fraction'},spectra:[],images:[],
    logs:{...source.logs,curves:[{position:1,name:'Vsh',unit:'v/v',description:t('Shale volume, calculated'),values,shape:[1],origin:'derived'}]}};
}
/** Lines of the model over the gamma ray curve. */
export const shaleMarks=(source:LogSource,{input}:ShaleStored):TrackMark[]=>{
  const factor=logUnitFactor(quantity,source.logs.curves[input.curve-1].unit)!;
  return (['clean','shale'] as const).map(key=>({logId:source.id,position:input.curve,value:input[key]/factor,interval:input.interval,...lineStyles[key]}));
};

export type ShaleChart={title:string;kind:ChartKind;part:'curves'|'log'};
export const shaleCharts:readonly ShaleChart[]=[
  {title:'Depth plot',kind:'tracks',part:'log'},
  {title:'Gamma ray histogram',kind:'histogram',part:'curves'},
  {title:'Table of values',kind:'table',part:'curves'},
];
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function shaleChartSettings(model:string,{kind}:ShaleChart,source:LogSource,{input}:ShaleStored):KeptSettings{
  const kept:KeptSettings=new Map();
  if(kind==='tracks'){
    const {values,unit}=source.logs.curves[input.curve-1],factor=logUnitFactor(quantity,unit)!;
    let most=0;
    for(const value of values)if(value*factor>most)most=value*factor;
    // The customary scale is doubled while the shale line would lie outside it.
    let right=150;
    while(right<Math.min(most,input.shale*1.1))right*=2;
    const track=(logId:string,position:number,color:string,scale:Track['curves'][number]['scale']):Track=>({id:crypto.randomUUID(),core:[],curves:[{id:crypto.randomUUID(),logId,position,color,scale,unit:null}]});
    kept.set('tracks',[track(source.id,input.curve,'#047857',{left:0,right:right/factor,log:false}),track(modelSourceId(model,'log'),1,'#7a5a1f',{left:0,right:1,log:false})]);
    kept.set('interval',{...input.interval});
  }else if(kind==='histogram'){
    kept.set('column',{field:fieldRef(localSourceRef(modelSourceId(model,'curves')),0),name:tableFields[0]});
    kept.set('bins',50);
  }
  return kept;
}
