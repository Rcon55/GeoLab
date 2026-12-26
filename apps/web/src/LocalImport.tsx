import {useTranslation} from "./i18n";
import {useMemo,useRef,useState} from 'react';
import readExcelFile from 'read-excel-file/browser';
import demo from '../../../datasets/synthetic/explorer.csv?raw';
import {MAX_BYTES,parseCsv,sheetTable,summarize} from './data';
import type {Decimal,Delimiter,Table} from './data';
import {Preview,Sanitizer} from './ExplorerCharts';
import {unitFactor,sourceIdentity} from './explorerData';
import type {TableSource,UnitMappings} from './explorerData';
import type {PublicSource} from './publicData';
import ImportUnits from './ImportUnits';

// The synthetic fixture declares its units in the column names.
const demoUnits:UnitMappings={
  1:{quantity:'porosity_fraction',unit:'%'},
  2:{quantity:'absolute_permeability_m2',unit:'mD'},
  3:{quantity:'capillary_pressure_pa',unit:'kPa'},
  4:{quantity:'water_saturation_fraction',unit:'%'},
  5:{quantity:'resistivity_ohm_m',unit:'Ω·m'},
};

const fmt=(value:number|null)=>value===null?'—':Number(value.toPrecision(6)).toString();

export default function LocalImport({datasets,publicDatasets,confirmImport,updateUnits,remove,openAnalysis,lockedIds=[]}:{lockedIds?:string[];datasets:TableSource[];publicDatasets:PublicSource[];confirmImport:(dataset:TableSource,destination:'registry'|'explorer'|'workspace')=>boolean;updateUnits:(id:string,units:UnitMappings)=>void;remove:(id:string)=>void;openAnalysis:(id:string,name:string)=>void}){
 const t=useTranslation();
  const [delimiter,setDelimiter]=useState<Delimiter>(';'),[decimal,setDecimal]=useState<Decimal>(',');
  const [workbook,setWorkbook]=useState<{sheet:string;data:unknown[][]}[]>([]),[sheetIndex,setSheetIndex]=useState(0),[headerRow,setHeaderRow]=useState(1);
  const [source,setSource]=useState(''),[table,setTable]=useState<Table|null>(null),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[revision,setRevision]=useState(0),[registered,setRegistered]=useState('');
  const [units,setUnits]=useState<UnitMappings>({});
  const [mappingError,setMappingError]=useState('');
  const draftId=useRef('');
  const checksum=useRef<string|null>(null);
  const input=useRef<HTMLInputElement>(null);
  const effectiveDecimal:Decimal=workbook.length?'.':decimal;
  const stats=useMemo(()=>table?summarize(table,effectiveDecimal):[],[table,effectiveDecimal]);
  function apply(text:string,name:string,d:Delimiter,dec:Decimal){
    draftId.current='';setMappingError('');setRegistered('');setUnits({});setTable(null);setError('');setSource(name);setRevision(r=>r+1);
    if(d===dec){setError('Choose different field and decimal separators.');return;}
    try{setTable(parseCsv(text,d));}catch(e){setError(e instanceof Error?e.message:String(e));}
  }
  function clear(){checksum.current=null;draftId.current='';setMappingError('');setWorkbook([]);setSheetIndex(0);setHeaderRow(1);setRegistered('');setUnits({});setTable(null);setSource('');setError('');setRevision(r=>r+1);if(input.current)input.current.value='';}
  async function hash(bytes:ArrayBuffer){
    checksum.current=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
  }
  async function openDemo(){
    clear();setBusy(true);
    try{
      await hash(new TextEncoder().encode(demo).buffer);
      setDelimiter(';');setDecimal(',');apply(demo,'Synthetic core sample',';',',');setUnits(demoUnits);
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  function selectSheet(sheets:{sheet:string;data:unknown[][]}[],index:number,header:number){
    draftId.current='';setMappingError('');setSheetIndex(index);setHeaderRow(header);setRegistered('');setUnits({});setTable(null);setError('');setRevision(r=>r+1);
    try{setTable(sheetTable(sheets[index].data,header));}catch(e){setError(e instanceof Error?e.message:String(e));}
  }
  async function open(file:File){
    clear();setBusy(true);
    try{
      if(file.size>MAX_BYTES)throw new Error('File exceeds 5 MiB.');
      const bytes=await file.arrayBuffer();
      await hash(bytes);
      if(/\.xlsx$/i.test(file.name)){
        const sheets=await readExcelFile(file);
        if(!sheets.length || sheets.length>30)throw new Error('Expected 1–30 sheets.');
        let cells=0;
        for(const s of sheets){for(const r of s.data){cells+=r.length;if(r.length>200||cells>1000000)throw new Error('Workbook exceeds column or total cell limit.');}if(s.data.length>50001)throw new Error('Sheet exceeds row limit.');}
        setSource(file.name);setWorkbook(sheets);selectSheet(sheets,0,1);
      }else if(/\.(csv|tsv)$/i.test(file.name)){
        const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);apply(text,file.name,delimiter,decimal);
      }else throw new Error('Use .xlsx, .csv or .tsv.');
    }
    catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  const fileLabel=workbook.length?source+' · '+workbook[sheetIndex].sheet:source;
  const registeredDataset=datasets.find(dataset=>dataset.id===registered);
  let name=registeredDataset?.name??fileLabel;
  if(!registeredDataset){
    const names=new Set(datasets.map(dataset=>dataset.name));
    for(let suffix=2;names.has(name);suffix++)name=fileLabel+' ('+suffix+')';
  }
  function confirm(destination:'registry'|'explorer'|'workspace'){
    if(!table||busy)return;
    const invalid=Object.entries(units).find(([,mapping])=>unitFactor(mapping.quantity,mapping.unit)===undefined);
    if(invalid){setMappingError(table.headers[Number(invalid[0])]);return;}
    setMappingError('');
    const id=draftId.current ||= 'local:'+crypto.randomUUID();
    const identity=registeredDataset?.identity??sourceIdentity(id,table,checksum.current,workbook.length
      ?{kind:'xlsx',sheet:workbook[sheetIndex].sheet,headerRow,decimal:effectiveDecimal}
      :{kind:'delimited',delimiter,decimal:effectiveDecimal});
    if(confirmImport({id,name,table,decimal:effectiveDecimal,units,identity},destination))setRegistered(id);
  }
  return <section className="panel" id="local-import"><p className="eyebrow">{t("LOCAL INTAKE")}</p><h2>{t("Import local data")}</h2><p>{t("Open a UTF-8 CSV/TSV or XLSX locally. No account, storage service, telemetry or file upload. Limits: 5 MiB, 50,000 data rows, 200 columns, one million cells across a workbook and 30 sheets. Excel formulas are not evaluated; cached results may be stale. Use trusted files.")}</p>
  <div className="explorer-controls"><label>{t("Field separator")}<select disabled={busy||!!workbook.length} value={delimiter} onChange={e=>{clear();setDelimiter(e.target.value as Delimiter);}}><option value=";">{t("Semicolon (;)")}</option><option value=",">{t("Comma (,)")}</option><option value={'\t'}>{t("Tab")}</option></select></label>
  <label>{t("Decimal separator")}<select disabled={busy||!!workbook.length} value={decimal} onChange={e=>{clear();setDecimal(e.target.value as Decimal);}}><option value=",">{t("Comma (,)")}</option><option value=".">{t("Dot (.)")}</option></select></label></div>
  <div className="explorer-controls"><label>{t("Local data file")}<input ref={input} type="file" accept=".csv,.tsv,.xlsx,text/csv,text/tab-separated-values" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void open(f);}}/></label><button disabled={busy} onClick={()=>void openDemo()}>{t("Try synthetic data")}</button><button className="secondary" disabled={busy} onClick={clear}>{t("Clear")}</button></div>
  {busy&&<p role="status">{t("Reading local file…")}</p>}{error&&<p role="alert"> {t(error)}</p>}
  {workbook.length>0&&<div className="explorer-controls"><label>{t("Excel sheet")}<select value={sheetIndex} onChange={e=>selectSheet(workbook,Number(e.target.value),1)}>{workbook.map((s,i)=><option key={i} value={i}>{s.sheet}</option>)}</select></label><label>{t("Header row (1-based)")}<input type="number" min="1" max={Math.max(1,workbook[sheetIndex].data.length-1)} value={headerRow} onChange={e=>selectSheet(workbook,sheetIndex,Number(e.target.value))}/></label><p className="note">{t("Native Excel numbers use a decimal dot; comma-decimal text remains text. Percent formatting is not a unit declaration.")}</p></div>}
  {table&&<div key={revision} data-testid="active-import-preview"><div className="explorer-block"><h3>{name}</h3><p>{table.rows.length}{t(" rows · ")}{table.headers.length}{t(" columns · ")}{stats.reduce((a,s)=>a+s.missing,0)}{t(" empty cells")}</p><Preview table={table}/></div>
  <div className="explorer-block"><h3>{t("Column quality & descriptive statistics")}</h3><p className="note">{t("Non-numeric counts are informational for text columns. Only empty strings count as missing. Units are not inferred.")}</p><div className="table-scroll" tabIndex={0}><table><thead><tr>{[t("Column"),t("Empty"),t("Numeric"),t("Other"),t("Min"),t("Mean"),t("Max")].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{stats.map(s=><tr key={s.name}><th>{s.name}</th><td>{s.missing}</td><td>{s.numeric}</td><td>{s.nonnumeric}</td><td>{fmt(s.min)}</td><td>{fmt(s.mean)}</td><td>{fmt(s.max)}</td></tr>)}</tbody></table></div></div>

  <ImportUnits headers={table.headers} units={units} update={next=>{if(lockedIds.includes(registered)){setError('Source units are locked by correction history. Import a new revision to remap.');return;}setUnits(next);setMappingError('');if(registered&&Object.values(next).every(mapping=>unitFactor(mapping.quantity,mapping.unit)!==undefined))updateUnits(registered,next);}}/>
  {mappingError&&<p role="alert">{t("Choose a compatible source unit for the field.")} {mappingError}</p>}
  <button type="button" onClick={()=>confirm('workspace')}>{t("Open in workspace")}</button>{' '}
  <button type="button" className="secondary" disabled={!!registeredDataset} onClick={()=>confirm('registry')}>{t("Add to available data")}</button>{' '}
  <button type="button" className="secondary" onClick={()=>confirm('explorer')}>{t("Open in Data Explorer")}</button>
  {registeredDataset&&<p role="status">{t("This preview is available in the session.")}</p>}
  <Sanitizer table={table} decimal={effectiveDecimal}/></div>}
  {(datasets.length>0||publicDatasets.length>0)&&<div className="explorer-block"><h3>{t("Available datasets")}</h3>
    {publicDatasets.map(dataset=><div className="explorer-controls" key={dataset.id}>
      <strong>{dataset.name}</strong><span className="dataset-origin public">{t("Public")}</span><span>{dataset.data.results.length}{t(" results")}</span>
      <button type="button" className="secondary" onClick={()=>openAnalysis(dataset.id,dataset.name)}>{t("Explore ")}{dataset.name}</button>
      <button type="button" className="secondary" aria-label={t("Remove ")+dataset.name} onClick={()=>remove(dataset.id)}>{t("Remove")}</button>
    </div>)}
    {datasets.map(dataset=><div className="explorer-controls" key={dataset.id}><strong>{dataset.name}</strong><span className="dataset-origin">{t("Local")}</span><span>{dataset.table.rows.length}{t(" rows")}</span>
      <button type="button" className="secondary" onClick={()=>openAnalysis(dataset.id,dataset.name)}>{t("Explore ")}{dataset.name}</button>
      <button type="button" className="secondary" aria-label={t("Remove ")+dataset.name} onClick={()=>{remove(dataset.id);if(registered===dataset.id){setRegistered('');draftId.current='';}}}>{t("Remove")}</button>
      {dataset.id!==registered&&<ImportUnits headers={dataset.table.headers} units={dataset.units??{}} update={next=>updateUnits(dataset.id,next)}/>}
    </div>)}</div>}
  </section>;
}
