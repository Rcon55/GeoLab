import {Button,Checkbox} from '@blueprintjs/core';
import {useLanguage} from '../i18n';
import {levelsOf,unitLabel} from './stratigraphy';
import type {PickingTools} from './usePicking';

/** The horizon in hand and what can be done with its top. */
export default function StrataControls({tools}:{tools:PickingTools}){
  const {t}=useLanguage(),{units,unit,choose,strata,mark,remove}=tools.stratigraphy,levels=levelsOf(units),depths=new Map(strata.tops.map(top=>[top.unit,top.depth])),top=strata.tops.find(item=>item.unit===unit);
  return <>
    <label>{t('Top of')}<select className="strata-choice" aria-label={t('Horizon')} value={unit} onChange={event=>choose(event.target.value)}><option value="">{t('Choose a horizon')}…</option>{units.map(item=><option key={item.id} value={item.id}>{'\u2003'.repeat(levels.get(item.id)??0)}{unitLabel(item,t)}{depths.has(item.id)?' · '+depths.get(item.id)+' '+t('m'):''}</option>)}</select></label>
    <Checkbox className="match-switch" checked={!!top&&!top.sure} disabled={!top} label={t('Supposed')} onChange={event=>mark(unit,!event.currentTarget.checked)}/>
    <Button small icon="trash" disabled={!top} title={t('Remove the top')} aria-label={t('Remove the top')} onClick={()=>remove(unit)}/>
  </>;
}
