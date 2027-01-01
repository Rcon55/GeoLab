import {Button} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import {isReference,sameCurve,setOf} from './matching';
import type {CurveRef} from './matching';
import type {MatchingTools} from './useMatching';

/** The name of a curve chooses what moves. The button beside it ties the curve to the chosen ones. */
export function MatchHeading({tools,name,curve}:{tools:MatchingTools;name:string;curve:CurveRef}){
  const {t}=useLanguage(),{match,moving,set,choose,add,unlink}=tools;
  const reference=sameCurve(match?.reference,curve),fixed=isReference(match,setOf(match,curve)),held=!!set?.curves.some(item=>sameCurve(item,curve)),others=!!set&&!held;
  const title=reference?t('The reference does not move. Choose another reference to move this curve.'):fixed?t('Linked with the reference, so it does not move.'):t(held?'This curve moves':'Move this curve');
  return <span className="match-name"><button type="button" className="reading-switch" aria-pressed={held} disabled={fixed} title={title} onClick={event=>others&&(event.ctrlKey||event.metaKey)?add([curve]):choose(held?null:{curve})}>{name}</button>
    {reference?<small>{t('reference')}</small>:!fixed&&(others?<Button small minimal icon="link" title={fillMessage(t('Link {name} with the chosen curves'),{name})} aria-label={fillMessage(t('Link {name} with the chosen curves'),{name})} onClick={()=>add([curve])}/>
      :held&&set!.curves.length>1&&<Button small minimal icon="unlink" title={fillMessage(t('Unlink {name}'),{name})} aria-label={fillMessage(t('Unlink {name}'),{name})} onClick={()=>unlink(curve)}/>)}</span>;
}
export function CoreMatchHeading({tools,name,field}:{tools:MatchingTools;name:string;/** Measurement that is compared with the reference. */field:string}){
  const {t}=useLanguage(),{moving,choose}=tools,held=!!moving&&'core' in moving,own=held&&moving.core===field;
  return <button type="button" className="reading-switch" aria-pressed={held} title={t('All measurements of core move together. This one is compared with the reference.')} onClick={()=>choose(own?null:{core:field})}>{name}</button>;
}
