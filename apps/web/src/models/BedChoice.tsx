import {Button} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import type {LogSource} from '../logs/logSource';
import {layeringName} from '../picking/layering';
import {addColumns,maxColumns} from '../picking/readings';
import {useSession} from '../workspace/dataSession';
import {newReadings,unread} from './bedInput';
import {ModelField} from './ModelFrame';

/** Curve at every depth, or one reading for a bed of a division. */
export function BedChoice({id,logId,beds,choose,disabled}:{id:string;/** A chain chooses for its models. */disabled?:boolean;logId:string;beds:string|undefined;choose:(beds:string|undefined)=>void}){
  const {t}=useLanguage(),own=useSession().interpretation.layerings.filter(item=>item.logId===logId);
  return <ModelField id={id+'beds'} label={t('Values from')} help={t('By depth the model reads every sample of the curves. By beds it reads one value for a bed, as it was taken or set by hand with the Readings tool, and gives one result for the bed.')}>{fieldId=>
    <select id={fieldId} disabled={disabled} value={beds??''} onChange={event=>choose(event.target.value||undefined)}>
      <option value="">{t('Curves, every depth')}</option>{beds!==undefined&&!own.some(item=>item.id===beds)&&<option value={beds}>{t('Source is gone')}</option>}
      {own.map(item=><option key={item.id} value={item.id}>{t('Readings')}: {layeringName(item,t)}</option>)}</select>}</ModelField>;
}
/** What the model takes from the beds, and a way to take the readings it lacks. */
export function BedNotes({source,count,start,positions}:{source:LogSource|undefined;/** Rows of the interval. */count:number;start:number;/** Curves of the model. */positions:readonly number[]}){
  const {t,language}=useLanguage(),{interpretation,changeLayers}=useSession(),beds=source?.beds;
  if(!source||!beds)return null;
  const layering=interpretation.layerings.find(item=>item.id===beds.layering),missing=unread(source,positions),number=(value:number)=>value.toLocaleString(language);
  const manual=beds.curves.filter(curve=>positions.includes(curve.position)).reduce((sum,curve)=>sum+curve.manual.filter(row=>row>=start&&row<start+count).length,0);
  return <><p className="note" role="status" data-testid="model-beds">{fillMessage(t('Beds in the interval: {count} of {all}. Values set by hand: {manual}.'),{count:number(count),all:number(beds.rows.length),manual:number(manual)})}{beds.skipped>0&&' '+fillMessage(t('Beds marked as not interpreted: {count}.'),{count:number(beds.skipped)})}</p>
    {missing.length>0&&layering&&<p className="model-check"><span>{fillMessage(t('No readings in this division: {names}.'),{names:missing.map(position=>source.logs.curves[position-1]?.name).join(', ')})}</span>
      <Button small disabled={layering.readings.columns.length+missing.length>maxColumns} onClick={()=>changeLayers(layering.id,now=>({...now,readings:addColumns(now.readings,newReadings(source,now,missing))}))}>{t('Take readings')}</Button></p>}
    <p className="note">{t('A bed that the interval cuts is left out. The result of a bed is calculated from its reading and can differ from the average of results by depth.')}</p></>;
}
/** Says why a model of this file is not in the list of inputs. */
export function OtherModels({kind,logId,beds}:{kind:'shale'|'porosity';logId:string;beds:string|undefined}){
  const {t}=useLanguage(),others=useSession().charts.items.filter(item=>item.kind===kind&&item.sourceId===logId&&item[kind]?.beds!==beds);
  return others.length?<p className="note">{t('Not in the list: models that read other values, a curve or another division into beds. Models are linked only when they read the same rows.')}</p>:null;
}
