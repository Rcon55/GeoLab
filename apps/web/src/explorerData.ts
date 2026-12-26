import {fields,numberCell} from './data.ts';
import type {Decimal,Table} from './data.ts';
import {unitEntries,unitFactor} from '../../../src/geolab/project_io/source.ts';
import {localSourceRef,rowRef,fieldRef} from '../../../src/geolab/identity.ts';
import type {SourceRevisionRef,RowRef,FieldRef} from '../../../src/geolab/identity.ts';
export {unitFactor} from '../../../src/geolab/project_io/source.ts';

export type UnitMapping = {quantity:string;unit:string};
export type UnitMappings = Record<number,UnitMapping>;
export type TableSource = {
  id:string;name:string;table:Table;decimal:Decimal;units?:UnitMappings;
  identity?:SourceIdentity;
  canonical?:ReadonlyMap<number,WeakMap<string[],number>>;
};
export type SourceIdentity = {
  source:SourceRevisionRef; rows:readonly RowRef[]; fields:readonly FieldRef[];
  ordinals:readonly string[]; checksum:string|null; parsing:Readonly<Record<string,string|number>>;
};
export function sourceIdentity(id:string,table:Table,checksum:string|null=null,parsing:SourceIdentity['parsing']={}):SourceIdentity {
  const source=localSourceRef(id);
  const ordinals=table.rows.map((_,index)=>String(index+1));
  return {source,ordinals,rows:ordinals.map(ordinal=>rowRef(source,ordinal)),fields:table.headers.map((_,index)=>fieldRef(source,index)),checksum,parsing};
}
export const operators = {
  category:'Is one of', exact:'Equals text', contains:'Contains text',
  gte:'At least', lte:'At most', range:'Between', empty:'Is empty', filled:'Is filled',
} as const;
export type Filter = {
  id:string;column:number;operator:keyof typeof operators;
  value:string;upper:string;categories:string[];lowerClosed:boolean;upperClosed:boolean;domain?:'raw'|'normalized';
};
export type SourceRecord = {id:string;index:number;row:string[]};

export function matchingRecords(table:Table,decimal:Decimal,filters:Filter[],sampleColumn?:number) {
  const predicates=filters.map(filter=>{
    const {column,operator,value,upper,categories,lowerClosed,upperClosed}=filter;
    if(!table.headers[column])throw new Error('Choose a filter field.');
    switch(operator){
      case 'empty':return (row:string[])=>!row[column].trim();
      case 'filled':return (row:string[])=>!!row[column].trim();
      case 'category': {
        if(!categories.length)throw new Error('Select at least one category.');
        const allowed=new Set(categories);
        return (row:string[])=>allowed.has(row[column]);
      }
      case 'exact':
      case 'contains':
        if(!value.trim())throw new Error('Enter the text to match.');
        return (row:string[])=>operator==='exact'?row[column]===value:row[column].includes(value);
      default: {
        const a=numberCell(value,decimal);
        const b=operator==='range'?numberCell(upper,decimal):a;
        if(a===null||b===null||a>b)throw new Error('Enter valid numbers in ascending order using decimal “'+decimal+'”.');
        return (row:string[])=>{
          const n=numberCell(row[column],decimal);
          if(n===null)return false;
          if(operator==='gte')return n>=a;
          if(operator==='lte')return n<=a;
          return (lowerClosed?n>=a:n>a)&&(upperClosed?n<=b:n<b);
        };
      }
    }
  });
  return table.rows.flatMap((row,index)=>predicates.every(matches=>matches(row))
    ?[{id:sampleColumn===undefined?String(index+1):row[sampleColumn],index,row}]:[]);
}

export const quantities = [
  ...fields.map(field=>({...field,units:unitEntries(field.key)})),
  {key:'pressure_pa',label:'Pressure',units:unitEntries('pressure_pa')},
  {key:'depth_m',label:'Depth',units:unitEntries('depth_m')},
] as const;

export const unitSystems = {
  si:{label:'SI',units:{}},
  metric:{label:'Metric oilfield',units:{porosity_fraction:'%',water_saturation_fraction:'%',absolute_permeability_m2:'mD',capillary_pressure_pa:'bar',pressure_pa:'bar'}},
  us:{label:'US oilfield',units:{porosity_fraction:'%',water_saturation_fraction:'%',absolute_permeability_m2:'mD',capillary_pressure_pa:'psi',pressure_pa:'psi',depth_m:'ft'}},
} satisfies Record<string,{label:string;units:Record<string,string>}>;
export type UnitSystem=keyof typeof unitSystems;

export function displayUnit(quantity:string,system:UnitSystem) {
  const defaults:Record<string,string>=unitSystems[system].units;
  return defaults[quantity]??quantities.find(q=>q.key===quantity)?.units[0][0]??'';
}

export function withCanonicalUnits(source:TableSource):TableSource {
  const canonical=new Map<number,WeakMap<string[],number>>();
  for(const [key,mapping] of Object.entries(source.units??{})){
    const column=Number(key);
    const factor=unitFactor(mapping.quantity,mapping.unit);
    if(factor===undefined)continue;
    const values=new WeakMap<string[],number>();
    for(const row of source.table.rows){
      const raw=numberCell(row[column],source.decimal);
      if(raw!==null&&Number.isFinite(raw*factor))values.set(row,raw*factor);
    }
    canonical.set(column,values);
  }
  return {...source,canonical};
}

export function displayValue(source:TableSource,row:string[],column:number,targetFactor:number) {
  const canonical=source.canonical?.get(column)?.get(row);
  if(canonical===undefined)return '';
  const display=canonical/targetFactor;
  return Number.isFinite(display)?String(display):'';
}

export function displayTable(source:TableSource,rows:string[][],system:UnitSystem) {
  const columns=source.table.headers.map((header,index)=>{
    const mapping=source.units?.[index];
    if(!mapping||!source.canonical?.has(index))return null;
    const unit=displayUnit(mapping.quantity,system);
    const factor=unitFactor(mapping.quantity,unit);
    return factor===undefined?null:{header:header.replace(/ \[.*\]$/,'')+' ['+unit+']',factor};
  });
  if(columns.every(column=>column===null))return {table:{headers:source.table.headers,rows},decimal:source.decimal};
  const headers=source.table.headers.map((header,index)=>columns[index]?.header??header);
  return {table:{headers,rows:rows.map(row=>row.map((raw,index)=>{
    const column=columns[index];
    if(!column)return raw;
    const result=displayValue(source,row,index,column.factor);
    return source.decimal===','?result.replace('.',','):result;
  }))},decimal:source.decimal};
}
