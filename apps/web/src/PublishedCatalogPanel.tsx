import { useState } from 'react';
import { readPublishedCatalog } from './publishedCatalog';
import type { PublishedDataset } from './publishedCatalog';
export default function PublishedCatalog(){
  const base=import.meta.env.VITE_SUPABASE_URL??'',key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'';
  const [rows,setRows]=useState<PublishedDataset[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function load(){
    setBusy(true);setError('');setRows(null);
    try{setRows(await readPublishedCatalog(base,key,AbortSignal.timeout(15000)));}
    catch(e){setError(e instanceof Error?e.message:'Catalog unavailable.');}
    finally{setBusy(false);}
  }
  return <div className="explorer-block"><h3>Published GeoLab datasets</h3>
    <p className="note">Read-only catalog of explicitly published metadata. Local files and private staging records are not transmitted.</p>
    {!base||!key?<p className="note" role="status">Database connection not configured for this deployment.</p>:<>
      <button type="button" disabled={busy} onClick={()=>void load()}>{busy?'Loading…':'Load published catalog'}</button>
      {error&&<p role="alert">{error}</p>}
      {rows!==null&&<><p role="status">{rows.length===0?'Connected — no published datasets yet.':rows.length+' published releases (first 100 maximum).'}</p>
      {rows.map(r=><article className="dataset" key={JSON.stringify([r.dataset_id,r.version])}><h3>{r.title}</h3><p className="note">{r.publisher} · {r.version} · {r.license_id}</p><p>{r.attribution}</p></article>)}</>}
    </>}
  </div>;
}
