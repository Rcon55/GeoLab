import type {Row} from './databaseQuery.ts';
import type {QueryInput} from './scientificQuery.ts';

export const qualityChecks = {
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
} as const;

type Check = keyof typeof qualityChecks;
type Severity = 'error' | 'warning';
type Issue = {check:Check;severity:Severity;experiment:string;step:string|null;sourceLocators:string[]};
type Pair = {pressure:Row; saturation:Row; pressureValue:number; saturationValue:number; index:number};
export type CapillaryQualityReport = {
  segments:number; checkedSteps:number; usablePairs:number; errors:number; warnings:number;
  monotonicComparisons:number; issues:Issue[];
};

function append<T>(map:Map<string,T[]>,key:string,value:T) {
  const group=map.get(key);
  if(group)group.push(value);
  else map.set(key,[value]);
}

// The input uses normalized observations. The report preserves original cell
// locators and never edits, averages or fills measurements.
export function auditCapillaryData(input:Pick<QueryInput,'results'>):CapillaryQualityReport {
  const segments=new Map<string,Row[]>();
  const report:CapillaryQualityReport={
    segments:0,checkedSteps:0,usablePairs:0,errors:0,warnings:0,monotonicComparisons:0,issues:[],
  };
  function flag(check:Check,severity:Severity,rows:Row[],step:string|null) {
    const locators=rows.flatMap(row=>typeof row.source_locator==='string'?[row.source_locator]:[]);
    report.issues.push({check,severity,experiment:String(rows[0]?.experiment_id??''),step,
      sourceLocators:[...new Set(locators)]});
    if(severity==='error')report.errors++;
    else report.warnings++;
  }

  for(const row of input.results) {
    if(row.property_code!=='capillary_pressure'&&row.property_code!=='saturation')continue;
    if(typeof row.experiment_id!=='string'||!row.experiment_id.trim()||
        typeof row.step_id!=='string'||!row.step_id.trim()) {
      flag('missingIdentity','error',[row],null);
      continue;
    }
    const segment=JSON.stringify([row.dataset_id,row.version,row.sample_id,row.experiment_id,
      row.branch??null,row.cycle_index??null,row.replicate_index??null]);
    append(segments,segment,row);
  }
  report.segments=segments.size;

  for(const rows of segments.values()) {
    const steps=new Map<string,Row[]>();
    const stepsByIndex=new Map<string,string[]>();
    const pairs:Pair[]=[];
    const pressureSeries=new Set<Row['series_id']>();
    const saturationSeries=new Set<Row['series_id']>();
    for(const row of rows) {
      append(steps,String(row.step_id),row);
      (row.property_code==='capillary_pressure'?pressureSeries:saturationSeries).add(row.series_id);
    }
    if(pressureSeries.size>1||saturationSeries.size>1)flag('multipleSeries','warning',[rows[0]],null);
    for(const [step,group] of steps)append(stepsByIndex,String(group[0].step_index),step);
    for(const [step,group] of steps) {
      report.checkedSteps++;
      let valid=true;
      const index=group[0].step_index;
      if(typeof index!=='number'||!Number.isSafeInteger(index)||index<0||
          group.some(row=>row.step_index!==index)||stepsByIndex.get(String(index))!.length>1) {
        flag('invalidStepOrder','error',group,step);
        valid=false;
      }

      for(const row of group) {
        const saturation=row.property_code==='saturation';
        if(row.unit_code!==(saturation?'1':'Pa')) {
          flag('unexpectedUnit','error',[row],step);
          valid=false;
        }
        if(typeof row.value!=='number'||!Number.isFinite(row.value)) {
          flag('invalidValue','error',[row],step);
          valid=false;
        } else if(saturation&&(row.value<0||row.value>1)) {
          flag('saturationRange','error',[row],step);
          valid=false;
        }
      }

      const pressure=group.filter(row=>row.property_code==='capillary_pressure');
      const saturation=group.filter(row=>row.property_code==='saturation');
      if(pressure.length>1||saturation.length>1)flag('ambiguousPair','error',group,step);
      if(!pressure.length||!saturation.length)flag('missingPair','warning',group,step);
      if(!valid||pressure.length!==1||saturation.length!==1)continue;
      if((pressure[0].effective_condition_set_id??null)!==(saturation[0].effective_condition_set_id??null)) {
        flag('conditionMismatch','error',group,step);
        continue;
      }
      if(group.some(row=>row.quality_flag!=='accepted'&&row.quality_flag!=='unreviewed')) {
        flag('excludedQuality','warning',group,step);
        continue;
      }
      pairs.push({pressure:pressure[0],saturation:saturation[0],pressureValue:Number(pressure[0].value),
        saturationValue:Number(saturation[0].value),index:Number(index)});
    }
    report.usablePairs+=pairs.length;
    if(pairs.length<2)flag('insufficientPairs','warning',[rows[0]],null);
    pairs.sort((a,b)=>a.index-b.index);
    for(let i=1;i<pairs.length;i++) {
      const previous=pairs[i-1],current=pairs[i];
      const condition=current.pressure.effective_condition_set_id;
      if(current.index!==previous.index+1||current.pressureValue<=previous.pressureValue||
          typeof condition!=='string'||!condition.trim()||condition!==previous.pressure.effective_condition_set_id||
          [previous,current].some(pair=>pair.saturation.phase!=='mercury'||
            pair.saturation.method_code!=='micp'||pair.pressure.method_code!=='micp'||
            pair.pressure.branch!=='drainage'||pair.saturation.series_id!==current.saturation.series_id||
            pair.pressure.series_id!==current.pressure.series_id))continue;
      report.monotonicComparisons++;
      if(previous.saturationValue-current.saturationValue>1e-10) {
        flag('reversedSaturation','warning',[previous.saturation,current.saturation],String(current.saturation.step_id));
      }
    }
  }
  return report;
}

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
