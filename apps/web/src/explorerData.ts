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

export const quantities = [
  ...fields.map(field=>({...field,units:unitEntries(field.key)})),
  {key:'pressure_pa',label:'Pressure',units:unitEntries('pressure_pa')},
  {key:'relative_permeability_fraction',label:'Relative permeability',units:unitEntries('relative_permeability_fraction')},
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
