import {readDescriptions} from './datasetProfile.ts';
import type {DatasetDescription} from './datasetProfile.ts';
export type PublishedDataset = {
  dataset_id:string; version:string; title:string; publisher:string; source_url:string;
  license_id:string; license_url:string; attribution:string; published_at:string;
};
export function catalogEndpoint(base:string,key:string) {
  if (!key.startsWith('sb_publishable_')) throw new Error('Configure a Supabase publishable key, never a secret or service-role key.');
  const url=new URL(base);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/'||
    !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)||url.port) throw new Error('Configure the HTTPS Supabase project URL.');
  const endpoint=new URL('/rest/v1/geolab_published_catalog',url);
  endpoint.searchParams.set('select','dataset_id,version,title,publisher,source_url,license_id,license_url,attribution,published_at');
  endpoint.searchParams.set('order','published_at.desc,dataset_id.asc,version.asc');
  endpoint.searchParams.set('limit','100');
  return endpoint.href;
}
export async function readPublishedCatalog(base:string,key:string,signal?:AbortSignal):Promise<PublishedDataset[]> {
  const endpoint=catalogEndpoint(base,key);
  let response:Response;
  try{response=await fetch(endpoint,{headers:{apikey:key,Accept:'application/json'},signal,credentials:'omit',redirect:'error'});}
  catch(error){throw new Error('Could not reach the open data service. Local data and projects remain available.',{cause:error});}
  if(!response.ok)throw new Error('Catalog request failed (HTTP '+response.status+'). Check the Data API and migration 003.');
  const data:unknown=await response.json();
  const columns=['dataset_id','version','title','publisher','source_url','license_id','license_url','attribution','published_at'];
  if(!Array.isArray(data)||data.length>100||data.some(r=>!r||columns.some(k=>typeof r[k]!=='string')))throw new Error('Unexpected catalog response.');
  return data as PublishedDataset[];
}
/** Descriptions are optional: the catalog and dataset loading work without them. */
export async function readPublishedDescriptions(base:string,key:string,signal?:AbortSignal):Promise<Map<string,DatasetDescription>> {
  const endpoint=new URL(catalogEndpoint(base,key));
  endpoint.pathname='/rest/v1/geolab_public_dataset_profiles';
  endpoint.search=new URLSearchParams({select:'dataset_id,version,profile,card',limit:'100'}).toString();
  const response=await fetch(endpoint,{headers:{apikey:key,Accept:'application/json'},signal,credentials:'omit',redirect:'error'});
  if(!response.ok)throw new Error('Description request failed.');
  return readDescriptions(await response.json());
}
