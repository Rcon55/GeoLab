import {useTranslation} from "./i18n";
import {useState,useEffect} from 'react';
import QueryBuilder from './QueryBuilder';
import type {FormEvent} from 'react';
import {config,signIn,signOut} from './adminApi';
import type {Session} from './adminApi';
import {listReleases,readPage,PAGE_SIZE} from './databaseApi';
import type {Release,Row,BrowserTab} from './databaseApi';
const tabs:BrowserTab[]=['samples','experiments','results','conditions','fluids','sources'];
const columns:Record<BrowserTab,string[]>={
 samples:['sample_id','original_sample_label','well_id','depth_m','sample_type','description'],
 experiments:['experiment_id','sample_id','analysis_type','instrument_name','performed_on','protocol_reference'],
 results:['sample_id','experiment_id','series_id','step_index','replicate_index','property_code','value','unit_code','method_code','phase','original_value','original_unit','quality_flag'],
 conditions:['experiment_id','condition_set_id','condition_id','kind_code','value','unit_code','pressure_reference','fluid_id','original_value','original_unit'],
 fluids:['experiment_id','condition_set_id','fluid_id','phase','fluid_name','wetting_role'],
 sources:['file_id','original_name','size_bytes','file_rights_review','sha256']
};
const show=(v:Row[string]|undefined)=>v==null?'—':String(v);
export type DatabaseAccess={session:Session;releases:Release[]};
export default function DatabaseBrowser({access,setAccess}:{access:DatabaseAccess|null;setAccess:(access:DatabaseAccess|null)=>void}){
 const t=useTranslation();
 const label=(value:string)=>t(value.replaceAll('_',' '));
 const session=access?.session;
 const releases=access?.releases??[];
 const [email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [release,setRelease]=useState<Release|null>(null),[tab,setTab]=useState<BrowserTab>('samples');
 const [loaded,setLoaded]=useState(false),[queryMode,setQueryMode]=useState(false);
 const [rows,setRows]=useState<Row[]>([]),[page,setPage]=useState(0),[sample,setSample]=useState(''),[experiment,setExperiment]=useState(''),[property,setProperty]=useState(''),[detail,setDetail]=useState<Row|null>(null);
 let configured=true;try{config();}catch{configured=false;}
 function clear(){setQueryMode(false);setAccess(null);setRelease(null);setRows([]);setDetail(null);setSample('');setExperiment('');setProperty('');setPage(0);}
 useEffect(()=>{if(!session)return;const timer=window.setTimeout(()=>{clear();setError('Session expired. Sign in again.');},Math.max(0,session.expires-Date.now()));return ()=>window.clearTimeout(timer);},[session]);
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Database request failed.');}finally{setBusy(false);}}
 async function login(e:FormEvent){e.preventDefault();const pw=password;setPassword('');await run(async()=>{const s=await signIn(email,pw);const rs=await listReleases(s);setAccess({session:s,releases:rs});});}
 async function logout(){const s=session;clear();if(s)await run(()=>signOut(s));}
 async function load(r:Release,t:BrowserTab,p=0,sa='',ex='',pr=''){
  if(!session)return;
  setLoaded(false);setRows([]);setDetail(null);setRelease(r);setTab(t);setPage(p);setSample(sa);setExperiment(ex);setProperty(pr);
  await run(async()=>{const data=await readPage(session,t,r,p,sa,ex,pr);setRows(data);setLoaded(true);});
 }
 return <section id="database" className="panel"><p className="eyebrow">{t("ADMIN / SCIENTIFIC DATABASE")}</p><h2>{t("Database Browser")}</h2>
 <p className="note">{t("Live, read-only scientific records. Staging data are not a validated or publicly licensed release.")}</p>
 {!configured?<p role="status">{t("Database connection not configured for this deployment.")}</p>:!session?<form onSubmit={login}><label>{t("Email")}<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label><label>{t("Password")}<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label><button disabled={busy}>{t("Sign in as administrator")}</button></form>:<>
 <div className="explorer-controls"><label>{t("Dataset and version")}<select value={release?JSON.stringify([release.dataset_id,release.version]):''} disabled={busy} onChange={e=>{const r=releases.find(x=>JSON.stringify([x.dataset_id,x.version])===e.target.value);if(r){setQueryMode(false);void load(r,'samples');}}}><option value="" disabled>{t("Choose dataset")}</option>{releases.map(r=><option key={JSON.stringify([r.dataset_id,r.version])} value={JSON.stringify([r.dataset_id,r.version])}>{r.title} · {r.version}</option>)}</select></label><button className="secondary" disabled={busy} onClick={()=>void logout()}>{t("Sign out")}</button></div>
 {!releases.length&&<p>{t("No accessible scientific releases.")}</p>}
 {release&&<>
 <div className="db-summary"><div><span>{t("Release status")}</span><strong>{t(release.status)}</strong></div><div><span>{t("Rights review")}</span><strong>{t(release.rights_review)}</strong></div><div><span>{t("Samples")}</span><strong>{release.sample_count}</strong></div><div><span>{t("Results")}</span><strong>{release.result_count}</strong></div></div>
 <details className="explorer-block"><summary>{t("Research metadata and provenance")}</summary>{['publisher','source_url','license_id','attribution','review_notes','transform_version'].map(k=><p key={k}><strong>{label(k)}:</strong> {show(release[k])}</p>)}</details>
 <div className="db-tabs" role="group" aria-label={t("Scientific workspace")}><button className={queryMode?'secondary':''} aria-pressed={!queryMode} onClick={()=>setQueryMode(false)} disabled={busy}>{t("Browse tables")}</button><button className={queryMode?'':'secondary'} aria-pressed={queryMode} onClick={()=>setQueryMode(true)} disabled={busy}>{t("Query Builder")}</button></div>
 {queryMode?<QueryBuilder key={JSON.stringify([release.dataset_id,release.version])} session={session} release={release}/>:<>
 <div className="db-tabs" role="group" aria-label={t("Database tables")}>{tabs.map(section=><button key={section} className={tab===section?'':'secondary'} disabled={busy} aria-pressed={tab===section} onClick={()=>void load(release,section,0,section==='sources'?'':sample,section==='samples'||section==='sources'?'':experiment,section==='results'?property:'')}>{label(section)}</button>)}</div>
 <div className="explorer-controls"><label>{t("Sample ID (exact)")}<input key={sample} defaultValue={sample} disabled={busy||tab==='sources'} onBlur={e=>{if(e.target.value.trim()!==sample)void load(release,tab,0,e.target.value.trim(),'','');}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>
 {['experiments','results','conditions','fluids'].includes(tab)&&<label>{t("Experiment ID (exact)")}<input key={experiment} defaultValue={experiment} disabled={busy} onBlur={e=>{if(e.target.value.trim()!==experiment)void load(release,tab,0,sample,e.target.value.trim(),property);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>}
 {tab==='results'&&<label>{t("Property code (exact)")}<input key={property} defaultValue={property} placeholder="porosity" disabled={busy} onBlur={e=>{if(e.target.value.trim()!==property)void load(release,tab,0,sample,experiment,e.target.value.trim());}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>}
 <button className="secondary" disabled={busy} onClick={()=>void load(release,tab)}>{t("Clear filters")}</button></div>
 <button className="secondary" disabled={busy} onClick={()=>void load(release,tab,page,sample,experiment,property)}>{t("Reload rows")}</button>
 {loaded&&!busy&&!rows.length&&page===0&&!sample&&!experiment&&!property&&((tab==='samples'&&release.sample_count>0)||(tab==='results'&&release.result_count>0))&&<p role="alert">{t("The release summary reports records, but the unfiltered query returned none. Reload rows or contact an administrator; this is not an empty dataset.")}</p>}
 <p className="note">{t("Filters apply on Enter or leaving a field. Click a row to inspect every returned field.")}</p>
 <div className="table-scroll db-table" tabIndex={0}><table><thead><tr>{columns[tab].map(c=><th key={c}>{label(c)}</th>)}<th>{t("Inspect")}</th></tr></thead><tbody>{rows.slice(0,PAGE_SIZE).map((r,i)=><tr key={i} onClick={()=>setDetail(r)}>{columns[tab].map(c=><td key={c} title={show(r[c])}>{show(r[c])}</td>)}<td><button className="secondary" onClick={()=>setDetail(r)}>{t("Details")}</button></td></tr>)}</tbody></table></div>
 <div className="explorer-controls"><button className="secondary" disabled={busy||page===0} onClick={()=>void load(release,tab,page-1,sample,experiment,property)}>{t("Previous")}</button><span role="status">{busy?t("Loading…"):rows.length?t("Rows ")+(page*PAGE_SIZE+1)+'–'+(page*PAGE_SIZE+Math.min(rows.length,PAGE_SIZE)):loaded?t("No matching records"):error?t("Unable to load records"):t("Not loaded")}</span><button className="secondary" disabled={busy||rows.length<=PAGE_SIZE} onClick={()=>void load(release,tab,page+1,sample,experiment,property)}>{t("Next")}</button></div>
 {detail&&<div className="explorer-block"><div className="explorer-controls"><h3>{t("Record details")}</h3><button className="secondary" onClick={()=>setDetail(null)}>{t("Close details")}</button>{typeof detail.sample_id==='string'&&<button disabled={busy} onClick={()=>void load(release,'experiments',0,String(detail.sample_id))}>{t("Sample experiments")}</button>}{typeof detail.experiment_id==='string'&&<><button disabled={busy} onClick={()=>void load(release,'results',0,String(detail.sample_id??''),String(detail.experiment_id))}>{t("Experiment results")}</button><button disabled={busy} onClick={()=>void load(release,'conditions',0,String(detail.sample_id??''),String(detail.experiment_id))}>{t("Experiment conditions")}</button></>}</div><dl className="db-detail">{Object.entries(detail).map(([k,v])=><div key={k}><dt>{label(k)}</dt><dd>{show(v)}</dd></div>)}</dl></div>}
 </>}
 </>}
 </>}{error&&<p role="alert"> {t(error)}</p>}</section>;
}
