import {unitEntries,unitFactor} from '../../../../src/geolab/units/dictionary.ts';
import type {AxisUnit} from '../workspace/AxisLinks';
import {useTranslation} from '../i18n';

export function displayedAxisUnit(meta:AxisUnit|undefined,override:string){
  const {quantity,unit}=meta??{};
  if(!quantity||unit==null)return {unit,quantity,factor:1};
  const source=unitFactor(quantity,unit),target=override?unitFactor(quantity,override):undefined;
  return target!==undefined&&source!==undefined?{quantity,unit:override,factor:source/target}:{quantity,unit,factor:1};
}

export function displayedAxisLabel(header:string,axis:AxisUnit){
  return axis.unit?header.replace(/ \[.*\]$/,'')+' ['+axis.unit+']':header;
}

export default function AxisUnitPicker({axis,meta,value,onChange}:{
  axis:'X'|'Y'|'Color';meta:AxisUnit|undefined;value:string;onChange:(unit:string)=>void;
}){
  const t=useTranslation();
  if(!meta?.quantity||!meta.unit)return null;
  const entries=unitEntries(meta.quantity);
  if(!entries.length)return null;
  return <label>{axis==='Color'?t('Color'):axis} · {t('Display unit')}<select value={value||meta.unit} onChange={event=>onChange(event.target.value)}>
    {!entries.some(([unit])=>unit===meta.unit)&&<option value={meta.unit}>{meta.unit}</option>}
    {entries.map(([unit])=><option key={unit} value={unit}>{unit}</option>)}
  </select></label>;
}
