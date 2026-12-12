import {useTranslation} from "./i18n";
import { useState } from 'react';
import type { FormEvent } from 'react';
import { config, signIn, signOut, drafts, createDraft, reservations, reserveFile, uploadFile, MAX_UPLOAD } from './adminApi';
import type { Session,Draft,Reservation } from './adminApi';
export default function DataManager(){
 const t=useTranslation();
 const [s,setS]=useState<Session|null>(null),[email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const [items,setItems]=useState<Draft[]>([]),[active,setActive]=useState<Draft|null>(null),[files,setFiles]=useState<Reservation[]>([]);
 const [file,setFile]=useState<File|null>(null),[confirmed,setConfirmed]=useState(false);
 let configured=true;try{config();}catch{configured=false;}
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');setStatus('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Operation failed.');}finally{setBusy(false);}}
 async function login(e:FormEvent){e.preventDefault();const pw=password;setPassword('');await run(async()=>{const session=await signIn(email,pw);setItems(await drafts(session));setS(session);});}
 async function logout(){const session=s;setS(null);setItems([]);setActive(null);setFiles([]);setFile(null);setConfirmed(false);setPassword('');if(session)await run(()=>signOut(session));}
 async function register(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!s)return;
  const form=e.currentTarget;
  const fields=Object.fromEntries(new FormData(form));
  const body:Record<string,string|boolean>={retention_confirmed:true};
  for(const k of ['title','publisher','source_url','doi','license_id','license_url','attribution','rights_notes'])body[k]=String(fields[k]??'').trim();
  if(fields.retention!=='on')return;
  await run(async()=>{const row=await createDraft(s,body);setItems(await drafts(s));setActive(row);setFiles([]);setFile(null);setConfirmed(false);form.reset();setStatus('Draft registered. No data published.');});
 }
 async function choose(row:Draft){if(!s)return;await run(async()=>{const list=await reservations(s,row.intake_id);setActive(row);setFiles(list);setFile(null);setConfirmed(false);});}
 async function upload(){if(!s||!active||!file||!confirmed)return;const selected=file;
  await run(async()=>{const r=await reserveFile(s,active.intake_id,selected);
   setFiles(old=>[r,...old]);setConfirmed(false);setFile(null);
   try{await uploadFile(s,r,selected);}catch{throw new Error('File reservation saved, but upload was not confirmed. Do not treat the reservation as an uploaded file; inspect Storage before retrying.');}
   setStatus('Original uploaded. SHA-256 recorded from local file; server-side content verification and scientific import still pending.');
  });
 }
 return <section className="panel" id="manager"><p className="eyebrow">{t("ADMIN / DATA INTAKE")}</p><h2>{t("Data Manager")}</h2><p>{t("Restricted staging area for authorized open research files. No publication or scientific import is performed here.")}</p>
 {!configured?<p role="status">{t("Database connection not configured for this deployment.")}</p>:!s?<form onSubmit={login}><label>{t("Email")}<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required disabled={busy}/></label><label>{t("Password")}<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required disabled={busy}/></label><button disabled={busy}>{t("Sign in as administrator")}</button></form>:<>
 <div className="explorer-controls"><p className="note">{t("Administrator session · kept in memory only")}</p><button disabled={busy} onClick={()=>void logout()} className="secondary">{t("Sign out")}</button></div>
 <div className="explorer-block"><h3>{t("Register research draft")}</h3><form onSubmit={register}>
 {(['title','publisher','source_url','doi','license_id','license_url','attribution','rights_notes'] as const).map(k=><label key={k}>{t(k.replaceAll('_',' '))}<input name={k} required={k!=='doi'} type={k.endsWith('_url')?'url':'text'} maxLength={k==='rights_notes'?4000:k==='attribution'?3000:k.endsWith('_url')?2000:k==='title'?500:k==='license_id'?150:300} disabled={busy}/></label>)}
 <label className="check"><input name="retention" type="checkbox" required disabled={busy}/>{t(" I have verified permission to retain these specific original files. No employer, personal or restricted data.")}</label><button disabled={busy}>{t("Register draft")}</button></form></div>
 <div className="explorer-block"><h3>{t("My research drafts")}</h3><p className="note">{t("Latest 100. Rights review and publication are separate future operations.")}</p>{items.map(r=><div className="explorer-controls" key={r.intake_id}><strong>{r.title}</strong><span>{r.license_id}</span><button className="secondary" disabled={busy} onClick={()=>void choose(r)}>{t("Open draft")}</button></div>)}{!items.length&&<p>{t("No drafts yet.")}</p>}</div>
 {active&&<div className="explorer-block"><h3>{t("Original files · ")}{active.title}</h3><p className="note">{t("Up to 6 MiB per file. Original bytes unchanged, no overwrite. Each reservation records name, size, local SHA-256 and private object key. A reservation alone does not confirm upload.")}</p><label>{t("Original file")}<input key={active.intake_id} type="file" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setConfirmed(false);}}/></label><label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/>{t(" Explicitly upload this authorized file to private Storage.")}</label><button disabled={busy||!file||!confirmed||file.size>MAX_UPLOAD||file.size===0} onClick={()=>void upload()}>{t("Upload original")}</button>
 <div className="table-scroll"><table><thead><tr><th>{t("Reserved filename")}</th><th>{t("Bytes")}</th><th>{t("Local SHA-256")}</th></tr></thead><tbody>{files.map(f=><tr key={f.file_id}><td>{f.original_name}</td><td>{f.size_bytes}</td><td title={f.sha256}>{f.sha256}</td></tr>)}</tbody></table></div></div>}
 </>}
 {error&&<p role="alert"> {t(error)}</p>}{status&&<p role="status">{t(status)}</p>}
 </section>;
}
