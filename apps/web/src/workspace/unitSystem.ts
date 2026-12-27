import {createContext} from 'react';
import {displayUnit,unitFactor} from '../explorerData.ts';
import type {UnitSystem} from '../explorerData.ts';

/** `source` keeps every value in the unit declared by its own source. */
export type WorkspaceUnits=UnitSystem|'source';
export const WorkspaceUnitsContext=createContext<WorkspaceUnits>('source');

/** Unit shown by default for a declared quantity, or undefined when the source unit stays. */
export function systemUnit(system:WorkspaceUnits,quantity?:string,unit?:string|null){
  if(system==='source'||!quantity||!unit||unitFactor(quantity,unit)===undefined)return undefined;
  return displayUnit(quantity,system)||undefined;
}

/** Replaces the unit named in a header, or adds it. */
export const headerInUnit=(header:string,unit:string|undefined|null,target:string)=>
  unit&&header.includes('['+unit+']')?header.replace('['+unit+']','['+target+']'):header.replace(/ \[.*\]$/,'')+' ['+target+']';

/** Factor from the declared unit to the displayed one. Undefined when nothing changes. */
export function displayFactor(system:WorkspaceUnits,quantity?:string,unit?:string|null){
  const target=systemUnit(system,quantity,unit);
  if(!target||target===unit)return undefined;
  const from=unitFactor(quantity!,unit!)!,to=unitFactor(quantity!,target)!;
  return from===to?undefined:{unit:target,factor:from/to};
}
