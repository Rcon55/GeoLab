import {useEffect,useRef,useState} from 'react';
import {useTranslation} from './i18n';
import catalogRaw from '../../../datasets/catalog.json?raw';

type Entry = {id:string; title:string; publisher:string; url:string; license:string|null; review:string; origin:string; measurements:string[]; notes:string; priority:number};
const catalog: Entry[] = JSON.parse(catalogRaw);

/** Candidate research sources, below the datasets that are ready to load. */
export default function SourceCatalog({visible}:{visible:boolean}) {
  const t=useTranslation();
  const section=useRef<HTMLDetailsElement>(null);
  const [query,setQuery]=useState('');
  const [verified,setVerified]=useState(false);
  useEffect(()=>{
    const show=()=>{
      if(!visible||location.hash!=='#sources'||!section.current)return;
      section.current.open=true;
      section.current.scrollIntoView();
    };
    show();
    window.addEventListener('hashchange',show);
    return ()=>window.removeEventListener('hashchange',show);
  },[visible]);
  const items=catalog.filter(entry=>(!verified||entry.review==='record-license-confirmed')&&
    [entry.title,entry.publisher,...entry.measurements,entry.notes].join(' ').toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>a.priority-b.priority);
  return <details className="panel" id="sources" ref={section}>
    <summary><h2>{t('Research data catalog')}</h2></summary>
    <p>{t('Candidate research sources that are not part of GeoLab yet. Load published datasets above.')}</p>
    <div className="catalog-notice"><strong>{t("Preparing an open dataset?")}</strong><p className="note">{t("Preserve original files and record the source, exact license and units before transformation. ")}<a href="https://github.com/Rcon55/GeoLab/blob/main/datasets/ingestion/README.md" target="_blank" rel="noreferrer">{t("Ingestion guide (repository)")}</a>{t(". No upload endpoint is enabled yet.")}</p></div>
    <div className="filters"><label>{t("Search sources")}<input value={query} onChange={event=>setQuery(event.target.value)} placeholder={t("MICP, resistivity, sandstone…")}/></label>
      <label className="check"><input type="checkbox" checked={verified} onChange={event=>setVerified(event.target.checked)}/>{t(" Record license confirmed")}</label></div>
    <p className="note" role="status">{items.length}{t(" sources")}</p>
    {items.map(entry=><article className="dataset" key={entry.id}><h3><a href={entry.url} target="_blank" rel="noreferrer">{entry.title}</a></h3>
      <p className="note">{entry.publisher} · {entry.origin} · {entry.license??t("License unknown")}</p>
      <p className="note">{entry.review.replaceAll('-',' ')}{t(" · files not reviewed")}</p><p>{entry.notes}</p>
      <div className="tags">{entry.measurements.map(name=><span key={name}>{name.replaceAll('_',' ')}</span>)}</div></article>)}
    {!items.length&&<p>{t("No matching sources.")}</p>}
  </details>;
}
