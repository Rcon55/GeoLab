import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import model from '../../../src/geolab/petrophysics/hydrostatic.py?raw';
import '@blueprintjs/core/lib/css/blueprint.css';
import '@blueprintjs/icons/lib/css/blueprint-icons.css';
import './style.css';
import './studio.css';
import { Button, Card, Callout } from '@blueprintjs/core';
import { StudioShell, type Page, pages, currentPage } from './StudioShell';
import DataExplorer from './DataExplorer';
import PublishedCatalog from './PublishedCatalogPanel';
import DataManager from './DataManager';
import DatabaseBrowser from './DatabaseBrowser';
import catalogRaw from '../../../datasets/catalog.json?raw';

type Entry = {id:string; title:string; publisher:string; url:string; license:string|null; review:string; origin:string; measurements:string[]; notes:string; priority:number};
const catalog: Entry[] = JSON.parse(catalogRaw);

type Runtime = { runPython: (code: string) => unknown; globals: { set: (key: string, value: number) => void } };
let runtime: Promise<Runtime> | undefined;
function loadRuntime(): Promise<Runtime> {
  if (!runtime) {
    runtime = (async () => {
      const base = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
      const module = await import(/* @vite-ignore */ base + 'pyodide.mjs');
      const py: Runtime = await module.loadPyodide({ indexURL: base });
      py.runPython(model);
      return py;
    })().catch(error => { runtime = undefined; throw error; });
  }
  return runtime;
}
function Catalog() {
  const [query, setQuery] = useState('');
  const [verified, setVerified] = useState(false);
  const items = catalog.filter(x => (!verified || x.review === 'record-license-confirmed') &&
    [x.title,x.publisher,...x.measurements,x.notes].join(' ').toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>a.priority-b.priority);
  return <section className="panel" id="data"><p className="eyebrow">02 / OPEN DATA</p><h2>Research data catalog</h2>
    <p>Source metadata only. No dataset files are hosted here yet. A record-level license is not a completed file-level rights review.</p>
    <div className="catalog-notice"><strong>Preparing an open dataset?</strong><p className="note">Preserve original files and record the source, exact license and units before transformation. <a href="https://github.com/Rcon55/GeoLab/blob/main/datasets/ingestion/README.md" target="_blank" rel="noreferrer">Ingestion guide (repository)</a>. No upload endpoint is enabled yet.</p></div><div className="filters"><label>Search sources<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="MICP, resistivity, sandstone…"/></label>
    <label className="check"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> Record license confirmed</label></div>
    <PublishedCatalog/><h3>Candidate research sources</h3><p className="note">{items.length} sources</p>
    {items.map(x=><article className="dataset" key={x.id}><h3><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></h3><p className="note">{x.publisher} · {x.origin} · {x.license ?? 'License unknown'}</p>
    <p className="note">{x.review.replaceAll('-',' ')} · files not reviewed</p><p>{x.notes}</p><div className="tags">{x.measurements.map(m=><span key={m}>{m.replaceAll('_',' ')}</span>)}</div></article>)}
    {!items.length && <p>No matching sources.</p>}</section>;
}
function App() {
  const [page,setPage]=useState(currentPage);
  useEffect(()=>{
    const update=()=>setPage(currentPage());
    window.addEventListener('popstate',update);
    window.addEventListener('hashchange',update);
    if(location.pathname==='/'&&location.hash&&currentPage()!==null&&currentPage()!=='/')
      history.replaceState(null,'',currentPage()!+location.search);
    return ()=>{window.removeEventListener('popstate',update);window.removeEventListener('hashchange',update);};
  },[]);
  useEffect(()=>{document.title=(pages.find(p=>p.path===page)?.title??'Page not found')+' · GeoLab';},[page]);
  function navigate(e:MouseEvent<HTMLAnchorElement>,path:Page){
    if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    if(page!==path){history.pushState(null,'',path);setPage(path);window.scrollTo(0,0);}
  }
  const [height, setHeight] = useState('10');
  const [contrast, setContrast] = useState('200');
  const [result, setResult] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function calculate() {
    setBusy(true); setError(''); setResult(null);
    try {
      if (!height.trim() || !contrast.trim()) throw new Error('Enter both values.');
      const py = await loadRuntime();
      py.globals.set('demo_height', Number(height));
      py.globals.set('demo_contrast', Number(contrast));
      setResult(Number(py.runPython('capillary_pressure_pa(demo_height, demo_contrast)')));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return <StudioShell page={page} navigate={navigate}>
    {page==='/'&&<section className="studio-overview">
      <div className="overview-intro"><h1>GeoLab Studio</h1><p>Open geoscience and reproducible research. Choose a module to start working.</p></div>
      <Callout intent="primary" icon="info-sign" title="Research workspace">Use a synthetic dataset or import authorized local measurements. Local analysis does not upload files.</Callout>
      <div className="module-grid">{pages.filter(p=>p.path!=='/').map(p=><Card key={p.path} className="overview-card"><h2>{p.title}</h2><p>{p.description}</p><a className="bp6-button bp6-intent-primary bp6-minimal" href={p.path} onClick={e=>navigate(e,p.path)}>Open {p.title} →</a></Card>)}</div>
    </section>}
    {page===null&&<Callout intent="warning" title="Page not found">Choose a module from the navigation.</Callout>}
    <div className="module-page" hidden={page!=='/capillary'}>
    <section className="panel" id="lab"><p className="eyebrow">01 / CAPILLARY LAB</p><h2>Hydrostatic pressure</h2><p>First browser-Python experiment. Constant fluid densities, static equilibrium, height above free-water level. This calculates pressure, not saturation.</p>
    <form onSubmit={e => { e.preventDefault(); void calculate(); }}>
      <label>Height (m)<input required type="number" min="0" step="any" value={height} disabled={busy} onChange={e => { setHeight(e.target.value); setResult(null); }}/></label>
      <label>Water − hydrocarbon density (kg/m³)<input required type="number" min="0" step="any" value={contrast} disabled={busy} onChange={e => { setContrast(e.target.value); setResult(null); }}/></label>
      <Button type="submit" intent="primary" loading={busy}>{busy ? 'Loading / calculating…' : 'Calculate in Python'}</Button>
    </form>
    <div aria-live="polite">{error && <p role="alert">{error}</p>}{result !== null && <output>{(result / 1000).toLocaleString('en', {maximumFractionDigits: 4})} kPa <small>({result.toLocaleString('en', {maximumFractionDigits: 2})} Pa)</small></output>}</div>
    <p className="note">Pyodide loads from a CDN on first calculation. Inputs are processed locally in the browser. No backend or dataset upload.</p></section>
    </div>
    <div className="module-page" hidden={page!=='/datasets'}><Catalog/></div>
    <div className="module-page" hidden={page!=='/explorer'&&page!=='/import'&&page!=='/workspace'}><DataExplorer mode={page==='/import'?'import':page==='/workspace'?'workspace':'analysis'} openAnalysis={()=>{history.pushState(null,'','/explorer');setPage('/explorer');window.scrollTo(0,0);}}/></div>
    <div className="module-page" hidden={page!=='/manager'}><DataManager/></div>
    {page==='/database'&&<DatabaseBrowser/>}
  </StudioShell>;
}
createRoot(document.getElementById('root')!).render(<App/>);
