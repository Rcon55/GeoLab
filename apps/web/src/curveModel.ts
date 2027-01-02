import type {Row} from './databaseQuery';
import type {QueryInput} from './scientificQuery';
import {scopedIdentity,releaseScope} from './scientificIdentity.ts';
import {unitFactor} from '../../../src/geolab/units/dictionary.ts';
const fields=['property_code','unit_code','method_code','phase','saturation_basis','porosity_basis','direction','constituent','pressure_phase_a','pressure_phase_b','pressure_convention','origin'] as const;
const str=(v:unknown)=>v==null?'':String(v);
const key=(...a:unknown[])=>JSON.stringify(a);
const idx=(rows:Row[],f:(r:Row)=>string)=>{const m=new Map<string,Row[]>();for(const r of rows){const k=f(r),a=m.get(k);if(a)a.push(r);else m.set(k,[r]);}return m;};
export type CurveAxis={key:string;property:string;unit:string;label:string;method:string;phase?:string};
export type CurvePoint={step:string;index:number;x:Row|null;y:Row|null;reason:string|null;condition:string|null};
export type Curve={datasetId?:string;version?:string;id:string;name:string;sampleId:string;well:string;experiment:string;analysis:string;protocol:string;branch:string;cycle:string;replicate:string;xSeries:string;ySeries:string;points:CurvePoint[]};
export const axisKey=(r:Row)=>key(...fields.map(f=>r[f]??null));
export function curveAxes(data:QueryInput):CurveAxis[]{
 const experiments=idx(data.results,r=>scopedIdentity(r,'experiment_id'));
 const m=new Map<string,CurveAxis>();
 for(const rows of experiments.values()){
  if(new Set(rows.map(r=>r.step_id)).size<2)continue;
  for(const r of rows){
   if(!r.property_code||!r.unit_code||!r.method_code)continue;
   const k=axisKey(r);if(m.has(k))continue;
   const property=str(r.property_code),unit=str(r.unit_code),method=str(r.method_code);
   const title=property==='saturation'&&method==='micp'?'MICP reported saturation':property.replaceAll('_',' ');
   const phase=property==='capillary_pressure'?[r.pressure_phase_a,r.pressure_phase_b,r.pressure_convention].filter(Boolean).join(' / '):str(r.phase);
   m.set(k,{key:k,property,unit,method,phase:str(r.phase),label:[title,method,phase,r.saturation_basis,r.porosity_basis,r.direction,r.constituent,r.origin].filter(Boolean).join(' · ')});
  }
 }
 return [...m.values()].sort((a,b)=>a.label.localeCompare(b.label)||a.key.localeCompare(b.key));
}
export function buildCurves(data:QueryInput,xKey:string,yKey:string,acceptedOnly=false){
 if(!xKey||!yKey||xKey===yKey)return {curves:[] as Curve[],ambiguous:0,unpaired:0,quality:0,conditionMismatch:0,invalid:0};
 const samples=idx(data.samples,r=>scopedIdentity(r,'sample_id')),experiments=idx(data.experiments,r=>scopedIdentity(r,'experiment_id'));
 // Legacy synthetic fixtures may provide unscoped metadata separately from observations.
 const unscopedSamples=data.samples.every(row=>!releaseScope(row))?idx(data.samples,r=>str(r.sample_id)):undefined;
 const unscopedExperiments=data.experiments.every(row=>!releaseScope(row))?idx(data.experiments,r=>str(r.experiment_id)):undefined;
 const segments=idx(data.results.filter(r=>axisKey(r)===xKey||axisKey(r)===yKey),r=>key(r.dataset_id,r.version,r.experiment_id,r.branch??null,r.cycle_index??null,r.replicate_index));
 const curves:Curve[]=[];let ambiguous=0,unpaired=0,quality=0,conditionMismatch=0,invalid=0;
 const eligible=(r:Row)=>r.quality_flag==='accepted'||(!acceptedOnly&&r.quality_flag==='unreviewed');
 for(const [seg,rows] of segments){
  const a=rows[0],e=experiments.get(scopedIdentity(a,'experiment_id'))??unscopedExperiments?.get(str(a.experiment_id)),s=samples.get(scopedIdentity(a,'sample_id'))??unscopedSamples?.get(str(a.sample_id));
  if(e?.length!==1||s?.length!==1||e[0].sample_id!==a.sample_id||rows.some(r=>r.sample_id!==a.sample_id||r.dataset_id!==a.dataset_id||r.version!==a.version||!r.step_id||!r.series_id||!Number.isSafeInteger(r.step_index)||Number(r.step_index)<0||!Number.isSafeInteger(r.replicate_index)||Number(r.replicate_index)<0)){invalid++;continue;}
  const xs=rows.filter(r=>axisKey(r)===xKey),ys=rows.filter(r=>axisKey(r)===yKey);
  if(!xs.length||!ys.length){unpaired+=new Set(rows.map(r=>r.step_id)).size;continue;}
  const xSeries=[...new Set(xs.map(r=>str(r.series_id)))],ySeries=[...new Set(ys.map(r=>str(r.series_id)))];
  // No arbitrary Cartesian product if more than one series has identical semantics.
  if(xSeries.length!==1||ySeries.length!==1||xSeries[0]===ySeries[0]){ambiguous++;continue;}
  const steps=idx(rows,r=>str(r.step_id));const points:CurvePoint[]=[];
  for(const [step,rs] of steps){
   const xx=rs.filter(r=>axisKey(r)===xKey),yy=rs.filter(r=>axisKey(r)===yKey);
   const p:CurvePoint={step,index:Number(rs[0].step_index),x:xx.length===1?xx[0]:null,y:yy.length===1?yy[0]:null,reason:null,condition:null};
   if(xx.length>1||yy.length>1||rs.some(r=>r.step_index!==rs[0].step_index)){p.reason='ambiguous step';invalid++;}
   else if(!p.x||!p.y){p.reason='missing axis value';unpaired++;}
   else if(p.x.value_status==='missing'||p.y.value_status==='missing'){p.reason='missing axis value';unpaired++;}
   else if(!eligible(p.x)||!eligible(p.y)){p.reason='quality excluded';quality++;}
   else if(typeof p.x.value!=='number'||typeof p.y.value!=='number'||!Number.isFinite(p.x.value)||!Number.isFinite(p.y.value)){p.reason='invalid value';invalid++;}
   else if((p.x.effective_condition_set_id??null)!==(p.y.effective_condition_set_id??null)){p.reason='condition mismatch';conditionMismatch++;}
   else p.condition=p.x.effective_condition_set_id==null?null:str(p.x.effective_condition_set_id);
   points.push(p);
  }
  points.sort((a,b)=>a.index-b.index||a.step.localeCompare(b.step));
  if(new Set(points.map(p=>p.index)).size!==points.length){invalid++;continue;}
  // A single paired step is not a curve. Retain gaps in all eligible multi-step series.
  if(points.filter(p=>!p.reason).length<2)continue;
  const sampleId=str(a.sample_id),experiment=str(a.experiment_id),branch=str(a.branch)||'unknown',cycle=str(a.cycle_index),replicate=str(a.replicate_index);
  curves.push({datasetId:str(a.dataset_id),version:str(a.version),id:key(seg,...[xSeries[0],ySeries[0]].sort()),name:[str(s[0].original_sample_label)||sampleId,str(e[0].original_experiment_label)||experiment,branch,cycle?'cycle '+cycle:'','repeat '+replicate].filter(Boolean).join(' · '),sampleId,well:str(s[0].well_id),experiment,analysis:str(e[0].analysis_type),protocol:str(e[0].protocol_reference),branch,cycle,replicate,xSeries:xSeries[0],ySeries:ySeries[0],points});
 }
 return {curves:curves.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)),ambiguous,unpaired,quality,conditionMismatch,invalid};
}
export type DisplayUnit={label:string;factor:number};
export function displayUnits(unit:string):DisplayUnit[]{
 const options:Record<string,DisplayUnit[]>={'1':[{label:'%',factor:100}],Pa:[{label:'kPa',factor:1e-3},{label:'MPa',factor:1e-6},{label:'psi',factor:1/unitFactor('pressure_pa','psi')!}],m2:[{label:'mD',factor:1/unitFactor('absolute_permeability_m2','mD')!}], 'kg/m3':[{label:'g/cm³',factor:.001}],s:[{label:'ms',factor:1000}]};
 return [{label:unit,factor:1},...(options[unit]??[])];
}
export type PlotCurve={id:string;name:string;colorKey:string;color?:string; colorLabel?:string;highlighted?:boolean;points:([number,number]|[null,null])[]};
export function plotCurves(curves:Curve[],x:DisplayUnit,y:DisplayUnit,logX:boolean,logY:boolean,colorBy:'curve'|'well'|'branch'|'sample'){
 let excluded=0,plotted=0;
 const series:PlotCurve[]=curves.map(c=>{
  const points:PlotCurve['points']=[];let previous:number|null=null;
  for(const p of c.points){
   if(previous!==null&&p.index!==previous+1)points.push([null,null]);previous=p.index;
   if(p.reason||!p.x||!p.y){points.push([null,null]);continue;}
   const xx=Number(p.x.value)*x.factor,yy=Number(p.y.value)*y.factor;
   if(!Number.isFinite(xx)||!Number.isFinite(yy)||(logX&&xx<=0)||(logY&&yy<=0)){excluded++;points.push([null,null]);continue;}
   plotted++;points.push([xx,yy]);
  }
  return {id:c.id,name:c.name,colorKey:colorBy==='curve'?c.id:colorBy==='well'?c.well||'(unknown well)':colorBy==='sample'?c.sampleId:c.branch,points};
 });
 return {series,excluded,plotted};
}
