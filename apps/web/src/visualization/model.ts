import { numberCell } from '../data.ts';
import type { Decimal, Table } from '../data.ts';

// Stable within a loaded table; not a global sample identifier.
export type Point = { x:number; y:number; rowId:number };
export type Axis = { label:string; scale:'linear'|'log'; inverse?:boolean };
export type ScatterConfig = { x:Axis; y:Axis; markerSize:number; opacity:number };
export type HistogramBin = { lower:number; upper:number; count:number };

export function scatterPoints(table:Table,x:number,y:number,decimal:Decimal,logX:boolean,logY:boolean):Point[] {
  const result:Point[]=[];
  table.rows.forEach((row,rowId)=>{
    const a=numberCell(row[x]??'',decimal),b=numberCell(row[y]??'',decimal);
    if(a===null||b===null||(logX&&a<=0)||(logY&&b<=0))return;
    result.push({x:a,y:b,rowId});
  });
  return result;
}
export function selectedRowIds(points:Point[],indices:number[]):number[] {
  return Array.from(new Set(indices.filter(i=>Number.isInteger(i)&&i>=0&&i<points.length).map(i=>points[i].rowId)));
}
