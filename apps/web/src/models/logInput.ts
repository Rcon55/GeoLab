import {baseQuantity,logUnit,usualQuantity} from '../../../../src/geolab/units/dictionary.ts';
import type {LogSource} from '../logs/logSource.ts';
import {nearestSample} from '../logs/trackModel.ts';
import type {Interval} from '../logs/trackModel.ts';
import {numberCell} from '../data.ts';

/** Input of every model that reads curves of one open LAS file. */
export type CurveOption={position:number;name:string;/** As the curve keeps it: show it with `unitLabel`. */unit:string;/** The quantity was confirmed at import. */declared:boolean;/** Own quantity of the person that is a kind of the wanted one. */own?:string};
/** Declared curves, and curves whose unit usually means this quantity. Choosing one of those declares it for the model. */
export const curveOptions=({logs,quantities}:LogSource,quantity:string):CurveOption[]=>logs.curves.flatMap(({position,name,unit})=>{
  const own=quantities[position],declared=baseQuantity(own)===quantity;
  return logUnit(quantity,unit)!==undefined&&(declared||!quantities[position]&&usualQuantity(unit)===quantity)?[{position,name,unit,declared,...declared&&own!==quantity&&{own}}]:[];
});
/** A single declared curve is clear. Otherwise the user chooses. Zero means not chosen. */
export function clearCurve(source:LogSource,quantity:string){
  const declared=curveOptions(source,quantity).filter(option=>option.declared);
  return declared.length===1?declared[0].position:0;
}
export const typed=(value:string)=>value.trim()?numberCell(value.replace(',','.'),'.'):null;

export type LogRows={/** First row of the interval in the file. */start:number;/** Rows of the interval. */count:number;/** Depths of the interval. */interval?:Interval;/** Depths where every curve is recorded. */range?:Interval;problem?:string};
/** Rows of the file between two depths, both inclusive. Empty fields mean the ends of the curves. */
export function readInterval(depths:Float64Array,curves:readonly Float64Array[],from:string,to:string,/** Limits of the rows when they are beds. A bed is read only whole. */beds?:readonly {top:number;base:number}[]):LogRows{
  const none={start:0,count:0};
  if(beds){
    if(!beds.length)return {...none,problem:'There are no beds to read yet.'};
    const range={from:beds[0].top,to:beds.at(-1)!.base},shallow=from.trim()?typed(from):range.from,deep=to.trim()?typed(to):range.to;
    if(shallow===null||deep===null||shallow>=deep)return {...none,range,problem:'Enter the interval from the shallower depth to the deeper one.'};
    if(curves.some(values=>values.every(Number.isNaN)))return {...none,range,problem:'The beds have no readings of a curve of this model.'};
    const inside=beds.map(({top,base})=>top>=shallow-1e-9&&base<=deep+1e-9),start=inside.indexOf(true);
    return start<0?{...none,range,problem:'No bed lies whole in the interval.'}:{start,count:inside.lastIndexOf(true)-start+1,range,interval:{from:shallow,to:deep}};
  }
  let first=0,last=depths.length-1;
  for(const values of curves){
    let top=0,bottom=values.length-1;
    while(top<=bottom&&Number.isNaN(values[top]))top++;
    while(bottom>top&&Number.isNaN(values[bottom]))bottom--;
    if(top>bottom)return {...none,problem:'The curve has no readings.'};
    first=Math.max(first,top);last=Math.min(last,bottom);
  }
  if(first>last)return {...none,problem:'The curves have no common depths.'};
  const ends=[depths[first],depths[last]],range={from:Math.min(...ends),to:Math.max(...ends)};
  const shallow=from.trim()?typed(from):range.from,deep=to.trim()?typed(to):range.to;
  if(shallow===null||deep===null||shallow>=deep)return {...none,range,problem:'Enter the interval from the shallower depth to the deeper one.'};
  const inside=(index:number)=>depths[index]>=shallow&&depths[index]<=deep;
  let [start,end]=[nearestSample(depths,shallow),nearestSample(depths,deep)].sort((a,b)=>a-b);
  while(start<=end&&!inside(start))start++;
  while(end>=start&&!inside(end))end--;
  return {start,count:Math.max(0,end-start+1),range,interval:{from:shallow,to:deep}};
}
/** Seven digits are more than a reading has and keep the project file small. */
export const shorten=(values:readonly (number|null)[])=>values.map(value=>value===null?null:Number(value.toPrecision(7)));
