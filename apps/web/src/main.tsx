import {LanguageProvider,useTranslation} from "./i18n";
import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import '@blueprintjs/core/lib/css/blueprint.css';
import '@blueprintjs/icons/lib/css/blueprint-icons.css';
import './style.css';
import './studio.css';
import { Card, Callout } from '@blueprintjs/core';
import { StudioShell, type Page, pages, currentPage } from './StudioShell';
import DataExplorer, {newSelection} from './DataExplorer';
import type {Selection} from './DataExplorer';
import {MAX_GROUPS} from './visualization/model';
import LocalImport from './LocalImport';
import type {TableSource} from './explorerData';
import type {DatabaseAccess} from './DatabaseBrowser';
import AvailableDataBrowser from './AvailableDataBrowser';
import PublishedCatalog from './PublishedCatalogPanel';
import type {PublicSource} from './publicData';
import type {Subset} from './subsets';
import WorkspacePage from './workspace/WorkspacePage';
import CapillaryLab from './CapillaryLab';
import DataManager from './DataManager';
import DatabaseBrowser from './DatabaseBrowser';
import catalogRaw from '../../../datasets/catalog.json?raw';

type Entry = {id:string; title:string; publisher:string; url:string; license:string|null; review:string; origin:string; measurements:string[]; notes:string; priority:number};
const catalog: Entry[] = JSON.parse(catalogRaw);

function Catalog() {
 const t=useTranslation();
  const [query, setQuery] = useState('');
  const [verified, setVerified] = useState(false);
  const items = catalog.filter(x => (!verified || x.review === 'record-license-confirmed') &&
    [x.title,x.publisher,...x.measurements,x.notes].join(' ').toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>a.priority-b.priority);
  return <section className="panel" id="data"><p className="eyebrow">{t("02 / OPEN DATA")}</p><h2>{t("Research data catalog")}</h2>
    <p>{t("Browse candidate research sources. Published data are available in Import.")}</p>
    <div className="catalog-notice"><strong>{t("Preparing an open dataset?")}</strong><p className="note">{t("Preserve original files and record the source, exact license and units before transformation. ")}<a href="https://github.com/Rcon55/GeoLab/blob/main/datasets/ingestion/README.md" target="_blank" rel="noreferrer">{t("Ingestion guide (repository)")}</a>{t(". No upload endpoint is enabled yet.")}</p></div><div className="filters"><label>{t("Search sources")}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("MICP, resistivity, sandstone…")}/></label>
    <label className="check"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/>{t(" Record license confirmed")}</label></div>
    <p><a href="/import">{t("Load public datasets in Import")}</a></p><h3>{t("Candidate research sources")}</h3><p className="note">{items.length}{t(" sources")}</p>
    {items.map(x=><article className="dataset" key={x.id}><h3><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></h3><p className="note">{x.publisher} · {x.origin} · {x.license ?? t("License unknown")}</p>
    <p className="note">{x.review.replaceAll('-',' ')}{t(" · files not reviewed")}</p><p>{x.notes}</p><div className="tags">{x.measurements.map(m=><span key={m}>{m.replaceAll('_',' ')}</span>)}</div></article>)}
    {!items.length && <p>{t("No matching sources.")}</p>}</section>;
}
function App() {
 const t=useTranslation();
  const [page,setPage]=useState(currentPage);
  const [datasets,setDatasets]=useState<TableSource[]>([]);
  const [publicDatasets,setPublicDatasets]=useState<PublicSource[]>([]);
  const [access,setAccess]=useState<DatabaseAccess|null>(null);
  const [selections,setSelections]=useState<Selection[]>([]);
  const [subsets,setSubsets]=useState<Subset[]>([]);
  const [workspaceId,setWorkspaceId]=useState('');
  const [projectActive,setProjectActive]=useState(false);
  const [sessionView,setSessionView]=useState(false);
  const [correctedSources,setCorrectedSources]=useState<string[]>([]);
  function removeDataset(id:string){
    if(correctedSources.includes(id)&&!window.confirm(t('Removing this source discards its correction history. Continue?')))return false;
    setDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    setPublicDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    setSelections(previous=>previous.filter(selection=>selection.sourceId!==id));
    setSubsets(previous=>previous.filter(subset=>subset.sourceId!==id));
    return true;
  }
  function updateDatabaseAccess(next:DatabaseAccess|null){
    setAccess(next);
    if(!next){
      setSelections(previous=>previous.filter(selection=>!selection.sourceId.startsWith('release:')));
      setSubsets(previous=>previous.filter(subset=>!subset.sourceId.startsWith('release:')));
    }
  }
  useEffect(()=>{
    const update=()=>setPage(currentPage());
    window.addEventListener('popstate',update);
    window.addEventListener('hashchange',update);
    if(location.pathname==='/'&&location.hash&&currentPage()!==null&&currentPage()!=='/')
      history.replaceState(null,'',currentPage()!+location.search);
    return ()=>{window.removeEventListener('popstate',update);window.removeEventListener('hashchange',update);};
  },[]);
  useEffect(()=>{document.title=t(pages.find(p=>p.path===page)?.title??'Page not found')+' · GeoLab';},[page,t]);
  function navigate(e:MouseEvent<HTMLAnchorElement>,path:Page){
    if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    if(page!==path){history.pushState(null,'',path);setPage(path);window.scrollTo(0,0);}
  }
  function openAnalysis(id:string,name:string){
    setSelections(previous=>(previous.length>=MAX_GROUPS||previous.some(selection=>selection.sourceId===id))?previous:[...previous,newSelection(id,name)]);
    history.pushState(null,'','/explorer');setPage('/explorer');window.scrollTo(0,0);
  }
  function confirmImport(dataset:TableSource,destination:'registry'|'workspace'){
    if(destination==='workspace'&&projectActive&&!sessionView&&currentPage()!=='/workspace'&&!window.confirm(t('Open the session workspace? You can return to the current project.')))return false;
    setDatasets(previous=>previous.some(existing=>existing.id===dataset.id)?previous.map(existing=>existing.id===dataset.id&&!correctedSources.includes(dataset.id)?{...existing,units:dataset.units}:existing):[...previous,dataset]);
    if(destination==='workspace'){
      setWorkspaceId(dataset.id);
      setSessionView(true);
      if(currentPage()!=='/workspace')history.pushState(null,'','/workspace');
      setPage('/workspace');window.scrollTo(0,0);
    }
    return true;
  }
  return <StudioShell page={page} navigate={navigate}>
    {page==='/'&&<section className="studio-overview">
      <div className="overview-intro"><h1>GeoLab Studio</h1><p>{t("Open geoscience and reproducible research. Choose a module to start working.")}</p></div>
      <Callout intent="primary" icon="info-sign" title={t("Research workspace")}>{t("Use a synthetic dataset or import authorized local measurements. Local analysis does not upload files.")}</Callout>
      <div className="module-grid">{pages.filter(p=>p.path!=='/').map(p=><Card key={p.path} className="overview-card"><h2>{t(p.title)}</h2><p>{t(p.description)}</p><a className="bp6-button bp6-intent-primary bp6-minimal" href={p.path} onClick={e=>navigate(e,p.path)}>{t("Open ")}{t(p.title)} →</a></Card>)}</div>
    </section>}
    {page===null&&<Callout intent="warning" title={t("Page not found")}>{t("Choose a module from the navigation.")}</Callout>}
    <div className="module-page" hidden={page!=='/capillary'}>
    <CapillaryLab datasets={publicDatasets} openImport={event=>navigate(event,'/import')}/>
    </div>
    <div className="module-page" hidden={page!=='/datasets'}><Catalog/></div>
    <div className="module-page" hidden={page!=='/import'}>
      <LocalImport datasets={datasets} publicDatasets={publicDatasets}
        confirmImport={confirmImport}
        lockedIds={correctedSources} updateUnits={(id,units)=>setDatasets(previous=>previous.map(dataset=>dataset.id===id?{...dataset,units}:dataset))}
        remove={removeDataset} openAnalysis={openAnalysis}/>
      <section className="panel"><h2>{t("Import public data")}</h2>
        <PublishedCatalog datasets={publicDatasets} add={dataset=>setPublicDatasets(previous=>
          previous.some(existing=>existing.id===dataset.id)?previous:[...previous,dataset])}/>
      </section>
    </div>
    <div className="module-page" hidden={page!=='/explorer'}><DataExplorer datasets={datasets} publicDatasets={publicDatasets} access={access} selections={selections} setSelections={setSelections}/></div>
    <div className="module-page" hidden={page!=='/workspace'}><WorkspacePage access={access} subsets={subsets} setSubsets={setSubsets} datasets={datasets} publicDatasets={publicDatasets} visible={page==='/workspace'} id={workspaceId} setId={setWorkspaceId} projectActive={projectActive} activation={active=>{setProjectActive(active);setSessionView(false);}} sessionView={sessionView} setSessionView={setSessionView} onCorrectedSources={setCorrectedSources}/></div>
    <div className="module-page" hidden={page!=='/manager'}><DataManager/></div>
    <div className="module-page" hidden={page!=='/database'}><AvailableDataBrowser datasets={datasets} publicDatasets={publicDatasets}/><DatabaseBrowser access={access} setAccess={updateDatabaseAccess}/></div>
  </StudioShell>;
}
createRoot(document.getElementById('root')!).render(<LanguageProvider><App/></LanguageProvider>);
