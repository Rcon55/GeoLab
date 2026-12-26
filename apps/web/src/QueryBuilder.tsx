import {useTranslation} from "./i18n";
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
 const t=useTranslation();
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
 <h3>{t("Query Builder")}</h3>
 <button disabled={busy} onClick={()=>void load()}>{busy?t("Loading release…"):data?t("Reload query data"):t("Load query fields")}</button>
 {error&&<p role="alert"> {t(error)}</p>}
 {data&&result&&<>
 <div className="db-tabs" role="group" aria-label={t("Query mode")}><button className={view==='scalar'?'':'secondary'} aria-pressed={view==='scalar'} onClick={()=>setView('scalar')}>{t("Sample crossplot")}</button><button className={view==='curve'?'':'secondary'} aria-pressed={view==='curve'} onClick={()=>setView('curve')}>{t("Curve Plot")}</button><button className={view==='workspace'?'':'secondary'} aria-pressed={view==='workspace'} onClick={()=>setView('workspace')}>{t("Dockable workspace")}</button></div>
 {view==='workspace'?<DockWorkspace id={'release:'+JSON.stringify([release.dataset_id,release.version])} table={pairs?.paired?pairs.table:null} references={pairs?.references} decimal="." scientific={data} initialLogY={gy?.property.includes('permeability')}/>:view==='curve'?<CurvePlot data={data}/>:<>
 <p className="note">{data.results.length}{t(" source results · ")}{result.groups.length}{t(" distinct scalar groups · ")}{result.excludedMultiStep}{t(" curve/multi-step results excluded · ")}{result.excludedQuality}{t(" quality exclusions · ")}{result.excludedInvalid}{t(" invalid records excluded.")}</p>
 <p className="notice">{t("Staging and unreviewed results are for testing only. Groups preserve recorded methods, units, phase, basis, origin, quality and conditions. Missing conditions are unknown, not evidence of equivalent laboratory conditions. Pairing by sample does not establish physical comparability.")}</p>
 <div className="explorer-controls">
 <label>{t("X measurement group")}<select value={x} onChange={e=>{setPlot(false);setX(e.target.value);}}><option value="">{t("Choose group")}</option>{result.groups.map(g=><option key={g.key} value={g.key}>{g.label} ({g.sampleCount}{t(" samples)")}</option>)}</select></label>
 <label>{t("Y measurement group")}<select value={y} onChange={e=>{setPlot(false);setY(e.target.value);}}><option value="">{t("Choose group")}</option>{result.groups.map(g=><option key={g.key} value={g.key}>{g.label} ({g.sampleCount}{t(" samples)")}</option>)}</select></label>
 <label>{t("Well")}<select value={well} onChange={e=>{setPlot(false);setWell(e.target.value);}}><option value="">{t("All wells")}</option>{wells.map(w=><option key={w}>{w}</option>)}</select></label></div>
 {gx&&gy&&<dl className="db-detail">{[gx,gy].map((g,i)=><div key={i}><dt>{i===0?'X':'Y'} · {g.property} [{g.unit}]</dt><dd>{g.method} · {g.context||t("Protocol unknown")}</dd><dd>{t("Conditions: ")}{g.conditions}</dd></div>)}</dl>}
 {gx&&gy&&gx.key===gy.key&&<p role="alert">{t("Choose two different measurement groups.")}</p>}
 {pairs&&<>
 <div className="db-summary" data-testid="query-counts"><div><span>{t("Samples in scope")}</span><strong>{pairs.scope}</strong></div><div><span>{t("Paired samples")}</span><strong>{pairs.paired}</strong></div><div><span>{t("Missing values")}</span><strong>{pairs.missing}</strong></div><div><span>{t("Ambiguous repeats")}</span><strong>{pairs.ambiguous}</strong></div></div>
 <p className="note">{t("Exactly one result per selected group and sample. Ambiguous repeats and missing pairs are excluded, not replaced or averaged. Original result IDs and source locators travel with each row.")}</p>
 {pairs.paired>0&&<><Preview table={pairs.table}/><button onClick={()=>setPlot(true)} disabled={plot}>{t("Open in Crossplot")}</button>{plot&&<LinkedCharts table={pairs.table} decimal="." initialLogY={gy?.property.includes('permeability')}/>}</>}
 {!pairs.paired&&<p>{t("No unambiguous pairs for this selection.")}</p>}
 </>}
 </>}
 </>}
 </div>;
}
