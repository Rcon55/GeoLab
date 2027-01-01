import {memo,useState} from 'react';
import {Button} from '@blueprintjs/core';
import {stretches} from '../../../../src/geolab/log_picking.ts';
import {useLanguage} from '../i18n';
import Field,{numberOf} from './Field';
import {roundDepth} from './layering';
import {runAt,tieShift} from './matching';
import {shiftText} from './readingTable';
import type {PickingTools} from './usePicking';

/** Everything that the pointer does with a match can be done here. */
function MatchTable({tools}:{tools:PickingTools}){
  const {t,language}=useLanguage();
  const {matching,reveal}=tools,{moving,ties,runs,depths,coreMoves,chosen,setChosen,tie,moveTo,untie,shiftTo,split,join,on}=matching;
  const [depth,setDepth]=useState(''),typed=numberOf(depth);
  if(!moving)return null;
  const changes=stretches(ties),plain=(value:number)=>String(roundDepth(value)),percent=(exact:number)=>{const value=Math.round(exact*100)/100;return (value>0?'+':value<0?'−':'')+Math.abs(value).toLocaleString(language,{maximumFractionDigits:2})+'%';};
  const form=(label:string,action:string,run:(depth:number)=>boolean)=><form className="bed-add" onSubmit={event=>{event.preventDefault();if(Number.isFinite(typed)&&run(typed))setDepth('');}}>
    <label>{t(label)}<input inputMode="decimal" value={depth} onChange={event=>setDepth(event.target.value)}/></label><Button small type="submit" disabled={!Number.isFinite(typed)||!on}>{t(action)}</Button></form>;
  if(coreMoves)return <details className="bed-table"><summary>{t('Core intervals')}: {runs.length}</summary>
    <div className="bed-scroll" tabIndex={0} role="region" aria-label={t('Core intervals')}><table>
      <thead><tr><th>{t('No.')}</th><th>{t('In the source, m')}</th><th>{t('Samples')}</th><th>{t('Shift, m')}</th><th/></tr></thead>
      <tbody>{runs.map((run,index)=>{
        const own=depths.filter(depth=>runAt(runs,depth)===run),from=Math.min(...own),to=Math.max(...own),number=index+1;
        return <tr key={run.id} aria-selected={run.id===chosen}><th scope="row"><Button small minimal title={t('Show on the tracks')} aria-label={t('Show on the tracks')+': '+number} onClick={()=>{setChosen(run.id);if(own.length)reveal(from+run.shift,to+run.shift);}}>{number}</Button></th>
          <td className="bed-value">{own.length?plain(from)+'–'+plain(to):'—'}</td><td className="bed-value">{own.length}</td>
          <td><Field numeric label={t('Shift, m')+': '+number} value={plain(run.shift)} save={text=>shiftTo(run.id,numberOf(text))}/></td>
          <td>{index>0&&<Button small minimal disabled={!on} onClick={()=>join(run.id)} aria-label={t('Join with the one above')+': '+number}>{t('Join with the one above')}</Button>}</td></tr>;
      })}</tbody></table></div>
    {form('Divide at a depth of the source, m','Divide',split)}</details>;
  return <details className="bed-table"><summary>{t('Ties')}: {ties.length}</summary>
    {ties.length>0&&<div className="bed-scroll" tabIndex={0} role="region" aria-label={t('Ties')}><table>
      <thead><tr><th>{t('No.')}</th><th>{t('In the file, m')}</th><th>{t('After matching, m')}</th><th>{t('Shift, m')}</th><th>{t('Stretch below')}</th><th/></tr></thead>
      <tbody>{ties.map((item,index)=>{
        const number=index+1;
        return <tr key={item.id} aria-selected={item.id===chosen}><th scope="row"><Button small minimal title={t('Show on the tracks')} aria-label={t('Show on the tracks')+': '+number} onClick={()=>{setChosen(item.id);reveal(item.depth,item.depth);}}>{number}</Button></th>
          <td className="bed-value">{plain(item.source)}</td><td><Field numeric label={t('After matching, m')+': '+number} value={plain(item.depth)} save={text=>moveTo(item.id,numberOf(text))}/></td>
          <td className="bed-value">{shiftText(tieShift(item),language)}</td><td className="bed-value">{index<changes.length?percent(changes[index]):'—'}</td>
          <td><Button small minimal icon="trash" disabled={!on} title={t('Delete the tie')} aria-label={t('Delete the tie')+': '+number} onClick={()=>untie(item.id)}/></td></tr>;
      })}</tbody></table></div>}
    {form('New tie, m','Add tie',tie)}</details>;
}
export default memo(MatchTable);
