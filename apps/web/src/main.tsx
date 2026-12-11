import { useEffect, useState } from 'react';
import type { MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import model from '../../../src/geolab/petrophysics/hydrostatic.py?raw';
import './style.css';
import DataExplorer from './DataExplorer';
import PublishedCatalog from './PublishedCatalog';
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
const pages = [
  {path:'/',title:'Overview',description:'Open geoscience and reproducible research.'},
  {path:'/explorer',title:'Data Explorer',description:'Import local tables, inspect quality and build linked scientific charts.'},
  {path:'/datasets',title:'Open Data',description:'Discover research datasets and check their provenance.'},
  {path:'/database',title:'Database Browser',description:'Browse scientific releases, samples, experiments and results.'},
  {path:'/manager',title:'Data Manager',description:'Restricted research intake and original files.'},
  {path:'/capillary',title:'Capillary Lab',description:'Hydrostatic pressure and future capillary saturation models.'},
] as const;
type Page=typeof pages[number]['path'];
function currentPage(): Page | null {
  if(location.pathname==='/'){
    const legacy:Record<string,Page>={'#explorer':'/explorer','#data':'/datasets','#lab':'/capillary'};
    if(legacy[location.hash])return legacy[location.hash];
  }
  const path=location.pathname.replace(/\/$/,'')||'/';
  return pages.find(p=>p.path===path)?.path??null;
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
  return <main className="studio-main"><header className="studio-header"><a className="brand" href="/" onClick={e=>navigate(e,'/')}>GeoLab</a><nav aria-label="Modules">{pages.map(p=><a key={p.path} href={p.path} aria-current={page===p.path?'page':undefined} onClick={e=>navigate(e,p.path)}>{p.title}</a>)}</nav><span>PRE-ALPHA</span></header>
    {page==='/'&&<section className="intro"><p className="eyebrow">OPEN GEOSCIENCE / RESEARCH TOOLS</p><h1>From rock properties<br/>to reproducible models.</h1><p>Open scientific tools for geology, petrophysics and reservoir analysis.</p><div className="module-grid">{pages.filter(p=>p.path!=='/').map(p=><a className="module-card" key={p.path} href={p.path} onClick={e=>navigate(e,p.path)}><strong>{p.title}</strong><span>{p.description}</span><span className="module-link">Open module →</span></a>)}</div></section>}
    {page===null&&<section className="panel"><h2>Page not found</h2><p>Choose a module from the navigation.</p></section>}
    <div className="module-page" hidden={page!=='/capillary'}>
    <section className="panel" id="lab"><p className="eyebrow">01 / CAPILLARY LAB</p><h2>Hydrostatic pressure</h2><p>First browser-Python experiment. Constant fluid densities, static equilibrium, height above free-water level. This calculates pressure, not saturation.</p>
    <form onSubmit={e => { e.preventDefault(); void calculate(); }}>
      <label>Height (m)<input required type="number" min="0" step="any" value={height} disabled={busy} onChange={e => { setHeight(e.target.value); setResult(null); }}/></label>
      <label>Water − hydrocarbon density (kg/m³)<input required type="number" min="0" step="any" value={contrast} disabled={busy} onChange={e => { setContrast(e.target.value); setResult(null); }}/></label>
      <button disabled={busy}>{busy ? 'Loading / calculating…' : 'Calculate in Python'}</button>
    </form>
    <div aria-live="polite">{error && <p role="alert">{error}</p>}{result !== null && <output>{(result / 1000).toLocaleString('en', {maximumFractionDigits: 4})} kPa <small>({result.toLocaleString('en', {maximumFractionDigits: 2})} Pa)</small></output>}</div>
    <p className="note">Pyodide loads from a CDN on first calculation. Inputs are processed locally in the browser. No backend or dataset upload.</p></section>
    </div>
    <div className="module-page" hidden={page!=='/datasets'}><Catalog/></div>
    <div className="module-page" hidden={page!=='/explorer'}><DataExplorer/></div>
    <div className="module-page" hidden={page!=='/manager'}><DataManager/></div>
    {page==='/database'&&<DatabaseBrowser/>}
    <footer>Research prototype · Not validated for operational decisions · <a href="https://github.com/Rcon55/GeoLab">Source on GitHub</a></footer></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
