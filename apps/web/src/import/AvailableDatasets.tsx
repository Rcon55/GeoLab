import {useState} from 'react';
import {countLabel,useLanguage} from '../i18n';
import {Sanitizer} from '../ExplorerCharts';
import ImportUnits from '../ImportUnits';
import type {TableSource,UnitMappings} from '../explorerData';
import type {PublicSource} from '../publicData';

export default function AvailableDatasets({datasets,publicDatasets,draftId,updateUnits,remove,openAnalysis}:{
  datasets:TableSource[];publicDatasets:PublicSource[];draftId?:string;
  updateUnits:(id:string,units:UnitMappings)=>void;remove:(id:string)=>void;openAnalysis:(id:string,name:string)=>void;
}){
  const {t,language}=useLanguage();
  const [subset,setSubset]=useState('');
  if(!datasets.length&&!publicDatasets.length)return null;
  const actions=(id:string,name:string)=><>
    <button type="button" className="secondary" onClick={()=>openAnalysis(id,name)}>{t('Explore ')}{name}</button>
    <button type="button" className="secondary" aria-label={t('Remove ')+name} onClick={()=>remove(id)}>{t('Remove')}</button>
  </>;
  return <div className="explorer-block"><h3>{t('Available datasets')}</h3>
    {publicDatasets.map(({id,name,data})=><div className="explorer-controls" key={id}>
      <strong>{name}</strong><span className="dataset-origin public">{t('Public')}</span>
      <span>{data.results.length} {countLabel(language,'results',data.results.length)}</span>{actions(id,name)}
    </div>)}
    {datasets.map(({id,name,table,decimal,units})=><div key={id}>
      <div className="explorer-controls">
        <strong>{name}</strong><span className="dataset-origin">{t('Local')}</span>
        <span>{table.rows.length} {countLabel(language,'rows',table.rows.length)}</span>{actions(id,name)}
        <button type="button" className="secondary" aria-expanded={subset===id} onClick={()=>setSubset(subset===id?'':id)}>{t('Prepare a numeric subset')}</button>
        {id!==draftId&&<ImportUnits headers={table.headers} units={units??{}} update={next=>updateUnits(id,next)}/>}
      </div>
      {subset===id&&<Sanitizer table={table} decimal={decimal}/>}
    </div>)}
  </div>;
}
