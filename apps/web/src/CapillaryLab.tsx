import {useMemo,useState} from 'react';
import type {MouseEvent} from 'react';
import CurvePlot from './CurvePlot';
import {useTranslation} from './i18n';
import type {PublicSource} from './publicData';
import type {QueryInput} from './scientificQuery';

function capillaryInput(input:QueryInput):QueryInput {
  const pressure = new Set<string>();
  const saturation = new Set<string>();
  for (const result of input.results) {
    if(typeof result.experiment_id!=='string')continue;
    if(result.property_code==='capillary_pressure')pressure.add(result.experiment_id);
    if(result.property_code==='saturation')saturation.add(result.experiment_id);
  }
  const experiments=new Set([...pressure].filter(id=>saturation.has(id)));
  const inExperiment=(row:QueryInput['results'][number])=>
    typeof row.experiment_id==='string'&&experiments.has(row.experiment_id);
  const runs=input.experiments.filter(inExperiment);
  const samples=new Set(runs.map(experiment=>experiment.sample_id));
  return {
    samples:input.samples.filter(sample=>samples.has(sample.sample_id)),
    experiments:runs,
    results:input.results.filter(row=>inExperiment(row)&&
      (row.property_code==='capillary_pressure'||row.property_code==='saturation')),
    conditions:input.conditions.filter(inExperiment),
    fluids:input.fluids.filter(inExperiment),
  };
}

export default function CapillaryLab({datasets,openImport}:{
  datasets:PublicSource[];
  openImport:(event:MouseEvent<HTMLAnchorElement>)=>void;
}){
  const t=useTranslation();
  const [selectedId,setSelectedId]=useState('');
  const source=datasets.find(dataset=>dataset.id===selectedId);
  const data=useMemo(()=>source?capillaryInput(source.data):null,[source]);
  return <section className="panel" aria-labelledby="capillary-lab-heading">
    <h2 id="capillary-lab-heading">{t('Capillary Lab')}</h2>
    {datasets.length ? <div className="explorer-controls">
      <label>{t('Capillary dataset')}
        <select value={source?.id??''} onChange={event=>setSelectedId(event.target.value)}>
          <option value="">{t('Choose dataset')}</option>
          {datasets.map(dataset=><option key={dataset.id} value={dataset.id}>{dataset.name}</option>)}
        </select>
      </label>
    </div> : <p><a href="/import" onClick={openImport}>{t('Load a public dataset in Import')}</a></p>}
    {data&&(data.results.length?<CurvePlot key={source?.id} data={data}/>:
      <p role="status">{t('No capillary pressure and saturation experiments in this dataset.')}</p>)}
  </section>;
}
