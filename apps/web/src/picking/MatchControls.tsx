import {Button,Switch} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import type {LogSource} from '../logs/logSource';
import {curveKey,isReference,keepsMatch,sameCurve,setOf} from './matching';
import type {CurveRef} from './matching';
import type {PickingTools} from './usePicking';

/** What moves, against what, and how alike they are. */
export default function MatchControls({tools,sources}:{tools:PickingTools;sources:readonly LogSource[]}){
  const {t,language}=useLanguage();
  const {match,on,moving,set,coreMoves,chosen,untie,add,unlink,setReference,toggle,compared,nameOf}=tools.matching;
  const files=sources.map(from=>({from,curves:from.logs.curves.filter(({origin,values})=>values.length===from.logs.depthsM.length&&(origin!=='derived'||values.some(value=>!Number.isNaN(value)))).map(({position}):CurveRef=>({logId:from.id,position}))})).filter(({curves})=>curves.length);
  const held=(curve:CurveRef)=>!!set?.curves.some(item=>sameCurve(item,curve)),find=(key:string)=>files.flatMap(({curves})=>curves).find(curve=>curveKey(curve)===key)??null;
  const options=(wanted:(curve:CurveRef)=>boolean)=>files.map(({from,curves})=>{const own=curves.filter(wanted);return own.length>0&&<optgroup key={from.id} label={from.name}>{own.map(curve=><option key={curveKey(curve)} value={curveKey(curve)}>{from.logs.curves[curve.position-1].name}</option>)}</optgroup>;});
  const file=moving&&'curve' in moving?files.find(({from})=>from.id===moving.curve.logId):undefined,rest=file?.curves.filter(curve=>!held(curve)&&!isReference(match,setOf(match,curve)))??[];
  const r=(value:number|null)=>value===null?'—':value.toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:2});
  const similar=compared&&fillMessage(t('{name} and {reference}, shown interval: r = {before} in the files, {after} now, n = {count}'),{name:compared.name,reference:compared.reference,before:r(compared.before.r),after:r(compared.after.r),count:compared.after.count.toLocaleString(language)});
  return <>
    <label title={t('The curve whose depths are right. It does not move, and others are compared with it.')}>{t('Reference')}<select value={match?.reference?curveKey(match.reference):''} onChange={event=>setReference(find(event.target.value))}><option value="">{t('Not chosen')}</option>{match?.reference&&!find(curveKey(match.reference))&&<option value={curveKey(match.reference)}>{t('Not in the session')}</option>}{options(curve=>!held(curve))}</select></label>
    {set&&<span className="match-set"><span>{t('Moves')}:</span>{set.curves.map(curve=><span key={curveKey(curve)} className="match-member">{nameOf(curve)}{set.curves.length>1&&<Button small minimal icon="small-cross" title={t('Unlink')} aria-label={fillMessage(t('Unlink {name}'),{name:nameOf(curve)})+'.'} onClick={()=>unlink(curve)}/>}</span>)}
      <select aria-label={t('Link a curve')} value="" onChange={event=>{const curve=find(event.target.value);if(curve)add([curve]);}}><option value="">{t('Link a curve')}…</option>{options(curve=>!held(curve)&&!isReference(match,setOf(match,curve)))}</select>
      {rest.length>0&&<Button small onClick={()=>add(rest)} title={t('Curves of one run were recorded together and keep their places to each other.')}>{t('The whole file')}</Button>}</span>}
    {set&&<Button small icon="trash" disabled={!chosen||!on} title={t('Delete the tie')} aria-label={t('Delete the tie')} onClick={()=>chosen&&untie(chosen)}/>}
    <Switch className="match-switch" checked={on} disabled={!match||!keepsMatch(match)} label={t('Apply the match')} onChange={event=>toggle(event.currentTarget.checked)}/>
    {(set||coreMoves)&&match?.reference&&<span className="note match-similar" role="status" title={t('Pearson correlation. With few samples or in uniform rock it means little. It never moves anything by itself.')}>{similar||'…'}</span>}
  </>;
}
