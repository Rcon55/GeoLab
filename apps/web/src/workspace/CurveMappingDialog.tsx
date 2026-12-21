import {useState} from 'react';
import {Button,Callout,Dialog,DialogBody,DialogFooter,HTMLSelect} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {mapLocalCurves,capillaryPressureUnits,capillarySaturationUnits} from './relations';
import type {CurveMapping,IdentifiedTable} from './relations';
import type {QueryInput} from '../scientificQuery';

const columns = [
  ['experiment','Experiment field',false],['step','Step ID field',false],['index','Acquisition index field',false],
  ['pressure','Capillary pressure field',false],['saturation','Saturation field',false],['branch','Branch field',true],
  ['cycle','Cycle field',true],['replicate','Replicate field',true],['conditions','Conditions field',true],
] as const;
const options = [
  ['water','Water'],['gas','Gas'],['mercury','Mercury'],['unknown','Unknown'],
] as const;
export type MappedCurves={mapping:CurveMapping;data:QueryInput;invalid:number;revision:string};

export default function CurveMappingDialog({source,sampleColumns,prior,onClose,onConfirm}:{source:IdentifiedTable;sampleColumns:number[];prior?:MappedCurves;onClose:()=>void;onConfirm:(value:MappedCurves)=>void}){
  const t=useTranslation();
  const [mapping,setMapping]=useState<CurveMapping>(prior?.mapping??{experiment:-2,step:-2,index:-2,pressure:-2,saturation:-2,branch:-2,cycle:-2,replicate:-2,conditions:-2,pressureUnit:'',saturationUnit:'',method:'',phase:'',basis:'',pressurePhaseA:'',pressurePhaseB:'',convention:'',origin:''});
  const [error,setError]=useState('');
  const set=<K extends keyof CurveMapping>(field:K,value:CurveMapping[K])=>{setMapping(current=>({...current,[field]:value}));setError('');};
  function confirm(){
    try{const result=mapLocalCurves(source,sampleColumns,mapping);onConfirm({...result,mapping,revision:crypto.randomUUID()});}catch(e){setError(e instanceof Error?e.message:String(e));}
  }
  const select=(field:'phase'|'basis'|'pressurePhaseA'|'pressurePhaseB'|'convention'|'origin',label:string,values:readonly (readonly [string,string])[])=>
    <label>{t(label)}<HTMLSelect aria-label={t(label)} value={mapping[field]} onChange={event=>set(field,event.target.value)}><option value="">{t('Choose value')}</option>{values.map(([value,name])=><option value={value} key={value}>{t(name)}</option>)}</HTMLSelect></label>;
  return <Dialog isOpen onClose={onClose} title={t('Map experimental curves')} style={{width:760}}>
    <DialogBody><p>{source.name} · {t('Sample key')}: {sampleColumns.map(column=>source.table.headers[column]).join(' / ')}</p>
      <div className="relation-mapping-grid">{columns.map(([field,label,optional])=><label key={field}>{t(label)}<HTMLSelect aria-label={t(label)} value={mapping[field]} onChange={e=>set(field,Number(e.target.value))}>
        <option value={-2}>{t('Choose field')}</option>{optional&&<option value={-1}>{t(field==='replicate'?'Explicit single replicate (0)':'Not recorded')}</option>}{source.table.headers.map((header,index)=><option key={index} value={index}>{header}</option>)}
      </HTMLSelect></label>)}
      <label>{t('Pressure source unit')}<HTMLSelect aria-label={t('Pressure source unit')} value={mapping.pressureUnit} onChange={e=>set('pressureUnit',e.target.value)}><option value="">{t('Choose unit')}</option>{capillaryPressureUnits.map(unit=><option key={unit}>{unit}</option>)}</HTMLSelect></label>
      <label>{t('Saturation source unit')}<HTMLSelect aria-label={t('Saturation source unit')} value={mapping.saturationUnit} onChange={e=>set('saturationUnit',e.target.value)}><option value="">{t('Choose unit')}</option>{capillarySaturationUnits.map(unit=><option key={unit}>{unit}</option>)}</HTMLSelect></label>
      <label>{t('Measurement method')}<input value={mapping.method} onChange={e=>set('method',e.target.value)}/></label>
      {select('origin','Measurement origin',[['measured','Measured'],['calculated','Calculated'],['predicted','Predicted'],['synthetic','Synthetic'],['unknown','Unknown']])}
      {select('phase','Saturation phase',options)}{select('basis','Saturation basis',[['total','Total'],['effective','Effective'],['unknown','Unknown']])}
      {select('pressurePhaseA','Pressure phase A',options)}{select('pressurePhaseB','Pressure phase B',options)}
      {select('convention','Pressure convention',[['nonwetting_minus_wetting','Nonwetting − wetting'],['phase_a_minus_phase_b','Phase A − phase B'],['unknown','Unknown']])}</div>
      {error&&<Callout intent="danger" role="alert">{t(error)}</Callout>}
    </DialogBody><DialogFooter actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button intent="primary" onClick={confirm}>{t('Apply curve mapping')}</Button></>}/>
  </Dialog>;
}
