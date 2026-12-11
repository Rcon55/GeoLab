import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import model from '../../../src/geolab/petrophysics/hydrostatic.py?raw';
import './style.css';
import DataExplorer from './DataExplorer';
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
    <p>Source metadata only. No dataset files are hosted here. A record-level license is not a completed file-level rights review.</p>
    <div className="filters"><label>Search sources<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="MICP, resistivity, sandstone…"/></label>
    <label className="check"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> Record license confirmed</label></div>
    <p className="note">{items.length} sources</p>
    {items.map(x=><article className="dataset" key={x.id}><h3><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></h3><p className="note">{x.publisher} · {x.origin} · {x.license ?? 'License unknown'}</p>
    <p className="note">{x.review.replaceAll('-',' ')} · files not reviewed</p><p>{x.notes}</p><div className="tags">{x.measurements.map(m=><span key={m}>{m.replaceAll('_',' ')}</span>)}</div></article>)}
    {!items.length && <p>No matching sources.</p>}</section>;
}
function App() {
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
  return <main><header><a className="brand" href="https://github.com/Rcon55/GeoLab">GeoLab</a><nav aria-label="Modules"><a href="#lab">Capillary Lab</a><a href="#data">Open Data</a><a href="#explorer">Data Explorer</a></nav><span>PRE-ALPHA</span></header>
    <section className="intro"><p className="eyebrow">OPEN GEOSCIENCE / RESEARCH TOOLS</p><h1>From rock properties<br/>to reproducible models.</h1><p>Open scientific tools for geology, petrophysics and reservoir analysis.</p></section>
    <section className="panel" id="lab"><p className="eyebrow">01 / CAPILLARY LAB</p><h2>Hydrostatic pressure</h2><p>First browser-Python experiment. Constant fluid densities, static equilibrium, height above free-water level. This calculates pressure, not saturation.</p>
    <form onSubmit={e => { e.preventDefault(); void calculate(); }}>
      <label>Height (m)<input required type="number" min="0" step="any" value={height} disabled={busy} onChange={e => { setHeight(e.target.value); setResult(null); }}/></label>
      <label>Water − hydrocarbon density (kg/m³)<input required type="number" min="0" step="any" value={contrast} disabled={busy} onChange={e => { setContrast(e.target.value); setResult(null); }}/></label>
      <button disabled={busy}>{busy ? 'Loading / calculating…' : 'Calculate in Python'}</button>
    </form>
    <div aria-live="polite">{error && <p role="alert">{error}</p>}{result !== null && <output>{(result / 1000).toLocaleString('en', {maximumFractionDigits: 4})} kPa <small>({result.toLocaleString('en', {maximumFractionDigits: 2})} Pa)</small></output>}</div>
    <p className="note">Pyodide loads from a CDN on first calculation. Inputs are processed locally in the browser. No backend or dataset upload.</p></section>
    <Catalog/>
    <DataExplorer/>
    <footer>Research prototype · Not validated for operational decisions · <a href="https://github.com/Rcon55/GeoLab">Source on GitHub</a></footer></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
