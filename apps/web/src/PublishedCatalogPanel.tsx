import {useTranslation} from "./i18n";
import CapillaryQuality from './CapillaryQualityPanel';
import { useState } from 'react';
import { loadPublicDataset, publicSourceId } from './publicData';
import type { PublicSource } from './publicData';
import { readPublishedCatalog } from './publishedCatalog';
import type { PublishedDataset } from './publishedCatalog';
export default function PublishedCatalog({datasets,add}:{datasets:PublicSource[];add:(source:PublicSource)=>void}){
 const t=useTranslation();
  const base=import.meta.env.VITE_SUPABASE_URL??'',key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'';
  const [rows,setRows]=useState<PublishedDataset[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [importing,setImporting]=useState('');
  async function addRelease(release:PublishedDataset){
    setImporting(publicSourceId(release));setError('');
    try{add(await loadPublicDataset(release));}
    catch(e){setError(e instanceof Error?e.message:'Unable to load public dataset.');}
    finally{setImporting('');}
  }
  async function load(){
    setBusy(true);setError('');setRows(null);
    try{setRows(await readPublishedCatalog(base,key,AbortSignal.timeout(15000)));}
    catch(e){setError(e instanceof Error?e.message:'Catalog unavailable.');}
    finally{setBusy(false);}
  }
  return <div className="explorer-block"><h3>{t("Published GeoLab datasets")}</h3>
    <p className="note">{t("Load a public dataset into this browser session to use it in Database Browser and Data Explorer.")}</p>
    {!base||!key?<p className="note" role="status">{t("Database connection not configured for this deployment.")}</p>:<>
      <button type="button" disabled={busy||!!importing} onClick={()=>void load()}>{busy?t("Loading…"):t("Load published catalog")}</button>
      {error&&<p role="alert"> {t(error)}</p>}
      {rows!==null&&<><p role="status">{rows.length===0?t("Connected — no published datasets yet."):rows.length+t(" published releases (first 100 maximum).")}</p>
      {rows.map(release=>{
        const id=publicSourceId(release);
        const source=datasets.find(dataset=>dataset.id===id);
        return <article className="dataset" key={id}>
          <h3>{release.title}</h3>
          <p className="note">{release.publisher} · {release.version} · {release.license_id}</p>
          <p>{release.attribution}</p>
          <button type="button" disabled={!!importing||!!source} onClick={()=>void addRelease(release)}>
            {source?t('Added to available data'):importing===id?t('Loading public dataset…'):t('Add public dataset')}
          </button>
          {source&&<details><summary>{t('Capillary quality check')}</summary><CapillaryQuality data={source.data}/></details>}
        </article>;
      })}</>}
    </>}
  </div>;
}
