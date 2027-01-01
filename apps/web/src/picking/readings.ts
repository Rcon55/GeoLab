import {takeReading} from '../../../../src/geolab/log_picking.ts';
import type {Bed,Layers,Reading,ReadingMethod,Tie} from '../../../../src/geolab/log_picking.ts';
import {corePoints} from '../logs/coreOverlay.ts';
import type {CoreLink} from '../logs/coreOverlay.ts';
import type {LogSource} from '../logs/logSource.ts';
import {trackPosition} from '../logs/trackModel.ts';
import type {TrackScale} from '../logs/trackModel.ts';
import {coreShift,matchWithin,matchedDepths,tiesOf} from './matching.ts';
import type {DepthMatch} from './matching.ts';
import type {AnalysisSource} from '../subsets.ts';

type Column={/** Belongs to one column of this division and is never given again. */id:number;method:ReadingMethod;/** Kept for the time when the curve is gone. */name:string;unit:string};
export type CurveColumn=Column&{logId:string;/** Position of the curve in its file. */position:number};
/** Core has no boundaries to keep away from and is never read by hand. */
export type CoreColumn=Column&{core:CoreLink&{field:string}};
export type ReadingColumn=CurveColumn|CoreColumn;
/** A value that a person chose, in the unit of the file, with the boundaries the bed had then. */
export type ManualReading={column:number;bed:string;value:number;top:number;base:number;
  /** Place of the bed on the matched curve at that time, as `matchWithin` gives it. Absent where nothing was moved. */match?:readonly number[]};
export type Readings={/** From both boundaries, m. */inset:number;columns:readonly ReadingColumn[];manual:readonly ManualReading[];/** Last number given to a column. */last:number};
/** A division of a log with everything that was read by it. */
export type Division=Layers&{readings:Readings};
export const noReadings:Readings={inset:.3,columns:[],manual:[],last:0};
export const maxColumns=24;
export const methodNames:Record<ReadingMethod,string>={mean:'Mean',median:'Median',minimum:'Minimum',maximum:'Maximum',geometric:'Geometric mean'};
export const isCore=(column:ReadingColumn):column is CoreColumn=>'core' in column;
/** Values spread over decades are averaged by their logarithms. This is a start and not advice. */
export const firstMethod=(quantity:string|undefined):ReadingMethod=>/resistivity|permeability/.test(quantity??'')?'geometric':'mean';

export type NewColumn=Omit<CurveColumn,'id'>|Omit<CoreColumn,'id'>;
type Wanted=Pick<CurveColumn,'logId'|'position'>|Pick<CoreColumn,'core'>;
/** Column of a curve or of a core measurement. */
export const findColumn=({columns}:Readings,wanted:Wanted)=>columns.find(column=>'core' in wanted?isCore(column)&&column.core.sourceId===wanted.core.sourceId&&column.core.field===wanted.core.field:
  !isCore(column)&&column.logId===wanted.logId&&column.position===wanted.position);
export function addColumns(readings:Readings,added:readonly NewColumn[]):Readings{
  const fresh=added.filter(item=>!findColumn(readings,item)).slice(0,Math.max(0,maxColumns-readings.columns.length));
  return fresh.length?{...readings,columns:[...readings.columns,...fresh.map((item,index)=>({...item,id:readings.last+index+1}))],last:readings.last+fresh.length}:readings;
}
export const removeColumn=(readings:Readings,id:number):Readings=>({...readings,columns:readings.columns.filter(column=>column.id!==id),manual:readings.manual.filter(item=>item.column!==id)});
export const changeMethod=(readings:Readings,id:number,method:ReadingMethod):Readings=>({...readings,columns:readings.columns.map(column=>column.id===id?{...column,method}:column)});
const others=(readings:Readings,column:number,bed:string)=>readings.manual.filter(item=>item.column!==column||item.bed!==bed);
export const putManual=(readings:Readings,item:ManualReading):Readings=>({...readings,manual:[...others(readings,item.column,item.bed),item]});
export const dropManual=(readings:Readings,column:number,bed:string):Readings=>({...readings,manual:others(readings,column,bed)});
/** Values of beds that are gone leave with them. Undo brings both back. */
export function keepManual<T extends Division>(division:T):T{
  const beds=new Set(division.beds.map(bed=>bed.id)),manual=division.readings.manual.filter(item=>beds.has(item.bed));
  return manual.length===division.readings.manual.length?division:{...division,readings:{...division.readings,manual}};
}
/** Nothing is written for a division without readings. */
export const keepsReadings=({readings}:Division)=>readings.columns.length>0||readings.inset!==noReadings.inset||readings.last>0;

/** What a column reads. */
export type Series={/** After matching. */depths:Float64Array;/** Ties that moved the depths. */ties?:readonly Tie[];/** Core stands at other depths than in its source. */shifted?:boolean;values:Float64Array;quantity?:string;/** File or dataset. */source:string;checksum:string|null};
/** Undefined when the curve, the model or the dataset is gone. */
export function seriesOf(column:ReadingColumn,logs:readonly LogSource[],cores:readonly AnalysisSource[],match?:DepthMatch):Series|undefined{
  if(isCore(column)){
    const own=cores.find(item=>item.id===column.core.sourceId);
    if(!own)return undefined;
    let shifted=false;
    const points=corePoints(own,column.core,column.core.field).points.map(({depth,value})=>{const shift=coreShift(match,column.core,depth);shifted||=shift!==0;return {depth:depth+shift,value};}).sort((a,b)=>a.depth-b.depth);
    return {...(shifted as boolean)&&{shifted},depths:Float64Array.from(points,point=>point.depth),values:Float64Array.from(points,point=>point.value),source:own.name,checksum:own.local?.identity.checksum??null};
  }
  const log=logs.find(item=>item.id===column.logId),curve=log?.logs.curves[column.position-1];
  if(!log||curve?.values.length!==log.logs.depthsM.length)return undefined;
  const ties=tiesOf(match,column),depths=matchedDepths(log.logs.depthsM,ties);
  return {depths,...depths!==log.logs.depthsM&&{ties},values:curve.values,quantity:log.quantities[column.position],source:log.fileName,checksum:log.checksum||null};
}

export type BedReading={/** Taken from samples. Absent when the curve is gone. */taken?:Reading;manual?:ManualReading;/** The bed had other boundaries, or the curve stood elsewhere, when the value was chosen. */stale:boolean;/** The boundaries are the same and the curve was moved. */moved:boolean;
  /** What tables and charts use. */value:number|null};
// A boundary changes two beds, so readings of all the others are taken once.
// Matching makes new depths for the same values.
const known=new WeakMap<Float64Array,WeakMap<Float64Array,Map<string,Reading>>>();
function read(series:Series,top:number,base:number,inset:number,method:ReadingMethod){
  let own=known.get(series.values);
  if(!own)known.set(series.values,own=new WeakMap());
  let kept=own.get(series.depths);
  if(!kept||kept.size>20000)own.set(series.depths,kept=new Map());
  const key=[top,base,inset,method].join();
  let found=kept.get(key);
  if(!found)kept.set(key,found=takeReading(series.depths,series.values,top,base,inset,method));
  return found;
}
export const boundsOf=({boundaries}:Layers,index:number)=>({top:boundaries[index].depth,base:boundaries[index+1].depth});
export function bedReading(division:Division,index:number,column:ReadingColumn,series:Series|undefined):BedReading{
  const {readings,beds}=division,{top,base}=boundsOf(division,index);
  const taken=series&&read(series,top,base,isCore(column)?0:readings.inset,column.method),manual=readings.manual.find(item=>item.column===column.id&&item.bed===beds[index].id);
  const other=!!manual&&(manual.top!==top||manual.base!==base),moved=!!manual&&!other&&!!series&&String(manual.match??[])!==String(matchWithin(series.ties??[],top,base));
  return {taken,manual,stale:other||moved,moved,value:manual?.value??taken?.value??null};
}
/** Readings of every bed that is interpreted, by column and bed. */
export function allReadings(division:Division,series:ReadonlyMap<number,Series|undefined>){
  return new Map(division.readings.columns.map(column=>[column.id,new Map(division.beds.flatMap((bed:Bed,index)=>bed.skip?[]:[[bed.id,bedReading(division,index,column,series.get(column.id))] as const]))]));
}
export type AllReadings=ReturnType<typeof allReadings>;

const problems={thin:'The bed is thinner than two insets.',outside:'No samples to read in the bed.',missing:'Every sample of the bed is missing.',nonpositive:'Samples that are not positive: {count}. A geometric mean needs positive ones.'} as const;
/** Why a bed has no value. Empty when it has one. */
export const problemText=({taken,value}:BedReading,t:(key:string)=>string)=>value!==null?'':!taken?t('The curve is not in the session any more.'):taken.problem?t(problems[taken.problem]).replace('{count}',String(taken.nonpositive)):'';

/** Value under a place across a track, from 0 to 1, in the unit of the scale. It is no finer than one pixel. */
export function valueAt({left,right,log}:TrackScale,share:number,pixels:number){
  const at=(place:number)=>log?left*(right/left)**place:left+(right-left)*place;
  const place=Math.min(1,Math.max(0,share)),value=at(place),step=Math.abs(at(place+1/Math.max(1,pixels))-value);
  // The edges are exact, because they are typed by a person.
  return place===0?left:place===1?right:Number(value.toFixed(Math.min(12,Math.max(0,Math.ceil(-Math.log10(step))))));
}
/** Place across a track for a line. Values beyond the scale stand at its edge. */
export function linePlace(scale:TrackScale,value:number){
  const place=trackPosition(scale)(value);
  // A logarithmic scale has no place for zero and below, which lie past its smaller end.
  if(Number.isNaN(place))return {place:scale.left<scale.right?0:1,outside:true};
  return {place:Math.min(1,Math.max(0,place)),outside:place<-1e-9||place>1+1e-9};
}
