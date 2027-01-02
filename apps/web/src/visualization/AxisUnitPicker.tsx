import {unitConversion,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import type {UnitRule} from '../../../../src/geolab/units/dictionary.ts';
import type {AxisUnit} from '../workspace/AxisLinks';
import {useUnits} from '../dictionary/quantities';
import {useTranslation} from '../i18n';

const sameRule={factor:1,offset:0};
/** One object for one conversion: charts compare it to see that nothing changed. */
const rules=new Map<string,UnitRule|undefined>();
function ruleOf(quantity:string,from:string,to:string){
  const key=JSON.stringify([quantity,from,to]);
  if(!rules.has(key))rules.set(key,unitConversion(quantity,from,to));
  return rules.get(key);
}
export function displayedAxisUnit(meta:AxisUnit|undefined,override:string){
  const {quantity,unit}=meta??{};
  if(!quantity||unit==null)return {unit,quantity,rule:sameRule};
  const rule=override?ruleOf(quantity,unit,override):undefined;
  return rule?{quantity,unit:override,rule}:{quantity,unit,rule:sameRule};
}

export function displayedAxisLabel(header:string,axis:AxisUnit){
  return axis.unit?header.replace(/ \[.*\]$/,'')+' ['+unitLabel(axis.unit)+']':header;
}

export default function AxisUnitPicker({axis,meta,value,onChange}:{
  axis:'X'|'Y'|'Color';meta:AxisUnit|undefined;value:string;onChange:(unit:string)=>void;
}){
  const t=useTranslation(),unitsOf=useUnits();
  if(!meta?.quantity||!meta.unit)return null;
  const entries=unitsOf(meta.quantity,value||meta.unit);
  if(!entries.length)return null;
  return <label>{axis==='Color'?t('Color'):axis} · {t('Display unit')}<select value={value||meta.unit} onChange={event=>onChange(event.target.value)}>
    {!entries.some(({code})=>code===meta.unit)&&<option value={meta.unit}>{unitLabel(meta.unit)}</option>}
    {entries.map(({code,label})=><option key={code} value={code}>{label}</option>)}
  </select></label>;
}
