import { request } from './adminApi';
import type { Session } from './adminApi';
import { PAGE_SIZE,browserQuery } from './databaseQuery';
import type { Release,Row,BrowserTab } from './databaseQuery';
export {PAGE_SIZE,browserQuery} from './databaseQuery';
export type {Release,Row,BrowserTab} from './databaseQuery';
async function getRows<T extends Row>(path:string,s:Session):Promise<T[]>{
 const data:unknown=await (await request(path,s,{cache:'no-store'})).json();
 if(!Array.isArray(data)||data.length>PAGE_SIZE+1||data.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw new Error('Unexpected database response.');
 return data as T[];
}
export const listReleases=(s:Session)=>getRows<Release>('/rest/v1/geolab_browser_releases?select=*&order=dataset_id.asc,version.asc&limit=101',s);
export const readPage=(s:Session,tab:BrowserTab,r:Release,p:number,sample:string,experiment:string,property:string)=>getRows<Row>(browserQuery(tab,r,p,sample,experiment,property),s);
