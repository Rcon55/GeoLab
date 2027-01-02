import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import {logUnit,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import type {OriginRecord} from '../workspace/OriginDialog.tsx';
import type {IdentifiedTable} from '../workspace/relations.ts';
import type {LogSource} from './logSource.ts';

const text=(value:number)=>Number.isNaN(value)?'':String(Number(value.toPrecision(10)));
/** Curves with one number at a depth. Columns of an array tool have their own views. */
const columnsOf=({logs}:LogSource)=>logs.curves.filter(curve=>curve.values.length===logs.depthsM.length);
export const hasSampleTable=(source:LogSource)=>columnsOf(source).length>0;
/**
 * A row for every depth of the file, a column for every curve, in the units of the file.
 * A row is the same depth that tables of models name, so a selection reaches the tracks and back.
 */
export function sampleTable(source:LogSource,depthName:string):IdentifiedTable{
  const own=localSourceRef(source.id),{depthsM}=source.logs,curves=columnsOf(source),names=curves.map(({name})=>name);
  const headers=[depthName+' [m]',...curves.map(({name,unit,position})=>(names.indexOf(name)===names.lastIndexOf(name)?name:name+' #'+position)+(unit?` [${unitLabel(unit)}]`:''))];
  const ordinals=Array.from(depthsM,(_,index)=>String(index+1));
  return {id:source.id,name:source.name,decimal:'.',table:{headers,rows:ordinals.map((_,index)=>[text(depthsM[index]),...curves.map(({values})=>text(values[index]))])},
    units:Object.fromEntries([[0,{quantity:'depth_m',unit:'m'}],...curves.flatMap(({position,unit},index)=>{const quantity=source.quantities[position];const code=quantity&&logUnit(quantity,unit);return code?[[index+1,{quantity,unit:code}]]:[];})]),
    // Zero is the depth, as positions of curves start with one.
    identity:{source:own,rows:ordinals.map(ordinal=>rowRef(own,ordinal)),fields:[0,...curves.map(({position})=>position)].map(position=>fieldRef(own,position)),ordinals,checksum:source.checksum||null,parsing:{}}};
}
export function sampleOrigins(source:LogSource,table:IdentifiedTable,row:number):OriginRecord[]{
  const depth=source.logs.depthsM[row];
  return columnsOf(source).map(({name,unit,values,description})=>({source:source.fileName,locator:depth+' m',field:name,value:Number.isNaN(values[row])?null:values[row],unit:unitLabel(unit),id:table.identity.rows[row],checksum:source.checksum,context:description}));
}
