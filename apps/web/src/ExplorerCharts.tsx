import { useMemo, useState } from 'react';
import { fields, prepareNumericSubset, subsetCsv, distribution } from './data';
import type { Decimal, Mapping, Table } from './data';
import { HistogramChart } from './visualization/charts';
import { selectRows } from './visualization/model';
import Crossplot from './visualization/Crossplot';

const fmt = (n: number|null) => n===null ? '—' : Number(n.toPrecision(6)).toString();
export function Preview({table,limit=20,rowCount=table.rows.length}:{table:Table;limit?:number;rowCount?:number}) {
  return <div className="table-scroll" tabIndex={0}><table><thead><tr>{table.headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>
    {table.rows.slice(0,limit).map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c || '—'}</td>)}</tr>)}</tbody></table>
    <p className="note">Showing {Math.min(limit,table.rows.length)} of {rowCount} data rows.</p></div>;
}
export function Distribution({table,decimal,selected}:{table:Table;decimal:Decimal;selected:number[]|null}) {
  const [column,setColumn]=useState(0),[bins,setBins]=useState(20);
  const [linked,setLinked]=useState(true);
  const scope=useMemo(()=>selectRows(table,linked?selected:null),[table,linked,selected]);
  const d=useMemo(()=>distribution(scope,column,decimal,bins),[scope,column,decimal,bins]);
  return <div className="explorer-block"><h3>Distribution</h3><div className="explorer-controls">
    <label>Distribution column<select value={column} onChange={e=>setColumn(Number(e.target.value))}>{table.headers.map((h,i)=><option key={i} value={i}>{h}</option>)}</select></label>
    <label>Histogram bins<select value={bins} onChange={e=>setBins(Number(e.target.value))}>{[10,20,30,50].map(n=><option key={n}>{n}</option>)}</select></label><label className="check"><input type="checkbox" checked={linked} onChange={e=>setLinked(e.target.checked)}/> Follow crossplot selection</label></div>
    <p className="note" data-testid="distribution-scope">{linked&&selected!==null?`Selected rows: ${scope.rows.length}`:`All rows: ${scope.rows.length}`}</p><p className="note">{d.count} finite numeric values · {scope.rows.length-d.count} excluded · source units. Quantiles use linear interpolation (type 7).</p>
    {d.count ? <><div className="table-scroll"><table><thead><tr>{['P05','P25','Median','P75','P95'].map(q=><th key={q}>{q}</th>)}</tr></thead><tbody><tr>{d.quantiles.map((q,i)=><td key={i}>{fmt(q)}</td>)}</tr></tbody></table></div>
    <HistogramChart bins={d.bins} label={table.headers[column]}/></>:<p>No numeric values in this column.</p>}</div>;
}
export function Sanitizer({table,decimal}:{table:Table;decimal:Decimal}) {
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
export function LinkedCharts({table,decimal,initialLogY=false,overlay}:{table:Table;decimal:Decimal;initialLogY?:boolean;overlay?:ReadonlyMap<string,string>}){
  const [selection,setSelection]=useState<{table:Table;rows:number[]|null}>();
  const selected=selection?.table===table?selection.rows:null;
  const subset=useMemo(()=>selectRows(table,selected),[table,selected]);
  return <><Crossplot table={table} decimal={decimal} selected={selected} setSelected={rows=>setSelection({table,rows})} overlay={overlay} initialLogY={initialLogY}/>
  <Distribution table={table} decimal={decimal} selected={selected}/>
  {selected!==null&&<div className="explorer-block"><h3>Selected source rows</h3><p>{subset.rows.length} of {table.rows.length} rows. Selection does not change the original data or numeric export.</p><Preview table={subset}/></div>}</>;
}
