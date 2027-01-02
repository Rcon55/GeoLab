import {numberCell} from './data.ts';
import type {Decimal,Table} from './data.ts';
import {dictionary,systemUnit,unitCodes} from '../../../src/geolab/units/dictionary.ts';
import {localSourceRef,rowRef,fieldRef} from '../../../src/geolab/identity.ts';
import type {SourceRevisionRef,RowRef,FieldRef} from '../../../src/geolab/identity.ts';
export {applyRule,unitConversion,unitFactor,unitRule} from '../../../src/geolab/units/dictionary.ts';

export type UnitMapping = {quantity:string;unit:string};
export type UnitMappings = Record<number,UnitMapping>;
export type TableSource = {
  id:string;name:string;table:Table;decimal:Decimal;units?:UnitMappings;
  identity?:SourceIdentity;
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

/** Quantities that a column can hold. A number without a unit is not one of them. */
export const quantities:readonly {key:string;label:string;units:string[]}[] = Object.entries(dictionary)
  .filter(([key])=>key!=='unitless').map(([key,{label}])=>({key,label,units:unitCodes(key)}));

export const unitSystems = {si:{label:'SI'},metric:{label:'Metric oilfield'},us:{label:'US oilfield'}};
export type UnitSystem=keyof typeof unitSystems;
export const displayUnit=(quantity:string,system:UnitSystem)=>systemUnit(quantity,system);
