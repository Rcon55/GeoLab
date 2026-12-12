import { numberCell } from '../data.ts';
import type { Decimal, Table } from '../data.ts';

// Stable within a loaded table; not a global sample identifier.
export type Point = { x:number; y:number; rowId:number };
export type Axis = { label:string; scale:'linear'|'log'; inverse?:boolean; min?:number; max?:number };
export type ScatterConfig = { x:Axis; y:Axis; markerSize:number; opacity:number; histX?:boolean; histY?:boolean };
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

export type ScatterSeries = { id:string; name:string; points:Point[] };
export const MAX_GROUPS=24;
// Exact categories; missing is distinct from any nonempty source string.
export function groupPoints(points:Point[],table:Table,column:number):ScatterSeries[] {
  if(column<0)return [{id:'samples',name:'Samples',points}];
  const groups=new Map<string,ScatterSeries>();
  for(const p of points){
    const raw=table.rows[p.rowId][column]??'';
    const key=raw.trim()?raw:'';
    if(!groups.has(key)){
      if(groups.size>=MAX_GROUPS)throw new Error('More than 24 categories. Choose a lower-cardinality grouping column.');
      groups.set(key,{id:JSON.stringify([column,key]),name:key?'Value: '+key:'(Missing)',points:[]});
    }
    groups.get(key)!.points.push(p);
  }
  return Array.from(groups.values());
}
export function selectedSeriesRows(series:ScatterSeries[],selection:{seriesIndex:number;dataIndex:number[]}[]):number[] {
  const ids=new Set<number>();
  for(const s of selection){
    if(!Number.isInteger(s.seriesIndex)||!series[s.seriesIndex])continue;
    for(const id of selectedRowIds(series[s.seriesIndex].points,s.dataIndex))ids.add(id);
  }
  return Array.from(ids).sort((a,b)=>a-b);
}
export function selectRows(table:Table,ids:number[]|null):Table {
  if(ids===null)return table;
  const unique=new Set(ids);
  return {headers:table.headers,rows:table.rows.filter((_,i)=>unique.has(i))};
}
