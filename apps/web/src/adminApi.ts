import { catalogEndpoint } from './publishedCatalog';
export type Session={token:string;id:string;expires:number};
export type Draft={intake_id:string;title:string;publisher:string;source_url:string;license_id:string;created_at:string};
export type Reservation={file_id:string;original_name:string;sha256:string;size_bytes:number;object_key:string};
export const MAX_UPLOAD=6*1024*1024;
export function config(){
 const base=import.meta.env.VITE_SUPABASE_URL??'',key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'';
 catalogEndpoint(base,key);
 return {base:new URL(base).origin,key};
}
export async function request(path:string,session?:Session,init:RequestInit={}){
 const {base,key}=config();
 if(session&&Date.now()>=session.expires)throw new Error('Session expired. Sign in again.');
 const headers=new Headers(init.headers);
 headers.set('apikey',key);
 if(session)headers.set('Authorization','Bearer '+session.token);
 const r=await fetch(base+path,{...init,headers,credentials:'omit',redirect:'error',signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw new Error('Request failed (HTTP '+r.status+'). Check access, session and connection.');
 return r;
}
const json=(body:unknown):RequestInit=>({method:'POST',headers:{'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(body)});
export async function signIn(email:string,password:string):Promise<Session>{
 const r=await request('/auth/v1/token?grant_type=password',undefined,json({email,password}));
 const v=await r.json();
 if(typeof v.access_token!=='string'||typeof v.user?.id!=='string'||!Number.isFinite(v.expires_in)||v.expires_in<=0)throw new Error('Invalid sign-in response.');
 const s={token:v.access_token,id:v.user.id,expires:Date.now()+v.expires_in*1000};
 const a=await request('/rest/v1/geolab_admins?select=user_id&limit=1',s);
 if(!(await a.json()).some((x:{user_id:string})=>x.user_id===s.id))throw new Error('Account is not approved as a GeoLab administrator.');
 return s;
}
export async function signOut(s:Session){await request('/auth/v1/logout?scope=local',s,{method:'POST'});}
export async function drafts(s:Session):Promise<Draft[]>{
 return (await request('/rest/v1/geolab_intake?select=intake_id,title,publisher,source_url,license_id,created_at&order=created_at.desc&limit=100',s)).json();
}
export async function createDraft(s:Session,body:Record<string,string|boolean>):Promise<Draft>{
 const r=await request('/rest/v1/geolab_intake',s,json(body));return (await r.json())[0];
}
export async function reservations(s:Session,id:string):Promise<Reservation[]>{
 const q=new URLSearchParams({select:'file_id,original_name,sha256,size_bytes,object_key',intake_id:'eq.'+id,order:'created_at.desc',limit:'100'});
 return (await request('/rest/v1/geolab_intake_files?'+q,s)).json();
}
export async function reserveFile(s:Session,id:string,file:File):Promise<Reservation>{
 if(file.size<1||file.size>MAX_UPLOAD)throw new Error('Choose a nonempty file up to 6 MiB.');
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
 const r=await request('/rest/v1/geolab_intake_files',s,json({file_id:crypto.randomUUID(),intake_id:id,original_name:file.name,size_bytes:file.size,sha256}));
 return (await r.json())[0];
}
export async function uploadFile(s:Session,reservation:Reservation,file:File){
 const path=reservation.object_key.split('/').map(encodeURIComponent).join('/');
 await request('/storage/v1/object/raw-datasets/'+path,s,{method:'POST',headers:{'Content-Type':'application/octet-stream','x-upsert':'false'},body:file});
}
