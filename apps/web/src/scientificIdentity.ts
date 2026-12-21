import {entityRef,releaseSourceRef,releaseMeasurementRef} from '../../../src/geolab/identity.ts';
import type {Row} from './databaseQuery';

export const releaseScope = (row:Row) => typeof row.dataset_id==='string'&&row.dataset_id&&typeof row.version==='string'&&row.version
  ?releaseSourceRef(row.dataset_id,row.version):null;
export function scopedIdentity(row:Row,field:string) {
  const scope=releaseScope(row);
  return JSON.stringify([scope,row[field]??null]);
}
export function sampleIdentity(row:Row):string {
  if(typeof row.sample_ref==='string')return row.sample_ref;
  const scope=releaseScope(row),sample=String(row.sample_id??'');
  return scope&&sample?entityRef('sample',scope,[sample]):scopedIdentity(row,'sample_id');
}
export function measurementIdentity(row:Row):string|null {
  if(typeof row.measurement_ref==='string')return row.measurement_ref;
  const scope=releaseScope(row);
  if(!scope||[row.experiment_id,row.series_id,row.step_id].some(value=>typeof value!=='string'||!value.trim())||typeof row.replicate_index!=='number'||!Number.isSafeInteger(row.replicate_index)||row.replicate_index<0)return null;
  return releaseMeasurementRef(scope,String(row.experiment_id),String(row.series_id),String(row.step_id),row.replicate_index);
}

export function validateReleaseIdentity(data:{samples:Row[];experiments:Row[];results:Row[]}) {
  const samples=new Set<string>(),experiments=new Map<string,string>(),measurements=new Set<string>();
  for(const sample of data.samples){
    const id=sampleIdentity(sample);
    if(!releaseScope(sample)||!sample.sample_id||samples.has(id))throw new Error('Duplicate or missing sample identity. Reload query data.');
    samples.add(id);
  }
  for(const experiment of data.experiments){
    const id=scopedIdentity(experiment,'experiment_id'),sample=sampleIdentity(experiment);
    if(!releaseScope(experiment)||!experiment.experiment_id||!samples.has(sample)||experiments.has(id))throw new Error('Invalid experiment or sample identity.');
    experiments.set(id,sample);
  }
  for(const observation of data.results){
    const id=measurementIdentity(observation);
    if(!id||measurements.has(id)||experiments.get(scopedIdentity(observation,'experiment_id'))!==sampleIdentity(observation))throw new Error('Invalid or duplicate measurement identity.');
    measurements.add(id);
  }
}
