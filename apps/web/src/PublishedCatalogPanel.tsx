import {useTranslation} from "./i18n";
import CapillaryQuality from './CapillaryQualityPanel';
import { useState } from 'react';
import { loadPublicDataset, publicSourceId } from './publicData';
import type { PublicSource } from './publicData';
import { readPublishedCatalog, readPublishedDescriptions } from './publishedCatalog';
import DatasetDescriptionView from './DatasetDescriptionView';
import { descriptionKey, profileIsStale } from './datasetProfile';
import type { DatasetDescription } from './datasetProfile';
import { unitSystems } from './explorerData';
import type { UnitSystem } from './explorerData';
import type { PublishedDataset } from './publishedCatalog';
export default function PublishedCatalog({datasets,add}:{datasets:PublicSource[];add:(source:PublicSource)=>void}){
 const t=useTranslation();
  const base=import.meta.env.VITE_SUPABASE_URL??'',key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??'';
  const [rows,setRows]=useState<PublishedDataset[]|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [importing,setImporting]=useState('');
  const [descriptions,setDescriptions]=useState<Map<string,DatasetDescription>|null>(null);
  const [system,setSystem]=useState<UnitSystem>('metric');
  async function addRelease(release:PublishedDataset){
    setImporting(publicSourceId(release));setError('');
    try{add(await loadPublicDataset(release));}
    catch(e){setError(e instanceof Error?e.message:'Unable to load public dataset.');}
    finally{setImporting('');}
  }
  async function load(){
    setBusy(true);setError('');setRows(null);
    setDescriptions(null);
    const described=readPublishedDescriptions(base,key,AbortSignal.timeout(15000)).catch(()=>new Map<string,DatasetDescription>());
    try{setRows(await readPublishedCatalog(base,key,AbortSignal.timeout(15000)));setDescriptions(await described);}
    catch(e){setError(e instanceof Error?e.message:'Catalog unavailable.');}
    finally{setBusy(false);}
  }
  return <div className="explorer-block"><h3>{t("Published GeoLab datasets")}</h3>
    <p className="note">{t("Load a public dataset into this browser session to use it in Database Browser and Data Explorer.")}</p>
    {!base||!key?<p className="note" role="status">{t("Database connection not configured for this deployment.")}</p>:<>
      <button type="button" disabled={busy||!!importing} onClick={()=>void load()}>{busy?t("Loading…"):t("Load published catalog")}</button>
      {error&&<p role="alert"> {t(error)}</p>}
      {rows!==null&&<><p role="status">{rows.length===0?t("Connected — no published datasets yet."):rows.length+t(" published releases (first 100 maximum).")}</p>
      {descriptions&&[...descriptions.values()].some(({profile})=>profile)&&<div className="explorer-controls"><label>{t("Unit system")}<select value={system} onChange={e=>setSystem(e.target.value as UnitSystem)}>
        {Object.entries(unitSystems).map(([value,preset])=><option key={value} value={value}>{t(preset.label)}</option>)}
      </select></label></div>}
      {rows.map(release=>{
        const id=publicSourceId(release);
        const source=datasets.find(dataset=>dataset.id===id);
        const description=descriptions?.get(descriptionKey(release.dataset_id,release.version));
        return <article className="dataset" key={id}>
          <h3>{release.title}</h3>
          <p className="note">{release.publisher} · {release.version} · {release.license_id}</p>
          {descriptions?<DatasetDescriptionView description={description} system={system}/>:<p className="note">{t('Loading the description…')}</p>}
          <p className="note">{release.attribution}</p>
          <button type="button" disabled={!!importing||!!source} onClick={()=>void addRelease(release)}>
            {source?t('Added to available data'):importing===id?t('Loading public dataset…'):t('Add public dataset')}
          </button>
          {source&&description?.profile&&profileIsStale(description.profile,source.data)&&
            <p role="status">{t('The description is out of date: the loaded dataset has a different number of records.')}</p>}
          {source&&<details><summary>{t('Capillary quality check')}</summary><CapillaryQuality data={source.data}/></details>}
        </article>;
      })}</>}
    </>}
  </div>;
}
