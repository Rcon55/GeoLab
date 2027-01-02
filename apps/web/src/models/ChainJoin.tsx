import {Button,Callout} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import {layeringName} from '../picking/layering';
import {joinPlan} from './chainModel';
import {useModelContext} from './useModels';

/** Offers to connect ready models into a chain. Models with different intervals ask whose interval to take. */
export default function ChainJoin({id,screen}:{/** The model of saturation. */id:string;screen:string}){
  const t=useTranslation(),session=useSession(),{charts}=session,{logs}=useModelContext(),plan=joinPlan(charts,id),file=logs.find(item=>item.id===findChart(charts,id)?.sourceId);
  if(!plan||!file)return null;
  if('problem' in plan)return <p className="note">{t(plan.problem)}</p>;
  const {inputs}=plan,join=(input:typeof inputs[number])=>{if(session.hasRoom(screen))session.openTab(screen,session.joinModels(id,input,file),id);};
  if(inputs.length===1)return <p className="model-check"><span>{t('This model and its inputs can become one chain with a common interval.')}</span><Button small icon="link" onClick={()=>join(inputs[0])}>{t('Make a chain')}</Button></p>;
  const division=(beds:string|undefined)=>beds===undefined?t('By the curve, every depth'):t('Beds')+': '+(found=>found?layeringName(found,t):t('Source is gone'))(session.interpretation.layerings.find(item=>item.id===beds));
  return <Callout compact className="chain-join" title={t('To make a chain, choose one interval for all its models')}>
    {inputs.map((input,index)=><p key={index} className="model-check"><span>{input.models.map(model=>chartName(findChart(charts,model)!,t)).join(', ')}: {input.from.trim()||t('start of the curves')} – {input.to.trim()||t('end of the curves')}, {division(input.beds)}</span>
      <Button small onClick={()=>join(input)}>{t('Take this interval')}</Button></p>)}
    <p className="note">{t('Models that get another interval ask to confirm their numbers again.')}</p></Callout>;
}
