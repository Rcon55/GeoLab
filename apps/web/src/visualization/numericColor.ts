import type {Group} from '../scientificQuery.ts';
import type {Curve} from '../curveModel';
export const COLOR_STOPS=['#440154','#3b528b','#21918c','#5ec962','#fde725'];
export const MISSING_COLOR='#9ca3af';
export type ColorStatus='valid'|'missing'|'ambiguous'|'invalid';
export type ColorValue={value:number|null;status:ColorStatus;color:string};
export function numericColors(values:ReadonlyMap<string,number|null>,log:boolean){
 let lo=Infinity,hi=-Infinity;
 for(const v of values.values()){
  if(v!==null&&Number.isFinite(v)&&(!log||v>0)){lo=Math.min(lo,v);hi=Math.max(hi,v);}
 }
 const min=Number.isFinite(lo)?lo:null,max=Number.isFinite(hi)?hi:null;
 const transform=(v:number)=>log?Math.log10(v):v;
 function color(v:number|null){
  if(v===null||!Number.isFinite(v)||(log&&v<=0)||min===null||max===null)return MISSING_COLOR;
  const a=transform(min),b=transform(max),n=transform(v);
  const t=a===b?.5:Math.max(0,Math.min(1,(n-a)/(b-a)));
  const position=t*(COLOR_STOPS.length-1),i=Math.min(COLOR_STOPS.length-2,Math.floor(position)),f=position-i;
  return '#'+[1,3,5].map(k=>Math.round(parseInt(COLOR_STOPS[i].slice(k,k+2),16)*(1-f)+parseInt(COLOR_STOPS[i+1].slice(k,k+2),16)*f).toString(16).padStart(2,'0')).join('');
 }
 return {min,max,color};
}
export function colorCurves(curves:Curve[],group:Group,log:boolean,acceptedOnly:boolean,factor=1){
 const bySample=new Map<string,typeof group.rows>();
 for(const r of group.rows){if(typeof r.sample_id!=='string')continue;const rows=bySample.get(r.sample_id)??[];rows.push(r);bySample.set(r.sample_id,rows);}
 const candidates=new Map<string,{value:number|null;status:ColorStatus}>();
 for(const c of curves){
  const rows=(bySample.get(c.sampleId)??[]).filter(r=>typeof c.datasetId==='string'&&typeof c.version==='string'&&r.dataset_id===c.datasetId&&r.version===c.version&&(!acceptedOnly||r.quality_flag==='accepted'));
  const v=rows.length===1&&typeof rows[0].value==='number'?rows[0].value*factor:null;
  const status:ColorStatus=rows.length>1?'ambiguous':!rows.length?'missing':v===null||!Number.isFinite(v)||(log&&v<=0)?'invalid':'valid';
  candidates.set(c.id,{value:status==='valid'?v:null,status});
 }
 const scale=numericColors(new Map([...candidates].map(([k,v])=>[k,v.value])),log);
 const entries=new Map<string,ColorValue>([...candidates].map(([k,v])=>[k,{...v,color:scale.color(v.value)}]));
 return {entries,min:scale.min,max:scale.max};
}
