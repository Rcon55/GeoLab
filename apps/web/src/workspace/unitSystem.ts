import {createContext} from 'react';
import {baseQuantity,quantityOf,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import type {DisplaySystem} from '../dictionary/set.ts';
import {displayUnit,unitConversion,unitRule} from '../explorerData.ts';
import type {UnitSystem} from '../explorerData.ts';

/** `source` keeps every value in the unit declared by its own source. An own system is a copy, so a later change of the set does not touch open data. */
export type WorkspaceUnits=UnitSystem|'source'|DisplaySystem;
/** One text for equal systems, whatever the order of their parts. */
export const systemKey=(system:WorkspaceUnits)=>typeof system==='string'?system:JSON.stringify([system.dimensions,system.quantities].map(part=>Object.entries(part).sort(([a],[b])=>a<b?-1:1)));
/** What is chosen for a quantity goes first, then for the quantity it is a kind of, then for the dimension. */
const ownSystemUnit=({dimensions,quantities}:DisplaySystem,quantity:string)=>[quantity,baseQuantity(quantity)].flatMap(id=>Object.hasOwn(quantities,id)?quantities[id]:[])[0]
  ??(Object.hasOwn(dimensions,quantityOf(quantity)?.dimension??'')?dimensions[quantityOf(quantity)!.dimension]:undefined);
export const WorkspaceUnitsContext=createContext<WorkspaceUnits>('source');

/** Unit shown by default for a declared quantity, or undefined when the source unit stays. */
export function systemUnit(system:WorkspaceUnits,quantity?:string,unit?:string|null){
  if(system==='source'||!quantity||!unit||!unitRule(quantity,unit))return undefined;
  if(typeof system==='string')return displayUnit(quantity,system)||undefined;
  const own=ownSystemUnit(system,quantity);
  return own&&unitRule(quantity,own)?own:undefined;
}

/** Replaces the unit named in a header, or adds it. */
export function headerInUnit(header:string,unit:string|undefined|null,target:string){
  const from='['+unitLabel(unit??'')+']',to='['+unitLabel(target)+']';
  return unit&&header.includes(from)?header.replace(from,()=>to):header.replace(/ \[.*\]$/,'')+' '+to;
}

/** From the declared unit to the displayed one. Undefined when nothing changes. */
export function displayRule(system:WorkspaceUnits,quantity?:string,unit?:string|null){
  const target=systemUnit(system,quantity,unit);
  if(!target||target===unit)return undefined;
  const rule=unitConversion(quantity!,unit!,target)!;
  return rule.factor===1&&!rule.offset?undefined:{unit:target,rule};
}
