import {useState} from 'react';
import {Preview} from './ExplorerCharts';
import {useTranslation} from './i18n';
import type {RecordSection} from './objects/objectTree';
import type {PublicSource} from './publicData';

const pageSize=20;

/** Source records of one table of a published dataset. */
export default function RecordBrowser({source,section}:{source:PublicSource;section:RecordSection}){
  const t=useTranslation();
  const [page,setPage]=useState(0);
  const records=source.data[section],first=page*pageSize;
  const headers=Object.keys(records[0]??{});
  const rows=records.slice(first,first+pageSize).map(row=>headers.map(header=>String(row[header]??'')));
  return <section aria-labelledby="record-browser-heading">
    <div className="workspace-heading">
      <h2 id="record-browser-heading">{source.name} · {t(section)}</h2><span className="dataset-origin public">{t('Public')}</span>
    </div>
    {!records.length?<p role="status">{t('No records in this table.')}</p>:<>
      <Preview table={{headers:headers.map(header=>t(header.replaceAll('_',' '))),rows}} rowCount={records.length}/>
      <div className="explorer-controls">
        <button type="button" className="secondary" disabled={page===0} onClick={()=>setPage(page-1)}>{t('Previous page')}</button>
        <span role="status">{t('Rows ')}{first+1}–{first+rows.length}{t(' of ')}{records.length}</span>
        <button type="button" className="secondary" disabled={first+rows.length>=records.length} onClick={()=>setPage(page+1)}>{t('Next page')}</button>
      </div>
    </>}
  </section>;
}
