import { request } from './adminApi';
import type { Session } from './adminApi';
export const PAGE_SIZE=100;
export type BrowserTab='samples'|'experiments'|'results'|'conditions'|'fluids'|'sources';
export type Row=Record<string,string|number|boolean|null>;
export type Release=Row&{dataset_id:string;version:string;title:string;status:string;rights_review:string;sample_count:number;result_count:number};
export const orders:Record<BrowserTab,string>={
 samples:'sample_id.asc',experiments:'sample_id.asc,experiment_id.asc',
 results:'sample_id.asc,experiment_id.asc,step_index.asc,series_id.asc,replicate_index.asc',
 conditions:'experiment_id.asc,condition_set_id.asc,condition_id.asc',
 fluids:'experiment_id.asc,condition_set_id.asc,fluid_id.asc',sources:'file_id.asc'
};
export function equal(value:string){return 'eq."'+value.replaceAll('\\','\\\\').replaceAll('"','\\"')+'"';}
export function browserQuery(tab:BrowserTab,release:Release,page:number,sample:string,experiment:string,property:string){
 if(!Number.isSafeInteger(page)||page<0)throw new Error('Invalid page');
 const q=new URLSearchParams({select:'*',dataset_id:equal(release.dataset_id),version:equal(release.version),order:orders[tab],limit:String(PAGE_SIZE+1),offset:String(page*PAGE_SIZE)});
 if(sample&&tab!=='sources')q.set('sample_id',equal(sample));
 if(experiment&&['experiments','results','conditions','fluids'].includes(tab))q.set('experiment_id',equal(experiment));
 if(property&&tab==='results')q.set('property_code',equal(property));
 return '/rest/v1/geolab_browser_'+tab+'?'+q;
}
async function getRows<T extends Row>(path:string,s:Session):Promise<T[]>{
 const data:unknown=await (await request(path,s,{cache:'no-store'})).json();
 if(!Array.isArray(data)||data.length>PAGE_SIZE+1||data.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw new Error('Unexpected database response.');
 return data as T[];
}
export const listReleases=(s:Session)=>getRows<Release>('/rest/v1/geolab_browser_releases?select=*&order=dataset_id.asc,version.asc&limit=101',s);
export const readPage=(s:Session,tab:BrowserTab,r:Release,p:number,sample:string,experiment:string,property:string)=>getRows<Row>(browserQuery(tab,r,p,sample,experiment,property),s);
