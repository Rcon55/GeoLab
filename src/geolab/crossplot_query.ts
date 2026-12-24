import {cellValue,factor,fieldIndex,parseNumber,tableRecords} from './table_query.ts';
import type {RawRecord,TableQuery,TableSchema} from './table_query.ts';
import {rowRef} from './identity.ts';

export type CrossplotAxis={field:string;domain:'raw'|'normalized';scale:'linear'|'log'};
export type CrossplotQuery={version:1;table:TableQuery;x:CrossplotAxis;y:CrossplotAxis;displayLimit:number};
export type PairStatus='eligible'|'missing'|'invalid'|'nonpositive';
export function pairStatus(x:number|null,y:number|null,xScale:CrossplotAxis['scale'],yScale:CrossplotAxis['scale'],missing:boolean):PairStatus{
  if(missing)return 'missing';
  if(x===null||y===null||!Number.isFinite(x)||!Number.isFinite(y))return 'invalid';
  if((xScale==='log'&&x<=0)||(yScale==='log'&&y<=0))return 'nonpositive';
  return 'eligible';
}

function axisField(schema:TableSchema,axis:CrossplotAxis){
  if(!['raw','normalized'].includes(axis.domain)||!['linear','log'].includes(axis.scale))throw new Error('Invalid crossplot axis.');
  const index=fieldIndex(schema,axis.field);
  if(axis.domain==='normalized'&&factor(schema.fields[index])===undefined)throw new Error('Unknown analytical field unit.');
  return index;
}

/** Local wide-table adapter. The caller owns rendering, selection and export scope. */
export function queryCrossplot(schema:TableSchema,records:readonly RawRecord[],query:CrossplotQuery){
  if(query.version!==1||!Number.isSafeInteger(query.displayLimit)||query.displayLimit<1)throw new Error('Invalid crossplot query.');
  const xi=axisField(schema,query.x),yi=axisField(schema,query.y);
  const multiplier=(axis:CrossplotAxis,index:number)=>axis.domain==='raw'?1:factor(schema.fields[index])!;
  const xFactor=multiplier(query.x,xi),yFactor=multiplier(query.y,yi);
  const scaled=(raw:string,multiplier:number)=>{
    const value=parseNumber(raw,schema.decimal);
    return value===null?null:value*multiplier;
  };
  const recordsInScope=tableRecords(schema,records,query.table);
  const counts={eligible:0,missing:0,invalid:0,nonpositive:0};
  const points=[];
  for(const record of recordsInScope){
    const rawX=record.cells[xi]??'',rawY=record.cells[yi]??'';
    const x=scaled(rawX,xFactor),y=scaled(rawY,yFactor);
    const status=pairStatus(x,y,query.x.scale,query.y.scale,!rawX.trim()||!rawY.trim());
    counts[status]++;
    if(status==='eligible'&&points.length<query.displayLimit)points.push({x:x!,y:y!,row:record.ref??rowRef(schema.source,record.ordinal),measurements:[cellValue(schema,record,xi),cellValue(schema,record,yi)] as const});
  }
  return {version:1 as const,source:schema.source,revision:schema.revision,total:records.length,matched:recordsInScope.length,counts,points,limited:counts.eligible>points.length};
}

export type SelectionOperation='replace'|'union'|'intersect'|'subtract';
export function combineSelection<T>(previous:readonly T[],incoming:readonly T[],operation:SelectionOperation):T[]{
  const next=new Set(incoming);
  switch(operation){
    case 'replace': return [...next];
    case 'union': return [...new Set([...previous,...next])];
    case 'intersect': return [...new Set(previous.filter(value=>next.has(value)))];
    case 'subtract': return [...new Set(previous.filter(value=>!next.has(value)))];
  }
}

/** A scalar group must contribute exactly one measurement to this source-qualified sample. */
export function strictScalarPair<T>(x:readonly T[],y:readonly T[]){
  if(x.length>1||y.length>1)return {status:'ambiguous' as const};
  if(x.length!==1||y.length!==1)return {status:'missing' as const};
  return {status:'eligible' as const,measurements:[x[0],y[0]] as const};
}
