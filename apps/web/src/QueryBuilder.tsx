import {useMemo,useState} from 'react';
import type {Session} from './adminApi';
import type {Release} from './databaseApi';
import {readQueryInput} from './databaseApi';
import {measurementGroups,pairGroups} from './scientificQuery';
import type {QueryInput} from './scientificQuery';
import {LinkedCharts,Preview} from './ExplorerCharts';
import CurvePlot from './CurvePlot';
import DockWorkspace from './workspace/DockWorkspace';
export default function QueryBuilder({session,release}:{session:Session;release:Release}){
 const [data,setData]=useState<QueryInput|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [view,setView]=useState<'scalar'|'curve'|'workspace'>('scalar');
 const [x,setX]=useState(''),[y,setY]=useState(''),[well,setWell]=useState(''),[plot,setPlot]=useState(false);
 const result=useMemo(()=>data?measurementGroups(data):null,[data]);
 const gx=result?.groups.find(g=>g.key===x),gy=result?.groups.find(g=>g.key===y);
 const pairs=useMemo(()=>data&&gx&&gy&&gx.key!==gy.key?pairGroups(data.samples,gx,gy,well):null,[data,gx,gy,well]);
 const wells=useMemo(()=>[...new Set(data?.samples.map(r=>r.well_id).filter((s):s is string=>typeof s==='string'&&s!=='')??[])].sort(),[data]);
 async function load(){
  setBusy(true);setError('');setPlot(false);setData(null);setX('');setY('');setWell('');
  try{
   const d=await readQueryInput(session,release);
   if(Date.now()>=session.expires)throw new Error('Session expired. Sign in again.');
   const g=measurementGroups(d).groups;
   const px=g.find(a=>a.property==='porosity')??g[0];
   const py=g.find(a=>a.property==='absolute_permeability'&&a.key!==px?.key)??g.find(a=>a.key!==px?.key);
   setX(px?.key??'');setY(py?.key??'');setData(d);
  }catch(e){setError(e instanceof Error?e.message:'Query failed.');}finally{setBusy(false);}
 }
 return <div className="explorer-block" id="query-builder">
 <h3>Query Builder</h3>
 <p className="note">Private release {release.dataset_id} / {release.version}. Read-only, in-memory selection. Choose scalar sample pairing or experiment-step curve pairing. No averaging or many-to-many joins.</p>
 <button disabled={busy} onClick={()=>void load()}>{busy?'Loading release…':data?'Reload query data':'Load query fields'}</button>
 {error&&<p role="alert">{error}</p>}
 {data&&result&&<>
 <div className="db-tabs" role="group" aria-label="Query mode"><button className={view==='scalar'?'':'secondary'} aria-pressed={view==='scalar'} onClick={()=>setView('scalar')}>Sample crossplot</button><button className={view==='curve'?'':'secondary'} aria-pressed={view==='curve'} onClick={()=>setView('curve')}>Curve Plot</button><button className={view==='workspace'?'':'secondary'} aria-pressed={view==='workspace'} onClick={()=>setView('workspace')}>Dockable workspace</button></div>
 {view==='workspace'?<><p className="note">Scalar panels use the current unambiguous sample pairing (change it in Sample crossplot); curve panels independently pair experimental steps across this release. No linked selection between panels yet. Leaving this query view discards its dock layout.</p><DockWorkspace table={pairs?.paired?pairs.table:null} decimal="." scientific={data} sourceLabel={release.dataset_id+' / '+release.version} initialLogY={gy?.property.includes('permeability')}/></>:view==='curve'?<CurvePlot data={data}/>:<>
 <p className="note">{data.results.length} source results · {result.groups.length} distinct scalar groups · {result.excludedMultiStep} curve/multi-step results excluded · {result.excludedQuality} quality exclusions · {result.excludedInvalid} invalid records excluded.</p>
 <p className="notice">Staging and unreviewed results are for testing only. Groups preserve recorded methods, units, phase, basis, origin, quality and conditions. Missing conditions are unknown, not evidence of equivalent laboratory conditions. Pairing by sample does not establish physical comparability.</p>
 <div className="explorer-controls">
 <label>X measurement group<select value={x} onChange={e=>{setPlot(false);setX(e.target.value);}}><option value="">Choose group</option>{result.groups.map(g=><option key={g.key} value={g.key}>{g.label} ({g.sampleCount} samples)</option>)}</select></label>
 <label>Y measurement group<select value={y} onChange={e=>{setPlot(false);setY(e.target.value);}}><option value="">Choose group</option>{result.groups.map(g=><option key={g.key} value={g.key}>{g.label} ({g.sampleCount} samples)</option>)}</select></label>
 <label>Well<select value={well} onChange={e=>{setPlot(false);setWell(e.target.value);}}><option value="">All wells</option>{wells.map(w=><option key={w}>{w}</option>)}</select></label></div>
 {gx&&gy&&<dl className="db-detail">{[gx,gy].map((g,i)=><div key={i}><dt>{i===0?'X':'Y'} · {g.property} [{g.unit}]</dt><dd>{g.method} · {g.context||'Protocol unknown'}</dd><dd>Conditions: {g.conditions}</dd></div>)}</dl>}
 {gx&&gy&&gx.key===gy.key&&<p role="alert">Choose two different measurement groups.</p>}
 {pairs&&<>
 <div className="db-summary" data-testid="query-counts"><div><span>Samples in scope</span><strong>{pairs.scope}</strong></div><div><span>Paired samples</span><strong>{pairs.paired}</strong></div><div><span>Missing values</span><strong>{pairs.missing}</strong></div><div><span>Ambiguous repeats</span><strong>{pairs.ambiguous}</strong></div></div>
 <p className="note">Exactly one result per selected group and sample. Ambiguous repeats and missing pairs are excluded, not replaced or averaged. Original result IDs and source locators travel with each row.</p>
 {pairs.paired>0&&<><Preview table={pairs.table}/><button onClick={()=>setPlot(true)} disabled={plot}>Open in Crossplot</button>{plot&&<LinkedCharts table={pairs.table} decimal="." initialLogY={gy?.property.includes('permeability')}/>}</>}
 {!pairs.paired&&<p>No unambiguous pairs for this selection.</p>}
 </>}
 </>}
 </>}
 </div>;
}
