import type {QualityCode} from '../../../src/geolab/petrophysics/capillary_quality.ts';
import type {Row} from './databaseQuery.ts';
import type {QueryInput} from './scientificQuery.ts';
export {auditCurves} from '../../../src/geolab/petrophysics/capillary_quality.ts';
export type {QualityIssue,QualityReport} from '../../../src/geolab/petrophysics/capillary_quality.ts';

/** English text of every rule code. The rules themselves belong to Core. */
export const qualityChecks:Record<QualityCode,string> = {
  missingIdentity: 'Missing experiment or step identity',
  missingPair: 'Pressure or saturation is missing',
  ambiguousPair: 'Multiple measurements for an axis at the same step',
  invalidStepOrder: 'Inconsistent acquisition step index',
  invalidValue: 'Non-finite measurement',
  unexpectedUnit: 'Expected pressure in Pa and saturation as a fraction',
  saturationRange: 'Saturation outside 0–1',
  conditionMismatch: 'The pressure and saturation have different conditions',
  excludedQuality: 'Source quality excludes this measurement',
  multipleSeries: 'Multiple series require explicit selection',
  insufficientPairs: 'Fewer than two usable pairs in this segment',
  reversedSaturation: 'Mercury saturation decreases as injection pressure increases',
  stepOrder: 'Step order contradicts the branch. The index may follow source rows, not the test',
  doubleReading: 'Two curves may be the same measurement read twice. This is not a repeat test',
};

// Keep incomplete experiments so the audit can report missing axes.
export function capillaryInput(input:QueryInput):QueryInput {
  const ids=new Set(input.results.flatMap(row=>typeof row.experiment_id==='string'&&
    (row.property_code==='capillary_pressure'||row.property_code==='saturation'&&row.method_code==='micp')
    ?[row.experiment_id]:[]));
  const inExperiment=(row:Row)=>typeof row.experiment_id==='string'&&ids.has(row.experiment_id);
  const experiments=input.experiments.filter(inExperiment);
  const sampleIds=new Set(experiments.map(row=>row.sample_id));
  return {
    samples:input.samples.filter(row=>sampleIds.has(row.sample_id)),
    experiments,
    results:input.results.filter(row=>(row.property_code==='capillary_pressure'||row.property_code==='saturation')&&
      (inExperiment(row)||row.property_code==='capillary_pressure'||row.method_code==='micp')),
    conditions:input.conditions.filter(inExperiment),
    fluids:input.fluids.filter(inExperiment),
  };
}
