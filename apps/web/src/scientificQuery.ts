import {strictScalarPair} from '../../../src/geolab/crossplot_query.ts';
import type {Row} from './databaseQuery';
import type {Table} from './data';
import {scopedIdentity,sampleIdentity,measurementIdentity,releaseScope} from './scientificIdentity.ts';
export type QueryInput={samples:Row[];experiments:Row[];results:Row[];conditions:Row[];fluids:Row[]};
const semantics=['property_code','unit_code','method_code','phase','saturation_basis','porosity_basis','direction','constituent','pressure_phase_a','pressure_phase_b','pressure_convention','origin','quality_flag','branch'] as const;
const conditionFields=['kind_code','unit_code','value','pressure_reference','fluid_id','secondary_fluid_id','origin','description'] as const;
const fluidFields=['fluid_id','phase','fluid_name','wetting_role','composition_notes'] as const;
const tuple=(r:Row,fields:readonly string[])=>fields.map(k=>r[k]??null);
const id=(...v:unknown[])=>JSON.stringify(v);
const text=(v:Row[string]|undefined)=>v==null?'':String(v);
function index(rows:Row[],key:(r:Row)=>string){const m=new Map<string,Row[]>();for(const r of rows){const k=key(r);const a=m.get(k);if(a)a.push(r);else m.set(k,[r]);}return m;}
export type Group={key:string;label:string;property:string;unit:string;method:string;context:string;conditions:string;rows:Row[];sampleCount:number};
export function measurementGroups(input:QueryInput){
 const exp=index(input.experiments,r=>scopedIdentity(r,'experiment_id'));
 const byExperiment=index(input.results,r=>scopedIdentity(r,'experiment_id'));
 const byCondition=index(input.conditions,r=>id(scopedIdentity(r,'experiment_id'),r.condition_set_id));
 const byFluid=index(input.fluids,r=>id(scopedIdentity(r,'experiment_id'),r.condition_set_id));
 const identities=index(input.results,r=>measurementIdentity(r)??'');
 const groups=new Map<string,Group>();let excludedMultiStep=0,excludedQuality=0,excludedInvalid=0;
 for(const r of input.results){
  const e=exp.get(scopedIdentity(r,'experiment_id'));
  const measurement=measurementIdentity(r);
  if(releaseScope(r)&&(!measurement||identities.get(measurement)?.length!==1)){excludedInvalid++;continue;}
  if(e?.length!==1||!r.sample_id||!r.property_code||!r.unit_code||!r.method_code||typeof r.value!=='number'||!Number.isFinite(r.value)||e[0].sample_id!==r.sample_id){excludedInvalid++;continue;}
  const observations=byExperiment.get(scopedIdentity(r,'experiment_id'))??[];
  if(new Set(observations.map(o=>o.step_id)).size!==1||r.cycle_index!=null||['drainage','imbibition'].includes(text(r.branch))||['capillary_pressure','nmr_t2','nmr_amplitude'].includes(text(r.property_code))){excludedMultiStep++;continue;}
  if(!['accepted','unreviewed'].includes(text(r.quality_flag))){excludedQuality++;continue;}
  const conditionKey=id(scopedIdentity(r,'experiment_id'),r.effective_condition_set_id);
  const c=(byCondition.get(conditionKey)??[]).map(x=>tuple(x,conditionFields)).map(x=>JSON.stringify(x)).sort();
  const f=(byFluid.get(conditionKey)??[]).map(x=>tuple(x,fluidFields)).map(x=>JSON.stringify(x)).sort();
  const state=r.effective_condition_set_id==null?'not recorded':c.length||f.length?'recorded':'set without recorded values';
  const context=id(state,c,f);
  const run=tuple(e[0],['analysis_type','protocol_reference','sample_preparation','laboratory','instrument_name','instrument_model']);
  const k=id(tuple(r,semantics),run,context);
  const qualifiers=[r.phase,r.porosity_basis,r.saturation_basis,r.direction,r.constituent,r.origin,r.quality_flag].filter(x=>x!=null&&x!=='').map(String).join(' · ');
  const conditionLabel=state==='recorded'?[
   ...(byCondition.get(conditionKey)??[]).map(x=>[x.kind_code,x.value,x.unit_code,x.pressure_reference].filter(v=>v!=null).join(' ')),
   ...(byFluid.get(conditionKey)??[]).map(x=>[x.fluid_name??x.phase,x.wetting_role].filter(v=>v!=null).join(' '))
  ].join('; '):state;
  let g=groups.get(k);
  if(!g){g={key:k,label:[text(r.property_code)+' ['+text(r.unit_code)+']',text(r.method_code),qualifiers,text(e[0].analysis_type),conditionLabel].filter(Boolean).join(' · '),property:text(r.property_code),unit:text(r.unit_code),method:text(r.method_code),context:run.filter(v=>v!=null).join(' · '),conditions:conditionLabel,rows:[],sampleCount:0};groups.set(k,g);}
  g.rows.push(r);
 }
 for(const g of groups.values())g.sampleCount=new Set(g.rows.map(sampleIdentity)).size;
 return {groups:[...groups.values()].sort((a,b)=>a.label.localeCompare(b.label)||a.key.localeCompare(b.key)),excludedMultiStep,excludedQuality,excludedInvalid};
}
export function pairGroups(samples:Row[],x:Group,y:Group,well='',includeUnpaired=false){
 if(x.key===y.key)throw new Error('Choose two different measurement groups.');
 const xm=index(x.rows,sampleIdentity),ym=index(y.rows,sampleIdentity);
 const table:Table={headers:['X: '+x.property+' ['+x.unit+']','Y: '+y.property+' ['+y.unit+']','sample_id','sample_label','well_id','depth_m','X experiment','X series','X step','X replicate','X source file','X source locator','Y experiment','Y series','Y step','Y replicate','Y source file','Y source locator'],rows:[]};
 let missing=0,ambiguous=0,scope=0;
 const references:{sample:string; measurements:Row[]}[]=[];
 const seen=new Set<string>();
 for(const s of samples){
  if(well&&s.well_id!==well)continue;
  const sid=text(s.sample_id),sample=sampleIdentity(s);if(!sid||seen.has(sample))throw new Error('Duplicate or missing sample identity. Reload query data.');seen.add(sample);scope++;
  const a=xm.get(sample)??[],b=ym.get(sample)??[];
  const metadata=[sid,text(s.original_sample_label),text(s.well_id),text(s.depth_m)];
  const pair=strictScalarPair(a,b);
  if(pair.status!=='eligible'){
   if(pair.status==='ambiguous')ambiguous++;else missing++;
   if(includeUnpaired){table.rows.push(['','',...metadata,...Array<string>(12).fill('')]);references.push({sample,measurements:[...a,...b]});}
   continue;
  }
  const provenance=(r:Row)=>['experiment_id','series_id','step_id','replicate_index','source_file_id','source_locator'].map(k=>text(r[k]));
  const [left,right]=pair.measurements;
  table.rows.push([text(left.value),text(right.value),...metadata,...provenance(left),...provenance(right)]);
  references.push({sample,measurements:[left,right]});
 }
 return {table,references,scope,missing,ambiguous,paired:scope-missing-ambiguous};
}
