import { useMemo, useRef, useState } from 'react';
import { fields, MAX_BYTES, pairs, parseCsv, prepareNumericSubset, subsetCsv, summarize, distribution, sheetTable } from './data';
import type { Decimal, Delimiter, Mapping, Table } from './data';
import readExcelFile from 'read-excel-file/browser';
import demo from '../../../datasets/synthetic/explorer.csv?raw';

const fmt = (n: number|null) => n===null ? '—' : Number(n.toPrecision(6)).toString();
function Preview({table,limit=20}:{table:Table;limit?:number}) {
  return <div className="table-scroll" tabIndex={0}><table><thead><tr>{table.headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
    {table.rows.slice(0,limit).map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c || '—'}</td>)}</tr>)}</tbody></table>
    <p className="note">Showing {Math.min(limit,table.rows.length)} of {table.rows.length} data rows.</p></div>;
}
function Crossplot({table,decimal}:{table:Table;decimal:Decimal}) {
  const [x,setX]=useState(0), [y,setY]=useState(Math.min(1,table.headers.length-1)), [log,setLog]=useState(false);
  const points=useMemo(()=>pairs(table,x,y,decimal,log),[table,x,y,decimal,log]);
  const shown=points.length>1500 ? Array.from({length:1500},(_,i)=>points[Math.floor(i*points.length/1500)]) : points;
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  for(const [a,b] of points){xmin=Math.min(xmin,a);xmax=Math.max(xmax,a);ymin=Math.min(ymin,b);ymax=Math.max(ymax,b);}
  const scale=(v:number,lo:number,hi:number)=>lo===hi?0.5:((v/Math.max(Math.abs(lo),Math.abs(hi)))-(lo/Math.max(Math.abs(lo),Math.abs(hi))))/((hi/Math.max(Math.abs(lo),Math.abs(hi)))-(lo/Math.max(Math.abs(lo),Math.abs(hi))));
  return <div className="explorer-block"><h3>Crossplot</h3><div className="explorer-controls">
    <label>X column<select value={x} onChange={e=>setX(Number(e.target.value))}>{table.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</select></label>
    <label>Y column<select value={y} onChange={e=>setY(Number(e.target.value))}>{table.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</select></label>
    <label className="check"><input type="checkbox" checked={log} onChange={e=>setLog(e.target.checked)}/> Log₁₀ Y (positive values only)</label>
  </div><p className="note">{points.length} valid pairs; {table.rows.length-points.length} excluded; {shown.length} plotted. Values remain in source units.</p>
  {points.length ? <svg className="crossplot" viewBox="0 0 560 300" role="img" aria-label={'Crossplot of '+table.headers[x]+' and '+table.headers[y]}>
    {[0,1,2,3,4].map(i=><g key={i}><path d={'M 75 '+(20+i*55)+' H 535 M '+(75+i*115)+' 20 V 240'} stroke="#dce5df" fill="none"/></g>)}
    <path d="M75 20 V240 H535" stroke="#49615b" fill="none"/>
    {shown.map(([a,b],i)=><circle key={i} cx={75+scale(a,xmin,xmax)*460} cy={240-scale(b,ymin,ymax)*220} r="2.8" fill="#176b62" opacity=".6"/>)}
    <g fill="#354f49" fontSize="11"><text x="75" y="255">{fmt(xmin)}</text><text x="535" y="255" textAnchor="end">{fmt(xmax)}</text><text x="70" y="24" textAnchor="end">{fmt(ymax)}</text><text x="70" y="240" textAnchor="end">{fmt(ymin)}</text><text x="305" y="282" textAnchor="middle">{table.headers[x].slice(0,50)}</text><text transform="translate(13 130) rotate(-90)" textAnchor="middle">{(log?'log₁₀ ':'')+table.headers[y].slice(0,35)}</text></g>
  </svg>:<p>No finite numeric pairs for the selected columns.</p>}</div>;
}
function Distribution({table,decimal}:{table:Table;decimal:Decimal}) {
  const [column,setColumn]=useState(0),[bins,setBins]=useState(20);
  const d=useMemo(()=>distribution(table,column,decimal,bins),[table,column,decimal,bins]);
  const peak=Math.max(1,...d.bins.map(b=>b.count));
  return <div className="explorer-block"><h3>Distribution</h3><div className="explorer-controls">
    <label>Distribution column<select value={column} onChange={e=>setColumn(Number(e.target.value))}>{table.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</select></label>
    <label>Histogram bins<select value={bins} onChange={e=>setBins(Number(e.target.value))}>{[10,20,30,50].map(n=><option key={n}>{n}</option>)}</select></label></div>
    <p className="note">{d.count} finite numeric values · {table.rows.length-d.count} excluded · source units. Quantiles use linear interpolation (type 7).</p>
    {d.count ? <><div className="table-scroll"><table><thead><tr>{['P05','P25','Median','P75','P95'].map(q=><th key={q}>{q}</th>)}</tr></thead><tbody><tr>{d.quantiles.map((q,i)=><td key={i}>{fmt(q)}</td>)}</tr></tbody></table></div>
    <svg className="crossplot" viewBox="0 0 560 220" role="img" aria-label={'Histogram of '+table.headers[column]}>
    <path d="M45 15 V180 H540" stroke="#49615b" fill="none"/>
    {d.bins.map((b,i)=><rect key={i} x={45+i*495/d.bins.length} y={180-b.count/peak*155} width={Math.max(1,495/d.bins.length-2)} height={b.count/peak*155} fill="#176b62"><title>{fmt(b.lower)} to {fmt(b.upper)}: {b.count}</title></rect>)}
    <g fill="#354f49" fontSize="11"><text x="40" y="29" textAnchor="end">{peak}</text><text x="40" y="180" textAnchor="end">0</text><text x="45" y="195">{fmt(d.bins[0].lower)}</text><text x="540" y="195" textAnchor="end">{fmt(d.bins.at(-1)!.upper)}</text><text x="290" y="213" textAnchor="middle">{table.headers[column].slice(0,60)}</text></g></svg></>:<p>No numeric values in this column.</p>}</div>;
}
function Sanitizer({table,decimal}:{table:Table;decimal:Decimal}) {
  const [mapping,setMapping]=useState<Record<string,{column:number;unit:string}>>({});
  const [sample,setSample]=useState(-1),[preview,setPreview]=useState<Table|null>(null),[error,setError]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  function reset(){setPreview(null);setError('');setConfirmed(false);}
  function generate(){
    reset();
    const selected:Mapping[]=fields.flatMap(f=>{const m=mapping[f.key];return m&&m.column>=0?[{key:f.key,...m}]:[]});
    try{setPreview(prepareNumericSubset(table,selected,sample<0?null:sample,decimal));}catch(e){setError(String(e));}
  }
  function download(){
    if(!preview||!confirmed)return;
    const url=URL.createObjectURL(new Blob([subsetCsv(preview)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='geolab-numeric-subset.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="explorer-block"><h3>Prepare a numeric subset</h3><p>Explicitly map authorized measurements to canonical units. Only the selected numeric fields and optional generated sample IDs are exported. This is not guaranteed anonymity or a complete experiment dataset; never relabel mercury saturation as water saturation.</p>
    <label>Optional sample grouping<select value={sample} onChange={e=>{setSample(Number(e.target.value));reset();}}><option value={-1}>None</option>{table.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</select></label>
    <div className="mapping-grid">{fields.map(f=><div className="mapping-row" data-testid={`mapping-${f.key}`} key={f.key}><label>{f.label}<select aria-label={f.label} value={mapping[f.key]?.column??-1} onChange={e=>{setMapping(old=>({...old,[f.key]:{column:Number(e.target.value),unit:old[f.key]?.unit??''}}));reset();}}><option value={-1}>Do not include</option>{table.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</select></label><label>Source unit<select aria-label="Source unit" value={mapping[f.key]?.unit??''} disabled={(mapping[f.key]?.column??-1)<0} onChange={e=>{setMapping(old=>({...old,[f.key]:{column:old[f.key].column,unit:e.target.value}}));reset();}}><option value="">Select unit</option>{f.units.map(u=><option key={u[0]}>{u[0]}</option>)}</select></label></div>)}</div>
    <button type="button" onClick={generate}>Prepare local preview</button>{error&&<p role="alert">{error}</p>}
    {preview&&<><p className="notice">Check the full export before any sharing. Exact values and sample groupings can still reveal sensitive information. No data is submitted to GeoLab.</p><Preview table={preview}/>
    <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I have checked the selected fields and units and understand this is not guaranteed anonymous.</label>
    <button type="button" disabled={!confirmed} onClick={download}>Download local CSV</button></>}
  </div>;
}
export default function DataExplorer(){
  const [delimiter,setDelimiter]=useState<Delimiter>(';'),[decimal,setDecimal]=useState<Decimal>(',');
  const [workbook,setWorkbook]=useState<{sheet:string;data:unknown[][]}[]>([]),[sheetIndex,setSheetIndex]=useState(0),[headerRow,setHeaderRow]=useState(1);
  const [source,setSource]=useState(''),[table,setTable]=useState<Table|null>(null),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
  const input=useRef<HTMLInputElement>(null);
  const effectiveDecimal:Decimal=workbook.length?'.':decimal;
  const stats=useMemo(()=>table?summarize(table,effectiveDecimal):[],[table,effectiveDecimal]);
  function apply(text:string,name:string,d:Delimiter,dec:Decimal){
    setTable(null);setError('');setSource(name);setRevision(r=>r+1);
    if(d===dec){setError('Choose different field and decimal separators.');return;}
    try{setTable(parseCsv(text,d));}catch(e){setError(String(e));}
  }
  function clear(){setWorkbook([]);setSheetIndex(0);setHeaderRow(1);setTable(null);setSource('');setError('');setRevision(r=>r+1);if(input.current)input.current.value='';}
  function selectSheet(sheets:{sheet:string;data:unknown[][]}[],index:number,header:number){
    setSheetIndex(index);setHeaderRow(header);setTable(null);setError('');setRevision(r=>r+1);
    try{setTable(sheetTable(sheets[index].data,header));}catch(e){setError(String(e));}
  }
  async function open(file:File){
    clear();setBusy(true);
    try{
      if(file.size>MAX_BYTES)throw new Error('File exceeds 5 MiB.');
      if(/\.xlsx$/i.test(file.name)){
        const sheets=await readExcelFile(file);
        if(!sheets.length || sheets.length>30)throw new Error('Expected 1–30 sheets.');
        let cells=0;
        for(const s of sheets){for(const r of s.data){cells+=r.length;if(r.length>200||cells>1000000)throw new Error('Workbook exceeds column or total cell limit.');}if(s.data.length>50001)throw new Error('Sheet exceeds row limit.');}
        setSource(file.name);setWorkbook(sheets);selectSheet(sheets,0,1);
      }else if(/\.(csv|tsv)$/i.test(file.name)){
        const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());apply(text,file.name,delimiter,decimal);
      }else throw new Error('Use .xlsx, .csv or .tsv.');
    }
    catch(e){setError(String(e));}finally{setBusy(false);}
  }
  return <section className="panel" id="explorer"><p className="eyebrow">03 / DATA EXPLORER</p><h2>Explore your own data</h2><p>Open a UTF-8 CSV/TSV or XLSX locally. No account, storage service, telemetry or file upload. Limits: 5 MiB, 50,000 data rows, 200 columns, one million cells across a workbook and 30 sheets. Excel formulas are not evaluated; cached results may be stale. Use trusted files.</p>
  <div className="explorer-controls"><label>Field separator<select disabled={busy||!!workbook.length} value={delimiter} onChange={e=>{clear();setDelimiter(e.target.value as Delimiter);}}><option value=";">Semicolon (;)</option><option value=",">Comma (,)</option><option value={'\t'}>Tab</option></select></label>
  <label>Decimal separator<select disabled={busy||!!workbook.length} value={decimal} onChange={e=>{clear();setDecimal(e.target.value as Decimal);}}><option value=",">Comma (,)</option><option value=".">Dot (.)</option></select></label></div>
  <div className="explorer-controls"><label>Local data file<input ref={input} type="file" accept=".csv,.tsv,.xlsx,text/csv,text/tab-separated-values" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void open(f);}}/></label><button disabled={busy} onClick={()=>{clear();setDelimiter(';');setDecimal(',');apply(demo,'Synthetic core sample', ';', ',');}}>Try synthetic data</button><button className="secondary" disabled={busy} onClick={clear}>Clear</button></div>
  {busy&&<p role="status">Reading local file…</p>}{error&&<p role="alert">{error}</p>}
  {workbook.length>0&&<div className="explorer-controls"><label>Excel sheet<select value={sheetIndex} onChange={e=>selectSheet(workbook,Number(e.target.value),1)}>{workbook.map((s,i)=><option key={i} value={i}>{s.sheet}</option>)}</select></label><label>Header row (1-based)<input type="number" min="1" max={Math.max(1,workbook[sheetIndex].data.length-1)} value={headerRow} onChange={e=>selectSheet(workbook,sheetIndex,Number(e.target.value))}/></label><p className="note">Native Excel numbers use a decimal dot; comma-decimal text remains text. Percent formatting is not a unit declaration.</p></div>}
  {table&&<div key={revision}><div className="explorer-block"><h3>{source}</h3><p>{table.rows.length} rows · {table.headers.length} columns · {stats.reduce((a,s)=>a+s.missing,0)} empty cells</p><Preview table={table}/></div>
  <div className="explorer-block"><h3>Column quality & descriptive statistics</h3><p className="note">Non-numeric counts are informational for text columns. Only empty strings count as missing. Units are not inferred.</p><div className="table-scroll" tabIndex={0}><table><thead><tr>{['Column','Empty','Numeric','Other','Min','Mean','Max'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{stats.map(s=><tr key={s.name}><th>{s.name}</th><td>{s.missing}</td><td>{s.numeric}</td><td>{s.nonnumeric}</td><td>{fmt(s.min)}</td><td>{fmt(s.mean)}</td><td>{fmt(s.max)}</td></tr>)}</tbody></table></div></div>
  <Distribution table={table} decimal={effectiveDecimal}/><Crossplot table={table} decimal={effectiveDecimal}/><Sanitizer table={table} decimal={effectiveDecimal}/></div>}</section>;
}
