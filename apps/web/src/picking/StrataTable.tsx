import {memo,useState} from 'react';
import {Button,Icon} from '@blueprintjs/core';
import {horizons} from '../../../../src/geolab/log_picking.ts';
import {fillMessage,useLanguage} from '../i18n';
import Field,{numberOf} from './Field';
import {roundDepth} from './layering';
import {shownUnits,unitLabel} from './stratigraphy';
import type {PickingTools} from './usePicking';

/** Everything that the pointer does with tops can be done here. Rows go from young to old. */
function StrataTable({tools}:{tools:PickingTools}){
  const {t}=useLanguage();
  const {stratigraphy,layers,reveal}=tools,{strata,units,unit,choose,put,remove,mark,putBase,reversed,reversalText}=stratigraphy;
  const [depth,setDepth]=useState(''),[all,setAll]=useState(false),typed=numberOf(depth);
  const found=new Map(horizons(strata.tops,strata.base).map(item=>[item.unit,item])),lowest=[...found.values()].at(-1)?.unit,rows=all?units:shownUnits(units,strata,unit),chosen=units.find(item=>item.id===unit);
  return <details className="bed-table strata-table" open><summary>{t('Horizons of the well')}: {strata.tops.length}</summary>
    {reversed.map(pair=><p key={pair.join()} className="strata-warning"><Icon icon="warning-sign" size={12}/> {reversalText(pair,strata)}</p>)}
    {rows.length>0&&<div className="bed-scroll" tabIndex={0} role="region" aria-label={t('Horizons of the well')}><table>
      <thead><tr><th>{t('Age, from young to old')}</th><th>{t('Top, m')}</th><th>{t('Base, m')}</th><th>{t('Thickness, m')}</th><th>{t('Supposed')}</th><th>{t('Beds inside')}</th><th/></tr></thead>
      <tbody>{rows.map(item=>{
        const own=found.get(item.id),top=strata.tops.find(({unit})=>unit===item.id),name=unitLabel(item,t),label=(text:string)=>t(text)+': '+name;
        const inside=own&&layers.beds.filter((_,index)=>layers.boundaries[index].depth>=own.top&&layers.boundaries[index+1].depth<=(own.base??Infinity)).length;
        return <tr key={item.id} aria-selected={item.id===unit}>
          <th scope="row"><Button small minimal title={t('Take this horizon')} aria-pressed={item.id===unit} icon={<span className="strata-swatch" aria-hidden style={{backgroundColor:item.color}}/>} onClick={()=>{choose(item.id);if(own)reveal(own.top,own.top);}}>{name}</Button></th>
          <td><Field numeric label={label('Top, m')} value={top?String(top.depth):''} save={text=>text.trim()?Number.isFinite(numberOf(text))&&put(item.id,roundDepth(numberOf(text))):(top&&remove(item.id),true)}/></td>
          {!own?<td colSpan={2} className="strata-none">{t('not marked')}</td>:<>
            <td>{item.id===lowest?<Field numeric label={label('Base, m')} value={own.base===null?'':String(own.base)} save={text=>text.trim()?Number.isFinite(numberOf(text))&&putBase(roundDepth(numberOf(text))):putBase(null)}/>:<span className="bed-value">{own.base}</span>}</td>
            <td className="bed-value">{own.base===null?t('unknown'):roundDepth(own.base-own.top)}</td></>}
          <td>{top&&<input type="checkbox" aria-label={label('Supposed')} checked={!top.sure} onChange={event=>mark(item.id,!event.target.checked)}/>}</td>
          <td className="bed-value">{inside??''}</td>
          <td>{top&&<Button small minimal icon="trash" title={t('Remove the top')} aria-label={label('Remove the top')} onClick={()=>remove(item.id)}/>}</td></tr>;
      })}</tbody></table></div>}
    <form className="bed-add" onSubmit={event=>{event.preventDefault();if(chosen&&Number.isFinite(typed)&&put(chosen.id,roundDepth(typed)))setDepth('');}}>
      <label>{chosen?fillMessage(t('Top of {name}, m'),{name:chosen.index||unitLabel(chosen,t)}):t('Top, m')}<input inputMode="decimal" value={depth} onChange={event=>setDepth(event.target.value)}/></label><Button small type="submit" disabled={!chosen||!Number.isFinite(typed)}>{t('Put the top')}</Button>
      <label className="strata-all"><input type="checkbox" checked={all} onChange={event=>setAll(event.target.checked)}/>{t('All horizons of the list')}</label></form>
  </details>;
}
export default memo(StrataTable);
