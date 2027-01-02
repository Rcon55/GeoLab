import {analysisRule,cellValue,fieldIndex,parseNumber,tableRecords,validateQuery} from './table_query.ts';
import type {RawRecord,TableQuery,TableSchema} from './table_query.ts';
import {rowRef} from './identity.ts';

import {applyRule,baseQuantity,unitConversion} from './units/dictionary.ts';
import type {UnitRule} from './units/dictionary.ts';
import type {Cell} from './table_query.ts';

export type Range = {min:number;max:number};
export type CrossplotAxis = {
  field:string;
  domain:'raw'|'normalized';
  unit?:string;
  scale:'linear'|'log';
  bounds?:Range|null;
};
export type Pairing =
  | {kind:'wide'}
  | {kind:'scalar';xGroup:string;yGroup:string}
  | {kind:'observation';experiment:string;xSeries:string;ySeries:string;xMethod:string;yMethod:string;replicates:'unique'|'same-label'};
export type CrossplotQuery = {
  version:1;
  table:TableQuery;
  x:CrossplotAxis;
  y:CrossplotAxis;
  pairing?:Pairing;
  color?:{field:string;mode:'numeric'|'category';scale:'linear'|'log'};
  displayLimit:number;
};
export type PairStatus='eligible'|'missing'|'invalid'|'nonpositive';
export type Exclusion=Exclude<PairStatus,'eligible'>|'ambiguous'|'physical'|'outside'|'incompatible';
export type CrossplotPoint={
  x:number;y:number;row:string;rows:readonly [string,string];measurements:readonly [Cell,Cell];
};
export type Diagnostic={status:Exclusion;rows:string[];measurements:string[]};
export const emptyDiagnostics=()=>({missing:0,invalid:0,physical:0,ambiguous:0,incompatible:0,nonpositive:0,outside:0,eligible:0});
export type CrossplotResult={
  version:1;source:string;revision:string;total:number;matched:number;
  counts:ReturnType<typeof emptyDiagnostics>;points:CrossplotPoint[];limited:boolean;
  diagnostics:Diagnostic[];query:CrossplotQuery;
};
export function pairStatus(x:number|null,y:number|null,xScale:CrossplotAxis['scale'],yScale:CrossplotAxis['scale'],missing:boolean):PairStatus{
  if(missing)return 'missing';
  if(x===null||y===null||!Number.isFinite(x)||!Number.isFinite(y))return 'invalid';
  if((xScale==='log'&&x<=0)||(yScale==='log'&&y<=0))return 'nonpositive';
  return 'eligible';
}

export function validateCrossplot(schema:TableSchema,query:CrossplotQuery,adapter:Pairing['kind']='wide'){
  if(query.version!==1||!Number.isSafeInteger(query.displayLimit)||query.displayLimit<1||query.displayLimit>5000||
    (query.pairing?.kind??'wide')!==adapter)throw new Error('Invalid crossplot query.');
  validateQuery(schema,query.table);
  const policy=query.pairing;
  if(policy?.kind==='scalar'&&(!policy.xGroup||!policy.yGroup||policy.xGroup===policy.yGroup))throw new Error('Invalid scalar groups.');
  if(policy?.kind==='observation'&&(!['unique','same-label'].includes(policy.replicates)||
     ![policy.xSeries,policy.ySeries,policy.xMethod,policy.yMethod].every(v=>v?.trim())||
     (query.x.field===query.y.field&&policy.xSeries===policy.ySeries&&policy.xMethod===policy.yMethod)))throw new Error('Invalid observation roles.');
  const color=query.color;
  if(color){
    fieldIndex(schema,color.field);
    if(!['numeric','category'].includes(color.mode)||!['linear','log'].includes(color.scale))throw new Error('Invalid color field.');
  }
  function resolve(axis:CrossplotAxis){
    if(!['raw','normalized'].includes(axis.domain)||!['linear','log'].includes(axis.scale))throw new Error('Invalid crossplot axis.');
    const index=fieldIndex(schema,axis.field),field=schema.fields[index];
    const unit=axis.unit??(axis.domain==='normalized'?field.analysisUnit:field.unit);
    let rule=axis.domain==='normalized'?analysisRule(field):{factor:1,offset:0};
    if(!rule)throw new Error('Unknown analytical field unit.');
    const native=axis.domain==='normalized'?field.analysisUnit:field.unit;
    if(unit!==native){
      const shown=field.quantity&&native&&unit?unitConversion(field.quantity,native,unit):undefined;
      if(!shown)throw new Error('Incompatible crossplot unit.');
      rule={factor:rule.factor*shown.factor,offset:applyRule(rule.offset,shown)};
    }
    const b=axis.bounds;
    if(b&&(!Number.isFinite(b.min)||!Number.isFinite(b.max)||b.min>=b.max||(axis.scale==='log'&&b.min<=0)))throw new Error('Invalid crossplot bounds.');
    return {index,rule,unit,quantity:field.quantity};
  }
  return {x:resolve(query.x),y:resolve(query.y)};
}

export function physicallyInvalid(value:number,quantity?:string){
  const known=baseQuantity(quantity);
  if(!known)return false;
  if(['porosity_fraction','water_saturation_fraction'].includes(known))return value<0||value>1;
  return ['absolute_permeability_m2','relative_permeability_fraction','resistivity_ohm_m','temperature_k'].includes(known)&&value<0;
}

type Projection={
  index:number;x:number|null;y:number|null;status:Exclusion|'eligible';
};
type QueryOptions={
  /** Receives lightweight projections for in-memory aggregation only. */
  visit?:(point:Projection)=>void;
  diagnosticOffset?:number;
  diagnosticsLimit?:number;
  scalar?:readonly {sample:string;measurements:readonly string[];status:'missing'|'ambiguous'|'eligible'}[];
};

/** Table filters and revisions apply before classification. S03 pagination does not truncate a plot. */
export function queryCrossplot(schema:TableSchema,records:readonly RawRecord[],query:CrossplotQuery,options:QueryOptions={}):CrossplotResult{
  const {x:axisX,y:axisY}=validateCrossplot(schema,query,options.scalar?'scalar':'wide');
  if(options.scalar&&(options.scalar.length!==records.length||options.scalar.some(pair=>
    !pair.sample||(pair.status==='eligible'&&(pair.measurements.length!==2||pair.measurements.some(ref=>!ref)||pair.measurements[0]===pair.measurements[1])))))
    throw new Error('Invalid scalar provenance.');
  const {diagnosticOffset=0,diagnosticsLimit=50}=options;
  if(!Number.isSafeInteger(diagnosticOffset)||diagnosticOffset<0||!Number.isInteger(diagnosticsLimit)||diagnosticsLimit<0||diagnosticsLimit>100)
    throw new Error('Invalid diagnostic window.');
  const scoped=tableRecords(schema,records,query.table);
  const counts=emptyDiagnostics(),points:CrossplotPoint[]=[],diagnostics:Diagnostic[]=[];
  let excluded=0;
  const inside=(v:number,b?:Range|null)=>!b||(v>=b.min&&v<=b.max);
  const fx=analysisRule(schema.fields[axisX.index]),fy=analysisRule(schema.fields[axisY.index]);
  const physical=(n:number|null,i:number,rule:UnitRule|undefined)=>
    n!==null&&!!rule&&physicallyInvalid(applyRule(n,rule),schema.fields[i].quantity);
  const position=query.table.filters.length||query.table.sort.length||query.table.rowRefs?new Map(records.map((r,i)=>[r,i])):null;
  for(const [offset,record] of scoped.entries()){
    const index=position?.get(record)??offset;
    const scalar=options.scalar?.[index];
    const rawX=record.cells[axisX.index]??'',rawY=record.cells[axisY.index]??'';
    const a=parseNumber(rawX,schema.decimal),b=parseNumber(rawY,schema.decimal);
    const x=a===null?null:applyRule(a,axisX.rule),y=b===null?null:applyRule(b,axisY.rule);
    const status=pairStatus(x,y,query.x.scale,query.y.scale,!rawX.trim()||!rawY.trim());
    let reason:Projection['status']=scalar?.status??'eligible';
    if(reason==='eligible'){
      if(status!=='eligible')reason=status;
      else if(physical(a,axisX.index,fx)||physical(b,axisY.index,fy))reason='physical';
      else if(!inside(x!,query.x.bounds)||!inside(y!,query.y.bounds))reason='outside';
    }
    counts[reason]++;
    options.visit?.({index,x,y,status:reason});
    if(reason==='eligible'&&points.length>=query.displayLimit)continue;
    if(reason!=='eligible'&&(excluded++<diagnosticOffset||diagnostics.length>=diagnosticsLimit))continue;
    const row=scalar?.sample??record.ref??rowRef(schema.source,record.ordinal);
    const measurements=[cellValue(schema,record,axisX.index),cellValue(schema,record,axisY.index)] as const;
    if(reason==='eligible'){
      const [left,right]=measurements;
      points.push({x:x!,y:y!,row,rows:[row,row],measurements:scalar
        ?[{...left,measurement:scalar.measurements[0]},{...right,measurement:scalar.measurements[1]}]:measurements});
    }
    else diagnostics.push({status:reason,rows:[row],measurements:scalar?[...scalar.measurements]:measurements.map(cell=>cell.measurement)});
  }
  return {version:1,source:schema.source,revision:schema.revision,query,total:records.length,matched:scoped.length,
    counts,points,diagnostics,limited:counts.eligible>points.length};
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
