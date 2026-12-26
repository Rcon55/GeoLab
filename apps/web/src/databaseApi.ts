import { request } from './adminApi';
import type { Session } from './adminApi';
import { PAGE_SIZE,browserQuery } from './databaseQuery';
import type { Release,Row,BrowserTab } from './databaseQuery';
import {validateReleaseIdentity} from './scientificIdentity';
export {PAGE_SIZE,browserQuery} from './databaseQuery';
export type {Release,Row,BrowserTab} from './databaseQuery';
async function getRows<T extends Row>(path:string,s:Session):Promise<T[]>{
 const data:unknown=await (await request(path,s,{cache:'no-store'})).json();
 if(!Array.isArray(data)||data.length>PAGE_SIZE+1||data.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw new Error('Unexpected database response.');
 return data as T[];
}
export async function listReleases(session:Session):Promise<Release[]>{
 const releases:Release[]=[];
 const identities=new Set<string>();
 for(let offset=0;;offset+=PAGE_SIZE){
  const query=new URLSearchParams({select:'*',order:'dataset_id.asc,version.asc',limit:String(PAGE_SIZE+1),offset:String(offset)});
  const rows=await getRows<Release>('/rest/v1/geolab_browser_releases?'+query,session);
  for(const release of rows.slice(0,PAGE_SIZE)){
   const key=JSON.stringify([release.dataset_id,release.version]);
   if(identities.has(key))throw new Error('Release catalog changed while loading. Sign in again to refresh it.');
   identities.add(key);
   releases.push(release);
  }
  if(rows.length<=PAGE_SIZE)return releases;
 }
}
export const readPage=(s:Session,tab:BrowserTab,r:Release,p:number,sample:string,experiment:string,property:string)=>getRows<Row>(browserQuery(tab,r,p,sample,experiment,property),s);

const QUERY_LIMIT=5000;
// Use the same authenticated, RLS-protected read-only views as Database Browser.
// No partial selection: fail if a view exceeds the bound or known release count differs.
export async function readQueryInput(s:Session,r:Release){
 if(Number(r.sample_count)>QUERY_LIMIT||Number(r.result_count)>QUERY_LIMIT)throw new Error('This prototype supports up to 5,000 samples/results per release. Server-side query execution is required for larger releases.');
 async function all(tab:BrowserTab){
  const records:Row[]=[];
  const unique=new Set<string>();
  const keys:Record<BrowserTab,string[]>={samples:['sample_id'],experiments:['experiment_id'],results:['experiment_id','series_id','step_id','replicate_index'],conditions:['experiment_id','condition_set_id','condition_id'],fluids:['experiment_id','condition_set_id','fluid_id'],sources:['file_id']};
  for(let p=0;p<=QUERY_LIMIT/PAGE_SIZE;p++){
   const batch=await readPage(s,tab,r,p,'','','');
   for(const row of batch.slice(0,PAGE_SIZE)){
    if(row.dataset_id!==r.dataset_id||row.version!==r.version||keys[tab].some(k=>row[k]==null))throw new Error('Unexpected identity in '+tab);
    const k=JSON.stringify(keys[tab].map(k=>row[k]));if(unique.has(k))throw new Error('Repeated record while loading '+tab+'. Reload the release.');
    unique.add(k);records.push(row);
   }
   if(records.length>QUERY_LIMIT)throw new Error('Query limit exceeded for '+tab);
   if(batch.length<=PAGE_SIZE)return records;
  }
  throw new Error('Query limit exceeded for '+tab);
 }
 const [samples,experiments,results,conditions,fluids]=await Promise.all([all('samples'),all('experiments'),all('results'),all('conditions'),all('fluids')]);
 if(samples.length!==Number(r.sample_count)||results.length!==Number(r.result_count))throw new Error('Release counts changed or data were incomplete. Reload Database Browser.');
 const data={samples,experiments,results,conditions,fluids};
 validateReleaseIdentity(data);
 return data;
}
