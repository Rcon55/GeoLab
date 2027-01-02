import {bedRow} from '../picking/readingTable.ts';
import {allReadings,boundsOf,findColumn,firstMethod,isCore,seriesOf} from '../picking/readings.ts';
import type {NewColumn} from '../picking/readings.ts';
import {rockLabel} from '../picking/layering.ts';
import type {Layering,Rock} from '../picking/layering.ts';
import type {DepthMatch} from '../picking/matching.ts';
import {fieldRef} from '../../../../src/geolab/identity.ts';
import type {LogSource} from '../logs/logSource.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {hash} from './leverettModel.ts';
import type {PlotLine} from './modelTables.ts';

/** A bed as a model reads it. Its name and rock are kept for the time when the division is gone. */
export type BedRow={id:string;name:string;rock:string|null;top:number;base:number};
/** Readings of one division, as they were when a model read them. Values stand in the units of the file. */
export type BedRows={layering:string;rows:readonly BedRow[];curves:readonly {position:number;values:readonly (number|null)[];/** Rows whose value a person chose. */manual:readonly number[]}[];/** Beds that are marked as not interpreted. */skipped:number};

/** Interpreted beds with the readings of curves of this file. */
export function readBeds(layering:Layering,file:LogSource,match:DepthMatch|undefined):BedRows{
  const columns=layering.readings.columns.filter(column=>!isCore(column)&&column.logId===file.id),series=new Map(columns.map(column=>[column.id,seriesOf(column,[file],[],match)]));
  const readings=allReadings(layering,series),shown=layering.beds.flatMap((bed,index)=>bed.skip?[]:[{bed,index}]);
  return {layering:layering.id,skipped:layering.beds.length-shown.length,rows:shown.map(({bed,index})=>({id:bed.id,name:bed.name||String(index+1),rock:bed.rock,...boundsOf(layering,index)})),
    curves:columns.flatMap(column=>{
      if(isCore(column)||!series.get(column.id))return [];
      const own=shown.map(({bed})=>readings.get(column.id)!.get(bed.id)!);
      return [{position:column.position,values:own.map(({value})=>value),manual:own.flatMap(({manual},index)=>manual?[index]:[])}];
    })};
}
/**
 * The file as models read it by beds: a row for a bed, at its middle, with the curves at their own positions.
 * Equations and conditions of a model are then the same for depths and for beds.
 */
export function bedSource(file:LogSource,beds:BedRows):LogSource{
  const read=new Map(beds.curves.map(curve=>[curve.position,curve]));
  return {...file,beds,spectra:[],images:[],logs:{...file.logs,depthsM:Float64Array.from(beds.rows,({top,base})=>(top+base)/2),
    curves:file.logs.curves.map(curve=>({...curve,shape:[1],values:Float64Array.from(beds.rows,(_,index)=>read.get(curve.position)?.values[index]??NaN)}))}};
}
/** Readings can change under the same curve, so they belong to the input together with the beds. */
export function withBeds<Prepared extends {fingerprint?:string;input?:object}>(source:LogSource|undefined,prepared:Prepared):Prepared{
  return source?.beds&&prepared.fingerprint?{...prepared,fingerprint:hash(JSON.stringify(['beds-1',prepared.fingerprint,source.beds.layering,source.beds.rows.map(({id,top,base})=>[id,top,base]),prepared.input]))}:prepared;
}
/** Values of beds as steps on the depths of the file. A bed without a value leaves a gap. */
export function bedSteps(rows:LogSource,{rows:beds}:BedRows,file:LogSource):LogSource{
  const {depthsM}=file.logs,at=new Int32Array(depthsM.length).fill(-1);
  for(let index=0;index<depthsM.length;index++){
    let low=0,high=beds.length-1;
    while(low<high){const middle=(low+high+1)>>1;if(beds[middle].top<=depthsM[index])low=middle;else high=middle-1;}
    if(beds.length&&beds[low].top<=depthsM[index]&&depthsM[index]<beds[low].base)at[index]=low;
  }
  return {...rows,logs:{...rows.logs,depthsM,curves:rows.logs.curves.map(curve=>({...curve,values:Float64Array.from(at,row=>row<0?NaN:curve.values[row])}))}};
}
/** The bed that holds a depth. A boundary belongs to no bed, because core does not tell its side. */
export const bedAt=({rows}:BedRows,depth:number)=>rows.findIndex(({top,base})=>top<depth&&depth<base);

/** The same beds stand behind both inputs. */
export const sameBeds=(a:BedRows|undefined,b:BedRows|undefined)=>!!a&&!!b&&a.layering===b.layering&&a.rows.length===b.rows.length&&a.rows.every(({id,top,base},index)=>id===b.rows[index].id&&top===b.rows[index].top&&base===b.rows[index].base);
/** Curves of the model that the division has no readings of. */
export const unread=(source:LogSource|undefined,positions:readonly number[])=>source?.beds?positions.filter(position=>position>0&&!source.beds!.curves.some(curve=>curve.position===position)):[];
export const newReadings=(file:LogSource,layering:Layering,positions:readonly number[]):NewColumn[]=>positions.flatMap(position=>{
  const curve=file.logs.curves[position-1];
  return curve&&!findColumn(layering.readings,{logId:file.id,position})?[{logId:file.id,position,name:curve.name,unit:curve.unit,method:firstMethod(file.quantities[position])}]:[];
});

type Translate=(text:string)=>string;
type Made={table:IdentifiedTable;lines?:PlotLine[];marks?:{column:number}[]};
const text=(value:number)=>String(Number(value.toPrecision(10)));
/** Rows of a model table are beds: their names and limits take the place of the depth. Other fields keep their numbers, so charts keep their axes. */
export function bedTable<Table extends Made>(made:Table,source:LogSource,start:number,/** Numbers of fields: the depth that leaves, results, and marks that are often empty. */{depth,results,marks=[],first:base=900}:{depth:number;results:readonly number[];marks?:readonly number[];/** First of five free numbers. */first?:number},layering:Layering|undefined,rocks:readonly Rock[],t:Translate):Table{
  const beds=source.beds;
  if(!beds)return made;
  const {table}=made,own=table.identity.source,drop=table.identity.fields.indexOf(fieldRef(own,depth)),names=new Map(layering?.beds.map((bed,index)=>[bed.id,{name:bed.name||String(index+1),rock:bed.rock}]));
  const first=[['Bed',base],['Lithology',base+1],['Top [m]',base+2],['Base [m]',base+3]] as const,without=<Value,>(items:readonly Value[])=>items.filter((_,index)=>index!==drop);
  const fields=table.identity.fields,numbered=(list:readonly number[])=>list.map(number=>fields.indexOf(fieldRef(own,number))).filter(column=>column>=0),given=numbered(results),aside=new Set([...given,...numbered(marks),drop]);
  /** Which reading a bed lacks, or that the equation gives nothing. */
  const reason=(row:readonly string[])=>{
    if(given.every(column=>row[column]!==''))return '';
    const lost=table.table.headers.filter((_,column)=>!aside.has(column)&&row[column]==='');
    return lost.length?t('no value of')+': '+lost.join(', '):t('the equation gives no value');
  };
  const place=(column:number)=>column+first.length-(column>drop?1:0);
  return {...made,...made.lines&&{lines:made.lines.map(line=>({...line,x:place(line.x),y:place(line.y)}))},...made.marks&&{marks:made.marks.map(mark=>({...mark,column:place(mark.column)}))},
    table:{...table,table:{headers:[...first.map(([name])=>name.replace(/^[^[]+/,part=>t(part.trim())+(name.includes('[')?' ':''))),...without(table.table.headers),t('Why there is no value')],rows:table.table.rows.map((row,index)=>{
        const bed=beds.rows[start+index],now=names.get(bed.id)??bed,rock=rocks.find(item=>item.id===now.rock);
        return [now.name,rock?rockLabel(rock,t):'',text(bed.top),text(bed.base),...without(row),reason(row)];
      })},
      units:{...Object.fromEntries(Object.entries(table.units??{}).filter(([index])=>Number(index)!==drop).map(([index,unit])=>[place(Number(index)),unit])),2:{quantity:'depth_m',unit:'m'},3:{quantity:'depth_m',unit:'m'}},
      // A row is the same bed that the table of readings names.
      identity:{...table.identity,rows:table.table.rows.map((_,index)=>bedRow(beds.layering,beds.rows[start+index].id)),fields:[...first.map(([,number])=>fieldRef(own,number)),...without(table.identity.fields),fieldRef(own,base+4)]}}};
}
