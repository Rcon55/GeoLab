import {useEffect,useRef,useState} from 'react';
import type {DragEvent} from 'react';
import readExcelFile from 'read-excel-file/browser';
import demo from '../../../datasets/synthetic/explorer.csv?raw';
import {countLabel,fillMessage,useLanguage} from './i18n';
import {sourceIdentity} from './explorerData';
import type {TableSource,UnitMappings} from './explorerData';
import type {PublicSource} from './publicData';
import {checkFile,checkSheets,declaredUnits,draftParsing,draftTable,missingUnits,newDraftId,problemIssue,readIssue,sheetDraft,textDraft} from './import/draft';
import type {Draft,DraftUnits,Issue} from './import/draft';
import {FormatQuestion,SheetFormat,TextFormat} from './import/FormatControls';
import {suggestColumn} from './dictionary/set';
import {dictionaryStore,rememberChoices} from './dictionary/store';
import ImportReview from './import/ImportReview';
import LasImport from './logs/LasImport';
import ImageImport from './logs/ImageImport';
import type {ImageSource,LogSource} from './logs/logSource';
import AvailableDatasets from './import/AvailableDatasets';
import './import/import.css';

async function sha256(bytes:Uint8Array<ArrayBuffer>){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function readDraft(file:File):Promise<Draft>{
  checkFile(file);
  await dictionaryStore.load();
  const bytes=new Uint8Array(await file.arrayBuffer());
  const checksum=await sha256(bytes);
  if(!/\.xlsx$/i.test(file.name))return textDraft(file.name,bytes,checksum,{},dictionaryStore.active);
  const sheets=await readExcelFile(file).catch(()=>{
    throw new Error('The Excel workbook cannot be read. Save it again as .xlsx or export the sheet to CSV.');
  });
  checkSheets(sheets);
  return sheetDraft(file.name,sheets,checksum,0,1,dictionaryStore.active);
}

export default function LocalImport({datasets,publicDatasets,confirmImport,updateUnits,remove,openAnalysis,samples=0,lockedIds=[],logs,addLogs,addImage}:{
  logs:LogSource[];/** False when the person stays in the open project. */addLogs:(source:Omit<LogSource,'id'|'name'>)=>boolean;addImage:(image:Omit<ImageSource,'id'>,logId:string)=>void;
  /** Each increase opens the synthetic table for review. */
  samples?:number;
  lockedIds?:string[];datasets:TableSource[];publicDatasets:PublicSource[];
  confirmImport:(dataset:TableSource,destination:'registry'|'workspace')=>boolean;
  updateUnits:(id:string,units:UnitMappings)=>void;remove:(id:string)=>boolean;openAnalysis:(id:string)=>void;
}){
  const {t,language}=useLanguage();
  const [draft,setDraft]=useState<Draft|null>(null);
  const [issue,setIssue]=useState<Issue|null>(null);
  const [las,setLas]=useState<File|null>(null);
  const [busy,setBusy]=useState(false),[dragging,setDragging]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);

  function replace(next:Draft|null){setIssue(null);setDraft(next);}
  /** Changes the draft the page shows. A file that has been read meanwhile stays. */
  function revise(next:Draft){setIssue(null);setDraft(current=>current?.id===draft?.id?next:current);}
  async function load(read:()=>Promise<Draft>){
    if(busy)return;
    setBusy(true);setIssue(null);
    // A rejected file leaves the current draft and its mappings in place.
    try{
      replace(await read());
      heading.current?.focus();
    }catch(error){setIssue(readIssue(error));}finally{setBusy(false);}
  }
  const open=(files:FileList|null)=>{
    if(!files?.length)return;
    if(files.length>1)setIssue({text:'Open one file at a time.'});
    else if(/\.(las|geolab-image)$/i.test(files[0].name)){setIssue(null);setLas(files[0]);}
    else{setLas(null);void load(()=>readDraft(files[0]));}
  };
  const openDemo=()=>void load(async()=>{
    const bytes=new TextEncoder().encode(demo);
    await dictionaryStore.load();
    return textDraft('Synthetic core sample',bytes,await sha256(bytes),{},dictionaryStore.active);
  });
  useEffect(()=>{if(samples)openDemo();},[samples]);
  const drag={
    onDragOver:(event:DragEvent)=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDragging(true);}},
    onDragLeave:(event:DragEvent)=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false);},
    onDrop:(event:DragEvent)=>{
      if(!event.dataTransfer.types.includes('Files'))return;
      event.preventDefault();setDragging(false);open(event.dataTransfer.files);
    },
  };

  const ready=draftTable(draft);
  const registered=datasets.find(dataset=>dataset.id===draft?.id);
  const fileLabel=!draft?'':draft.kind==='xlsx'?draft.name+' · '+draft.sheets[draft.sheet].sheet:draft.name;
  let name=registered?.name??fileLabel;
  if(!registered){
    const names=new Set(datasets.map(dataset=>dataset.name));
    for(let suffix=2;names.has(name);suffix++)name=fileLabel+' ('+suffix+')';
  }
  const problem=draft?.kind==='xlsx'?draft.issue
    :draft?.recognition.problem&&!draft.recognition.needs?problemIssue(draft.recognition.problem,draft.recognition.encoding):null;
  const shown=issue??problem;

  function changeUnits(units:DraftUnits){
    if(!draft)return;
    if(registered&&lockedIds.includes(registered.id)){
      setIssue({text:'Source units are locked by correction history. Import a new revision to remap.'});
      return;
    }
    revise({...draft,units});
    if(registered&&!missingUnits(units).length)updateUnits(registered.id,declaredUnits(units));
  }
  function confirm(destination:'registry'|'workspace'){
    if(!draft||!ready||missingUnits(draft.units).length)return;
    const {table,decimal}=ready;
    const added=confirmImport({id:draft.id,name,table,decimal,units:declaredUnits(draft.units),
      identity:registered?.identity??sourceIdentity(draft.id,table,draft.checksum,draftParsing(draft))},destination);
    if(added)rememberChoices(Object.entries(draft.units).flatMap(([index,{quantity,unit,remember}])=>{
      const name=table.headers[Number(index)];
      return remember&&suggestColumn(dictionaryStore.active,name)?.quantity!==quantity?[{name,quantity,unit,table:true}]:[];
    }),t('My set'));
  }

  const source=<>
    <label className="import-choose">{t(draft?'Choose another local data file':'Choose a local data file')}
      <input type="file" accept=".csv,.tsv,.xlsx,.las,.geolab-image,text/csv,text/tab-separated-values" disabled={busy}
        onChange={event=>{open(event.target.files);event.target.value='';}}/></label>
    <button type="button" className="secondary" disabled={busy} onClick={openDemo}>{t('Try synthetic data')}</button>
  </>;
  return <section className={'panel import-panel'+(dragging?' import-dragging':'')} id="local-import" {...drag}>
    <div className="import-heading">
      <h2 ref={heading} tabIndex={-1}>{t(draft?'Check the columns':'Import local data')}</h2>
      {draft&&<span className="import-file" role="status"><strong>{name}</strong>{ready&&<> · {ready.table.rows.length} {countLabel(language,'rows',ready.table.rows.length)} · {ready.table.headers.length} {countLabel(language,'columns',ready.table.headers.length)}</>}</span>}
      {draft&&<div className="import-source">{source}
        <button type="button" className="secondary" disabled={busy} onClick={()=>replace(null)}>{t('Clear')}</button>
      </div>}
    </div>
    {las&&/\.geolab-image$/i.test(las.name)?<ImageImport key={las.name+las.lastModified+las.size} file={las} logs={logs} close={()=>setLas(null)} add={(image,logId)=>{setLas(null);addImage(image,logId);}}/>
    :las&&<LasImport key={las.name+las.lastModified+las.size} file={las} close={()=>setLas(null)} add={source=>{setLas(null);return addLogs(source);}}/>}
    {!draft&&!las&&<div className="import-drop">
      <p><strong>{t('Drop a CSV, TSV, Excel or LAS file here')}</strong></p>
      {source}
      <p className="note">{t('The file stays on this device. Tables: up to 5 MiB, 50,000 rows and 200 columns, Excel formulas are not recalculated. Well logs in LAS: up to 200 MB. Borehole images: a .geolab-image file prepared from DLIS.')}</p>
    </div>}
    {busy&&<p role="status">{t('Reading local file…')}</p>}
    {shown&&<p role="alert">{fillMessage(t(shown.text),shown.values)}</p>}
    {draft&&!las&&<div data-testid="active-import-preview" className="import-draft">
      {draft.kind==='xlsx'
        ?<SheetFormat draft={draft} change={(sheet,headerRow)=>revise(sheetDraft(draft.name,draft.sheets,draft.checksum,sheet,headerRow,dictionaryStore.active))}/>
        :<><TextFormat draft={draft} change={choice=>revise(textDraft(draft.name,draft.bytes,draft.checksum,choice,dictionaryStore.active))}/>
          <FormatQuestion draft={draft} change={choice=>revise(textDraft(draft.name,draft.bytes,draft.checksum,choice,dictionaryStore.active))}/></>}
      {ready&&<ImportReview key={draft.id} table={ready.table} decimal={ready.decimal} units={draft.units} update={changeUnits}
        registered={!!registered} confirm={confirm}/>}
    </div>}
    <AvailableDatasets logs={logs} datasets={datasets} publicDatasets={publicDatasets} draftId={draft?.id} updateUnits={updateUnits}
      openAnalysis={openAnalysis} remove={id=>{
        // The draft can be added again, as a new revision.
        if(remove(id)&&draft?.id===id)setDraft({...draft,id:newDraftId()});
      }}/>
  </section>;
}
