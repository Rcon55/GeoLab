import {useMemo,useState} from 'react';
import type {MouseEvent} from 'react';
import CurvePlot from './CurvePlot';
import CapillaryQuality from './CapillaryQualityPanel';
import HydrostaticCalculator from './HydrostaticCalculator';
import {capillaryInput} from './capillaryQuality';
import {useTranslation} from './i18n';
import type {PublicSource} from './publicData';
import type {QueryInput} from './scientificQuery';

function CurveWorkflow({data}:{data:QueryInput}){
  const t=useTranslation();
  const [checked,setChecked]=useState(false);
  const [stage,setStage]=useState<'quality'|'curves'>('quality');
  return <>
    <div className="db-tabs" role="group" aria-label={t('Capillary workflow')}>
      <button type="button" aria-pressed={stage==='quality'} onClick={()=>setStage('quality')}>
        {t('Capillary quality check')}
      </button>
      <button type="button" aria-pressed={stage==='curves'} disabled={!checked} onClick={()=>setStage('curves')}>
        {t('Review curves')}
      </button>
    </div>
    <div hidden={stage!=='quality'}>
      <CapillaryQuality data={data} onComplete={()=>setChecked(true)}/>
    </div>
    {stage==='curves'&&<CurvePlot data={data}/>}
  </>;
}

export default function CapillaryLab({datasets,openImport}:{
  datasets:PublicSource[];
  openImport:(event:MouseEvent<HTMLAnchorElement>)=>void;
}){
  const t=useTranslation();
  const [selectedId,setSelectedId]=useState('');
  const source=datasets.find(dataset=>dataset.id===selectedId);
  const data=useMemo(()=>source?capillaryInput(source.data):null,[source]);
  return <><section className="panel" aria-labelledby="capillary-lab-heading">
    <h2 id="capillary-lab-heading">{t('Capillary Lab')}</h2>
    {datasets.length ? <div className="explorer-controls">
      <label>{t('Capillary dataset')}
        <select value={source?.id??''} onChange={event=>setSelectedId(event.target.value)}>
          <option value="">{t('Choose dataset')}</option>
          {datasets.map(dataset=><option key={dataset.id} value={dataset.id}>{dataset.name}</option>)}
        </select>
      </label>
    </div> : <p><a href="/import" onClick={openImport}>{t('Load a public dataset in Import')}</a></p>}
    {data&&(data.results.length?<CurveWorkflow key={source?.id} data={data}/>:
      <p role="status">{t('No capillary observations in this dataset.')}</p>)}
  </section><HydrostaticCalculator/></>;
}
