import {baseQuantity} from '../../../../src/geolab/units/dictionary.ts';
import {numberCell} from '../data.ts';
import {unitFactor} from '../explorerData.ts';
import {subsetScope,sampleField} from '../subsets.ts';
import type {AnalysisSource} from '../subsets';
import type {TrackScale} from './trackModel';

export type CoreField={ref:string;name:string;quantity?:string;unit?:string};
/** One core measurement drawn over the curves of a track. */
export type CoreView={id:string;field:string;color:string;/** In the unit of the dataset. */scale:TrackScale;/** Null follows the unit system of the workspace. Projects of earlier versions have nothing here and keep the unit of the dataset. */unit?:null};
export type CorePoint={ref:string;depth:number;value:number};
/** Which rows of a core dataset belong to the well of the logs. Set only by the person. */
export type CoreLink={sourceId:string;wellField:string;well:string};

const wellNames=['well','well_id','well name','скважина'];
/** What a dataset offers for a depth track, or undefined when it has no depth. */
export function coreFields(source:AnalysisSource){
  const scope=subsetScope(source);
  if(!scope)return undefined;
  const {fields,decimal}=scope.schema,published=!source.local;
  const depth=fields.findIndex(field=>published?field.ref===sampleField('depth_m'):baseQuantity(field.quantity)==='depth_m');
  if(depth<0)return undefined;
  const factor=published?1:unitFactor('depth_m',fields[depth].unit??'');
  if(factor===undefined)return undefined;
  const wells=fields.map((field,index)=>({field,index})).filter(({field})=>published?field.ref===sampleField('well_id'):!field.quantity);
  const guess=wells.find(({field})=>published||wellNames.includes(field.name.trim().toLocaleLowerCase()));
  const values:CoreField[]=fields.filter((field,index)=>index!==depth&&(published?!field.ref.startsWith('sample:'):
    !!field.quantity||scope.records.some(record=>numberCell(record.cells[index]??'',decimal)!==null)));
  return {scope,depth,factor,values,wellFields:wells.map(({field}):CoreField=>field),guess:guess?.field.ref??''};
}
export function wellValues(source:AnalysisSource,field:string){
  const scope=subsetScope(source),index=scope?.schema.fields.findIndex(item=>item.ref===field)??-1;
  return index<0?[]:[...new Set(scope!.records.map(record=>record.cells[index]?.trim()??'').filter(Boolean))].sort((a,b)=>a.localeCompare(b));
}

/** Points of one measurement at the depths given by the source. Nothing is shifted or averaged. `rows` narrows them to a subset. */
export function corePoints(source:AnalysisSource,link:CoreLink,field:string,rows?:ReadonlySet<string>){
  const found=coreFields(source);
  const points:CorePoint[]=[];
  let missing=0,repeated=0;
  if(!found)return {points,missing,repeated};
  const {scope,depth,factor}=found,{fields,decimal}=scope.schema;
  const value=fields.findIndex(item=>item.ref===field),well=fields.findIndex(item=>item.ref===link.wellField);
  const several=scope.repeated.get(field);
  if(value<0)return {points,missing,repeated};
  for(const {ref,cells} of scope.records){
    if(well>=0&&cells[well]?.trim()!==link.well||rows&&!rows.has(ref!))continue;
    if(several?.has(ref!)){repeated++;continue;}
    const at=numberCell(cells[depth]??'',decimal),reported=numberCell(cells[value]??'',decimal);
    if(at===null||reported===null)missing++;
    else points.push({ref:ref!,depth:at*factor,value:reported});
  }
  return {points,missing,repeated};
}

/** Depths of all rows of the well, in the order of the dataset. */
export function coreDepths(source:AnalysisSource,link:CoreLink){
  const found=coreFields(source);
  if(!found)return [];
  const {scope,depth,factor}=found,{fields,decimal}=scope.schema,well=fields.findIndex(item=>item.ref===link.wellField);
  return scope.records.flatMap(({cells})=>{const at=well>=0&&cells[well]?.trim()!==link.well?null:numberCell(cells[depth]??'',decimal);return at===null?[]:[at*factor];});
}

export function coreScale(points:readonly CorePoint[],log:boolean):TrackScale{
  const values=points.map(point=>point.value).filter(value=>!log||value>0);
  if(!values.length)return {left:log?.01:0,right:log?100:1,log};
  const min=values.reduce((a,b)=>Math.min(a,b)),max=values.reduce((a,b)=>Math.max(a,b));
  if(log)return {left:10**Math.floor(Math.log10(min)),right:10**(Math.floor(Math.log10(max))+1),log};
  const pad=(max-min)*.05||1;
  return {left:Number((min-pad).toPrecision(4)),right:Number((max+pad).toPrecision(4)),log};
}
/** Porosity and permeability where they are declared, otherwise the first measurement. */
export function firstCoreFields(values:readonly CoreField[]){
  const chosen=['porosity_fraction','absolute_permeability_m2'].flatMap(quantity=>values.find(field=>baseQuantity(field.quantity)===quantity)??[]);
  return chosen.length?chosen:values.slice(0,1);
}
