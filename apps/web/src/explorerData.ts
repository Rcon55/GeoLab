import {fields,numberCell} from './data.ts';
import type {Decimal,Table} from './data.ts';

export type UnitMapping = {quantity:string;unit:string};
export type UnitMappings = Record<number,UnitMapping>;
export type TableSource = {
  id:string;name:string;table:Table;decimal:Decimal;units?:UnitMappings;
  canonical?:ReadonlyMap<number,WeakMap<string[],number>>;
};
export const operators = {
  category:'Is one of', exact:'Equals text', contains:'Contains text',
  gte:'At least', lte:'At most', range:'Between', empty:'Is empty', filled:'Is filled',
} as const;
export type Filter = {
  id:string;column:number;operator:keyof typeof operators;
  value:string;upper:string;categories:string[];lowerClosed:boolean;upperClosed:boolean;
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

const pressureUnits=[['Pa',1],['kPa',1000],['MPa',1000000],['bar',100000],['atm',101325],['at',98066.5],['psi',6894.757]] as const;
export const quantities = [
  ...fields.map(field=>field.key==='capillary_pressure_pa'?{...field,units:pressureUnits}:field),
  {key:'pressure_pa',label:'Pressure',units:pressureUnits},
  {key:'depth_m',label:'Depth',units:[['m',1],['ft',0.3048]]},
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

// Database units are codes; CSV/XLSX units are explicit user mappings.
const unitCodes:Record<string,string>={'1':'fraction','ohm.m':'Ω·m',one:'fraction',fraction:'fraction',percent:'%',pct:'%',
  m2:'m²',md:'mD',mD:'mD',d:'D',pa:'Pa',kpa:'kPa',mpa:'MPa',ohm_m:'Ω·m'};
export function unitFactor(quantity:string,unit:string) {
  return quantities.find(q=>q.key===quantity)?.units.find(([name])=>name===(unitCodes[unit]??unit))?.[1];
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
