import {entityRef,localMeasurementRef,inspectRelation} from '../../../../src/geolab/identity.ts';
import type {Cardinality,RelationIndex} from '../../../../src/geolab/identity.ts';
import {numberCell} from '../data.ts';
import {unitFactor} from '../explorerData.ts';
import type {TableSource,SourceIdentity} from '../explorerData';
import type {Row} from '../databaseQuery';
import type {QueryInput} from '../scientificQuery';

export type IdentifiedTable=TableSource&{identity:SourceIdentity};
export type WorkspaceRelation={leftId:string;rightId:string;leftColumns:number[];rightColumns:number[];index:RelationIndex};

export function previewRelation(left:IdentifiedTable,right:IdentifiedTable,leftColumns:number[],rightColumns:number[],cardinality:Cardinality,prior?:WorkspaceRelation):WorkspaceRelation {
  const fields=(source:IdentifiedTable,columns:number[])=>columns.map(column=>{
    const field=source.identity.fields[column];if(!field)throw new Error('Choose all relation key fields.');return field;
  });
  const definition={id:prior?.index.relation.id??crypto.randomUUID(),revision:(prior?.index.relation.revision??0)+1,left:left.identity.source,right:right.identity.source,
    leftFields:fields(left,leftColumns),rightFields:fields(right,rightColumns),cardinality,level:'sample' as const,direction:'both' as const,missing:'unlinked' as const,repeats:'preserve' as const};
  function* rows(source:IdentifiedTable,columns:number[]){
    for(const [index,row] of source.table.rows.entries())yield {id:source.identity.rows[index],components:columns.map(column=>row[column]??null)};
  }
  return {leftId:left.id,rightId:right.id,leftColumns,rightColumns,index:inspectRelation(definition,rows(left,leftColumns),rows(right,rightColumns))};
}

export type CurveMapping={
  experiment:number;branch:number;cycle:number;step:number;index:number;replicate:number;conditions:number;
  pressure:number;saturation:number;pressureUnit:string;saturationUnit:string;method:string;
  phase:string;basis:string;pressurePhaseA:string;pressurePhaseB:string;convention:string;origin:string;
};
export const capillaryPressureUnits=['Pa','kPa','MPa','bar','atm','at','psi'] as const;
export const capillarySaturationUnits=['1','%'] as const;

export function mapLocalCurves(source:IdentifiedTable,sampleColumns:number[],mapping:CurveMapping):{data:QueryInput;invalid:number} {
  const data:QueryInput={samples:[],experiments:[],results:[],conditions:[],fluids:[]};
  const pFactor=unitFactor('capillary_pressure_pa',mapping.pressureUnit),sFactor=unitFactor('water_saturation_fraction',mapping.saturationUnit);
  if(pFactor===undefined||sFactor===undefined||!capillaryPressureUnits.some(unit=>unit===mapping.pressureUnit)||!capillarySaturationUnits.some(unit=>unit===mapping.saturationUnit)||mapping.pressure===mapping.saturation||!mapping.method.trim()||!mapping.convention||!mapping.phase||!mapping.basis||!mapping.pressurePhaseA||!mapping.pressurePhaseB||!mapping.origin)throw new Error('Choose valid curve roles, units and semantics.');
  for(const column of [...sampleColumns,mapping.experiment,mapping.step,mapping.index,mapping.pressure,mapping.saturation,mapping.branch,mapping.cycle,mapping.replicate,mapping.conditions]){
    if(!Number.isInteger(column)||column< -1||column>=source.table.headers.length)throw new Error('Choose valid curve roles, units and semantics.');
  }
  if(!sampleColumns.length||[...sampleColumns,mapping.experiment,mapping.step,mapping.index,mapping.pressure,mapping.saturation].some(column=>column<0))throw new Error('Choose valid curve roles, units and semantics.');
  const samples=new Map<string,Row>(),experiments=new Map<string,Row>();
  const value=(row:string[],column:number)=>column<0||!row[column]?.trim()?null:row[column];
  const integer=(raw:string|null)=>raw!==null&&/^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))?Number(raw):null;
  let invalid=0;
  for(const [position,row] of source.table.rows.entries()){
    const key=sampleColumns.map(column=>value(row,column));
    const experimentLabel=value(row,mapping.experiment),step=value(row,mapping.step),index=integer(value(row,mapping.index));
    const branch=value(row,mapping.branch),cycle=integer(value(row,mapping.cycle)),replicate=mapping.replicate===-1?0:integer(value(row,mapping.replicate));
    if(key.some(part=>part===null)||!experimentLabel||!step||index===null||replicate===null||(mapping.cycle!==-1&&cycle===null)){invalid++;continue;}
    const sample=entityRef('sample',source.identity.source,key as string[]);
    const experiment=entityRef('experiment',source.identity.source,[sample,experimentLabel]);
    const scope={dataset_id:source.id,version:'local',sample_id:sample,sample_ref:sample,experiment_id:experiment};
    samples.set(sample,{...scope,original_sample_label:key.join(' / '),well_id:key.length>1?key[0]:null});
    experiments.set(experiment,{...scope,analysis_type:'SCAL',original_experiment_label:experimentLabel});
    const base={...scope,experiment_ref:experiment,step_id:step,step_ref:entityRef('step',source.identity.source,[experiment,JSON.stringify([branch,cycle,step])]),step_index:index,branch,cycle_index:cycle,replicate_index:replicate,
      method_code:mapping.method,quality_flag:'unreviewed',origin:mapping.origin==='unknown'?null:mapping.origin,effective_condition_set_id:value(row,mapping.conditions),
      row_ref:source.identity.rows[position],source_locator:(source.identity.parsing.sheet?String(source.identity.parsing.sheet)+' · ':'')+source.identity.ordinals[position],source_name:source.name,source_checksum:source.identity.checksum};
    const axes=[
      {column:mapping.pressure,factor:pFactor,quantity:'capillary_pressure',unit:'Pa',originalUnit:mapping.pressureUnit,phase:null,basis:null},
      {column:mapping.saturation,factor:sFactor,quantity:'saturation',unit:'1',originalUnit:mapping.saturationUnit,phase:mapping.phase==='unknown'?null:mapping.phase,basis:mapping.basis==='unknown'?null:mapping.basis},
    ];
    for(const axis of axes){
      const original=row[axis.column]??'',numeric=numberCell(original,source.decimal);
      const normalized=numeric===null?null:numeric*axis.factor;
      data.results.push({...base,series_id:source.identity.fields[axis.column],series_ref:entityRef('series',source.identity.source,[experiment,source.identity.fields[axis.column]]),property_code:axis.quantity,unit_code:axis.unit,
        value:normalized!==null&&Number.isFinite(normalized)?normalized:null,original_value:original,original_unit:axis.originalUnit,
        value_status:!original.trim()?'missing':normalized!==null&&Number.isFinite(normalized)?'valid':'invalid',
        measurement_ref:localMeasurementRef(source.identity.rows[position],source.identity.fields[axis.column]),phase:axis.phase,saturation_basis:axis.basis,
        pressure_phase_a:axis.quantity==='capillary_pressure'?mapping.pressurePhaseA:null,pressure_phase_b:axis.quantity==='capillary_pressure'?mapping.pressurePhaseB:null,
        pressure_convention:axis.quantity==='capillary_pressure'?mapping.convention:null});
    }
  }
  data.samples=[...samples.values()];data.experiments=[...experiments.values()];
  return {data,invalid};
}
