import {catalogEndpoint} from './publishedCatalog';

/** Reads the public catalog. Studio has no sign-in, so requests carry only the publishable key. */
export async function request(path:string){
  const base=import.meta.env.VITE_SUPABASE_URL??'',key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'';
  catalogEndpoint(base,key);
  const response=await fetch(new URL(base).origin+path,{headers:{apikey:key},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw new Error('Request failed (HTTP '+response.status+'). Check the connection.');
  return response;
}
