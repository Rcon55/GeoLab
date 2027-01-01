// Studio implementation of capillary_quality.py. Change both and check them against
// tests/fixtures/s05_curves.json. The audit never edits, fills, averages or excludes measurements.
import {releaseMeasurementRef,releaseSourceRef} from '../identity.ts';

export const RULES_VERSION='geolab-capillary-quality-v1';
// Rounding allowed when one test was read from two source files, as a saturation fraction.
export const DOUBLE_READING_TOLERANCE=.0011;
export const DOUBLE_READING_STEPS=5;
const SAME_PRESSURE=1e-6;

export type QualityRow=Readonly<Record<string,unknown>>;
export type QualityCode='missingIdentity'|'missingPair'|'ambiguousPair'|'invalidStepOrder'|'invalidValue'|
  'unexpectedUnit'|'saturationRange'|'conditionMismatch'|'excludedQuality'|'multipleSeries'|
  'insufficientPairs'|'reversedSaturation'|'stepOrder'|'doubleReading';
export type QualityIssue={
  code:QualityCode;severity:'error'|'warning';segment:string|null;experiment:string;step:string|null;
  measurements:string[];sourceLocators:string[];
  /** The other curve and the number of shared steps of a suspected double reading. */
  related:string|null;matched:number;
};
export type QualityReport={
  rules:string;segments:number;checkedSteps:number;usablePairs:number;errors:number;warnings:number;
  monotonicComparisons:number;issues:QualityIssue[];
};
type Pair={pressure:QualityRow;saturation:QualityRow;p:number;s:number;index:number};
type Point=readonly [pressure:number,saturation:number];
type Flag=(code:QualityCode,severity:QualityIssue['severity'],rows:QualityRow[],step:string|null,
  segment:string|null,related?:string,matched?:number)=>void;

const present=(value:unknown):value is string=>typeof value==='string'&&!!value.trim();
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);

function measurementRef(row:QualityRow):string|null {
  if(present(row.measurement_ref))return row.measurement_ref;
  try {
    return releaseMeasurementRef(releaseSourceRef(row.dataset_id as string,row.version as string),
      row.experiment_id as string,row.series_id as string,row.step_id as string,row.replicate_index as number);
  } catch {return null;}
}

/** Identifies one curve segment within its release or local revision. */
export const segmentKey=(row:QualityRow)=>JSON.stringify([row.dataset_id,row.version,row.sample_id,
  row.experiment_id,row.branch,row.cycle_index,row.replicate_index].map(value=>value??null));

function append<K,T>(map:Map<K,T[]>,key:K,value:T) {
  const group=map.get(key);
  if(group)group.push(value);
  else map.set(key,[value]);
}

/** Reports issues of observations with pressure in Pa and saturation as a fraction. */
export function auditCurves(rows:Iterable<QualityRow>):QualityReport {
  const segments=new Map<string,QualityRow[]>();
  const report:QualityReport={rules:RULES_VERSION,segments:0,checkedSteps:0,usablePairs:0,
    errors:0,warnings:0,monotonicComparisons:0,issues:[]};
  const flag:Flag=(code,severity,group,step,segment,related,matched=0)=>{
    report.issues.push({code,severity,segment,experiment:String(group[0].experiment_id??''),step,
      measurements:[...new Set(group.flatMap(row=>measurementRef(row)??[]))],
      sourceLocators:[...new Set(group.flatMap(row=>typeof row.source_locator==='string'?[row.source_locator]:[]))],
      related:related??null,matched});
    if(severity==='error')report.errors++;
    else report.warnings++;
  };

  for(const row of rows) {
    if(row.property_code!=='capillary_pressure'&&row.property_code!=='saturation')continue;
    if(!present(row.experiment_id)||!present(row.step_id)) {
      flag('missingIdentity','error',[row],null,null);
      continue;
    }
    append(segments,segmentKey(row),row);
  }
  report.segments=segments.size;

  const samples=new Map<string,{segment:string;pairs:Pair[]}[]>();
  for(const [segment,group] of segments) {
    const pairs=checkSteps(segment,group,report,flag);
    report.usablePairs+=pairs.length;
    if(pairs.length<2)flag('insufficientPairs','warning',[group[0]],null,segment);
    pairs.sort((a,b)=>a.index-b.index);
    checkMercuryDirection(segment,pairs,report,flag);
    checkStepOrder(segment,pairs,flag);
    if(!pairs.length)continue;
    const {dataset_id,version,sample_id}=pairs[0].pressure;
    append(samples,JSON.stringify([dataset_id,version,sample_id]),{segment,pairs});
  }
  for(const curves of samples.values())checkDoubleReading(curves,flag);
  return report;
}

/** Returns the pairs that pass the base rules. */
function checkSteps(segment:string,rows:QualityRow[],report:QualityReport,flag:Flag):Pair[] {
  const steps=new Map<string,QualityRow[]>(),stepsByIndex=new Map<unknown,number>();
  const pressureSeries=new Set<unknown>(),saturationSeries=new Set<unknown>();
  for(const row of rows) {
    append(steps,String(row.step_id),row);
    (row.property_code==='capillary_pressure'?pressureSeries:saturationSeries).add(row.series_id);
  }
  if(pressureSeries.size>1||saturationSeries.size>1)flag('multipleSeries','warning',[rows[0]],null,segment);
  for(const [{step_index}] of steps.values())stepsByIndex.set(step_index,(stepsByIndex.get(step_index)??0)+1);

  const pairs:Pair[]=[];
  for(const [step,group] of steps) {
    report.checkedSteps++;
    let valid=true;
    const index=group[0].step_index;
    if(!Number.isSafeInteger(index)||Number(index)<0||group.some(row=>row.step_index!==index)||
        stepsByIndex.get(index)!>1) {
      flag('invalidStepOrder','error',group,step,segment);
      valid=false;
    }
    for(const row of group) {
      const saturation=row.property_code==='saturation';
      if(row.unit_code!==(saturation?'1':'Pa')) {
        flag('unexpectedUnit','error',[row],step,segment);
        valid=false;
      }
      if(!finite(row.value)) {
        flag('invalidValue','error',[row],step,segment);
        valid=false;
      } else if(saturation&&(row.value<0||row.value>1)) {
        flag('saturationRange','error',[row],step,segment);
        valid=false;
      }
    }

    const pressure=group.filter(row=>row.property_code==='capillary_pressure');
    const saturation=group.filter(row=>row.property_code==='saturation');
    if(pressure.length>1||saturation.length>1)flag('ambiguousPair','error',group,step,segment);
    if(!pressure.length||!saturation.length)flag('missingPair','warning',group,step,segment);
    if(!valid||pressure.length!==1||saturation.length!==1)continue;
    if((pressure[0].effective_condition_set_id??null)!==(saturation[0].effective_condition_set_id??null)) {
      flag('conditionMismatch','error',group,step,segment);
      continue;
    }
    if(group.some(row=>row.quality_flag!=='accepted'&&row.quality_flag!=='unreviewed')) {
      flag('excludedQuality','warning',group,step,segment);
      continue;
    }
    pairs.push({pressure:pressure[0],saturation:saturation[0],p:Number(pressure[0].value),
      s:Number(saturation[0].value),index:Number(index)});
  }
  return pairs;
}

function checkMercuryDirection(segment:string,pairs:Pair[],report:QualityReport,flag:Flag) {
  for(let i=1;i<pairs.length;i++) {
    const previous=pairs[i-1],current=pairs[i],condition=current.pressure.effective_condition_set_id;
    if(current.index!==previous.index+1||current.p<=previous.p||
        !present(condition)||condition!==previous.pressure.effective_condition_set_id||
        [previous,current].some(pair=>pair.saturation.phase!=='mercury'||
          pair.saturation.method_code!=='micp'||pair.pressure.method_code!=='micp'||
          pair.pressure.branch!=='drainage')||
        previous.saturation.series_id!==current.saturation.series_id||
        previous.pressure.series_id!==current.pressure.series_id)continue;
    report.monotonicComparisons++;
    if(previous.s-current.s>1e-10)
      flag('reversedSaturation','warning',[previous.saturation,current.saturation],String(current.saturation.step_id),segment);
  }
}

/** Pressure from nonwetting to wetting phase rises in drainage and falls in imbibition. */
function checkStepOrder(segment:string,pairs:Pair[],flag:Flag) {
  for(let i=1;i<pairs.length;i++) {
    const previous=pairs[i-1],current=pairs[i],branch=current.pressure.branch;
    const direction=branch==='drainage'?1:branch==='imbibition'?-1:0;
    if(!direction||previous.pressure.series_id!==current.pressure.series_id||
        [previous,current].some(({pressure})=>pressure.method_code!=='micp'&&
          pressure.pressure_convention!=='nonwetting_minus_wetting'))continue;
    const noise=1e-9*Math.max(Math.abs(previous.p),Math.abs(current.p));
    if((current.p-previous.p)*direction< -noise) {
      flag('stepOrder','warning',[previous.pressure,current.pressure],String(current.pressure.step_id),segment);
      return;
    }
  }
}

const samePressure=(a:number,b:number)=>Math.abs(a-b)<=SAME_PRESSURE*Math.max(Math.abs(a),Math.abs(b));

/** Keeps pressures observed once. A repeated pressure has no single saturation to compare. */
function oncePerPressure(pairs:Pair[]):Point[] {
  const points=pairs.map(({p,s}):Point=>[p,s]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  return points.filter(([p],i)=>!(i&&samePressure(points[i-1][0],p))&&
    !(i+1<points.length&&samePressure(p,points[i+1][0])));
}

/** Counts shared pressures, or returns 0 when the curves are not one repeated reading. */
function matchedSteps(a:Point[],b:Point[]):number {
  const shared:number[]=[],tolerance=DOUBLE_READING_TOLERANCE+1e-12;
  for(let i=0,j=0;i<a.length&&j<b.length;) {
    if(samePressure(a[i][0],b[j][0])) {
      if(Math.abs(a[i][1]-b[j][1])>tolerance)return 0;
      shared.push(a[i][1]);i++;j++;
    } else if(a[i][0]<b[j][0])i++;
    else j++;
  }
  let distinct=0,last=-Infinity;
  for(const value of shared.sort((x,y)=>x-y))if(value-last>tolerance){distinct++;last=value;}
  return distinct>=DOUBLE_READING_STEPS?shared.length:0;
}

function comparable(a:Pair,b:Pair) {
  if((['method_code','phase','saturation_basis'] as const).some(name=>
    (a.saturation[name]??null)!==(b.saturation[name]??null)))return false;
  // Different recorded branches or cycles are different parts of a test, even if they overlap.
  const unknown=(value:unknown)=>value==null||value===''||value==='unknown';
  return (['branch','cycle_index'] as const).every(name=>unknown(a.pressure[name])||unknown(b.pressure[name])||
    a.pressure[name]===b.pressure[name]);
}

function checkDoubleReading(curves:{segment:string;pairs:Pair[]}[],flag:Flag) {
  const points=curves.map(({pairs})=>oncePerPressure(pairs));
  curves.forEach(({segment,pairs},i)=>{
    for(let j=i+1;j<curves.length;j++) {
      const other=curves[j];
      if(!comparable(pairs[0],other.pairs[0]))continue;
      const matched=matchedSteps(points[i],points[j]);
      if(matched)flag('doubleReading','warning',[pairs[0].pressure,other.pairs[0].pressure],null,
        segment,other.segment,matched);
    }
  });
}
