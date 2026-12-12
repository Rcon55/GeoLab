import {useTranslation} from "./i18n";
import {useState} from 'react';
import {Preview} from './ExplorerCharts';
import type {TableSource} from './explorerData';
import type {PublicSource} from './publicData';
import type {QueryInput} from './scientificQuery';

const sections: (keyof QueryInput)[] = ['samples', 'experiments', 'results', 'conditions', 'fluids'];
const pageSize = 20;

export default function AvailableDataBrowser({datasets,publicDatasets}:{
  datasets:TableSource[];
  publicDatasets:PublicSource[];
}) {
 const t=useTranslation();
  const [id,setId]=useState('');
  const [section,setSection]=useState<keyof QueryInput>('samples');
  const [page,setPage]=useState(0);
  const publicSource=publicDatasets.find(source=>source.id===id);
  const localSource=datasets.find(source=>source.id===id);
  const publicRows=publicSource?.data[section];
  const count=publicRows?.length??localSource?.table.rows.length??0;
  const currentPage=Math.min(page,Math.max(0,Math.ceil(count/pageSize)-1));
  const first=currentPage*pageSize;
  const headers=localSource?.table.headers??Object.keys(publicRows?.[0]??{});
  const rows=localSource?.table.rows.slice(first,first+pageSize) ??
    publicRows?.slice(first,first+pageSize).map(row=>headers.map(header=>String(row[header]??'')))??[];
  return <section className="panel" id="available-data-browser">
    <h2>{t("Available datasets")}</h2>
    {!publicDatasets.length&&!datasets.length?
      <p>{t("Load a public dataset or a local table in ")}<a href="/import">{t("Import")}</a>.</p>:
      <div className="explorer-controls">
        <label>{t("Available dataset")}<select value={publicSource||localSource?id:''} onChange={e=>{setId(e.target.value);setPage(0);}}>
          <option value="">{t("Choose dataset")}</option>
          {publicDatasets.map(source=><option key={source.id} value={source.id}>{source.name}{t(" (Public)")}</option>)}
          {datasets.map(source=><option key={source.id} value={source.id}>{source.name}{t(" (Local)")}</option>)}
        </select></label>
        {publicSource&&<><span className="dataset-origin public">{t("Public")}</span>
          <label>{t("Table")}<select value={section} onChange={e=>{
            const next=sections.find(value=>value===e.target.value);
            if(next){setSection(next);setPage(0);}
          }}>{sections.map(value=><option key={value} value={value}>{t(value)}</option>)}</select></label>
        </>}
        {localSource&&<span className="dataset-origin">{t("Local")}</span>}
      </div>}
    {(publicSource||localSource)&&(!count?<p role="status">{t("No records in this table.")}</p>:<>
      <Preview table={{headers:publicSource?headers.map(header=>t(header.replaceAll('_',' '))):headers,rows}} rowCount={count}/>
      <div className="explorer-controls">
        <button type="button" className="secondary" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>{t("Previous page")}</button>
        <span role="status">{t("Rows ")}{first+1}–{first+rows.length}{t(" of ")}{count}</span>
        <button type="button" className="secondary" disabled={first+rows.length>=count} onClick={()=>setPage(currentPage+1)}>{t("Next page")}</button>
      </div>
    </>)}
  </section>;
}
