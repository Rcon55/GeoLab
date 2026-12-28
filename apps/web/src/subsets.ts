import {createQuery,memoryRecords,memorySchema} from './workspace/tableAdapter.ts';
import {tableRecords} from '../../../src/geolab/table_query.ts';
import type {Field,RawRecord,TableFilter,TableSchema} from '../../../src/geolab/table_query.ts';
import type {Table} from './data';
import type {Filter} from './explorerData';
import {measurementGroups} from './scientificQuery.ts';
import type {Group,QueryInput} from './scientificQuery';
import {sampleIdentity} from './scientificIdentity.ts';
import type {IdentifiedTable} from './workspace/relations';

/** One dataset of the session: a local table, or the records of a published dataset or a database release. */
export type AnalysisSource={
  id:string;name:string;kind:'local'|'public'|'release';
  local?:IdentifiedTable;original?:IdentifiedTable;scientific?:QueryInput;
};
/** Conditions name a source field, a sample attribute or a measurement group, never a column of one chart. */
export type SubsetFilter=TableFilter&{id:string};
export type Subset={id:string;sourceId:string;name:string;filters:SubsetFilter[]};
export type SubsetScope={
  schema:TableSchema;table:Table;records:RawRecord[];
  /** Records with several values of a measurement group. They never satisfy a condition on that group. */
  repeated:ReadonlyMap<string,ReadonlySet<string>>;
};
export type SubsetMembers={ids:ReadonlySet<string>;total:number;matched:number;missing:number;repeated:number};

/** Property codes that have a quantity with convertible units. */
const propertyQuantities:Record<string,string>={porosity:'porosity_fraction',absolute_permeability:'absolute_permeability_m2',electrical_resistivity:'resistivity_ohm_m'};
export const propertyQuantity=(property:string):string|undefined=>propertyQuantities[property];

const groupCache=new WeakMap<QueryInput,Group[]>();
export function sourceGroups(data:QueryInput):Group[]{
  let groups=groupCache.get(data);
  if(!groups){groups=measurementGroups(data).groups;groupCache.set(data,groups);}
  return groups;
}

export const sampleFields=['sample_id','original_sample_label','well_id','depth_m','lithology'] as const;
export const sampleField=(name:typeof sampleFields[number])=>'sample:'+name;
export const groupField=(key:string)=>'group:'+key;

function scientificScope(data:QueryInput):SubsetScope{
  const groups=sourceGroups(data);
  const attributes=sampleFields.filter(name=>data.samples.some(sample=>sample[name]!=null&&sample[name]!==''));
  const fields:Field[]=[...attributes.map(name=>({ref:sampleField(name),name})),
    ...groups.map(group=>({ref:groupField(group.key),name:group.label,quantity:propertyQuantity(group.property),unit:group.unit}))];
  const repeated=new Map<string,Set<string>>();
  const values=groups.map(group=>{
    const bySample=new Map<string,string>(),several=new Set<string>();
    for(const row of group.rows){
      const sample=sampleIdentity(row);
      if(bySample.has(sample))several.add(sample);
      bySample.set(sample,String(row.value));
    }
    for(const sample of several)bySample.delete(sample);
    repeated.set(groupField(group.key),several);
    return bySample;
  });
  const records=data.samples.map((sample,index)=>{
    const ref=sampleIdentity(sample);
    return {ordinal:String(index+1),ref,cells:[...attributes.map(name=>String(sample[name]??'')),...values.map(column=>column.get(ref)??'')]};
  });
  return {schema:{source:'samples',revision:'original',decimal:'.',fields},records,repeated,
    table:{headers:fields.map(field=>field.name),rows:records.map(record=>record.cells)}};
}

const scopes=new WeakMap<object,SubsetScope>();
export function subsetScope(source:Pick<AnalysisSource,'local'|'scientific'>):SubsetScope|undefined{
  const key=source.local??source.scientific;
  if(!key)return undefined;
  let scope=scopes.get(key);
  if(!scope){
    scope=source.local?{schema:memorySchema(source.local),records:memoryRecords(source.local,source.local.identity.rows),table:source.local.table,repeated:new Map()}:
      scientificScope(source.scientific!);
    scopes.set(key,scope);
  }
  return scope;
}

/** Applies all conditions. Throws when one of them is incomplete or invalid. */
export function subsetMembers(scope:SubsetScope,filters:readonly SubsetFilter[]):SubsetMembers{
  const {schema,records,repeated}=scope;
  const matched=tableRecords(schema,records,createQuery(schema,[...filters]));
  const measured=[...new Set(filters.map(filter=>filter.field))].filter(field=>repeated.has(field));
  const severalValues=(ref:string)=>measured.some(field=>repeated.get(field)!.has(ref));
  const ids=new Set<string>();
  for(const {ref} of matched)if(!severalValues(ref!))ids.add(ref!);
  let missing=0,several=0;
  if(measured.length){
    const columns=measured.map(field=>schema.fields.findIndex(item=>item.ref===field));
    for(const record of records){
      if(severalValues(record.ref!))several++;
      else if(columns.some(column=>!record.cells[column]))missing++;
    }
  }
  return {ids,total:records.length,matched:ids.size,missing,repeated:several};
}

export const toSubsetFilters=(scope:SubsetScope,filters:readonly Filter[]):SubsetFilter[]=>
  filters.map(({column,...filter})=>({...filter,field:scope.schema.fields[column]?.ref??''}));
export const toColumnFilters=(scope:SubsetScope,filters:readonly SubsetFilter[]):Filter[]=>
  filters.map(({field,...filter})=>({...filter,column:scope.schema.fields.findIndex(item=>item.ref===field)}));

/** Keeps the chosen rows of a local table together with their identities. */
export function restrictTable(source:IdentifiedTable,ids:ReadonlySet<string>,rows:readonly string[]=source.identity.rows):IdentifiedTable{
  const keep=<T,>(values:readonly T[])=>values.filter((_,index)=>ids.has(rows[index]));
  return {...source,table:{headers:source.table.headers,rows:keep(source.table.rows)},
    identity:{...source.identity,rows:keep(source.identity.rows),ordinals:keep(source.identity.ordinals)}};
}
