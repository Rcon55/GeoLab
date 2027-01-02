import {logUnitFactor} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef} from '../../../../src/geolab/identity.ts';
import type {RowRef} from '../../../../src/geolab/identity.ts';
import type {LogSource} from '../logs/logSource.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';

/** Tables and curves that models of logs build from their results. */
export type Translate=(text:string)=>string;
export const cellText=(value:number|null)=>value===null||Number.isNaN(value)?'':String(Number(value.toPrecision(7)));
export const header=(field:string,t:Translate)=>field.replace(/^[^[]+/,part=>t(part.trim())+(field.includes('[')?' ':''));
/** A table with only some of the fields keeps their numbers, so charts keep their axes. */
export function makeTable(id:string,name:string,names:readonly string[],shown:readonly number[],rows:string[][],refs:readonly string[],ordinals:string[],t:Translate):IdentifiedTable{
  const own=localSourceRef(id);
  return {id,name,decimal:'.',table:{headers:shown.map(index=>header(names[index],t)),rows},units:{[shown.indexOf(0)]:{quantity:'depth_m',unit:'m'}},
    identity:{source:own,rows:refs as RowRef[],fields:shown.map(index=>fieldRef(own,index)),ordinals,checksum:null,parsing:{}}};
}
/** Reads a curve of the file in the unit of Core. */
export const curveReader=(source:LogSource,quantity:string,position:number)=>{
  const {values,unit}=source.logs.curves[position-1],factor=logUnitFactor(quantity,unit)!;
  return (index:number)=>values[index]*factor;
};
/** Puts the values of an interval on the depths of the file. */
export function placeValues(source:LogSource,start:number,numbers:readonly (number|null)[]){
  const values=new Float64Array(source.logs.depthsM.length).fill(NaN);
  numbers.forEach((value,index)=>{if(value!==null)values[start+index]=value;});
  return values;
}
