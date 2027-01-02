import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Button,Callout,Spinner,Tag} from '@blueprintjs/core';
import type {ModelOutcome} from '../adapters/compute/pythonModel';
import {useTranslation} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {modelSourceId} from '../workspace/screens';
import type {ChartKind} from '../workspace/screens';
import type {KeptSettings} from '../workspace/chartSettings';
import type {CoreLink} from '../logs/coreOverlay';
import ModelHelp from './ModelHelp';
import './models.css';

export const notStarted='The calculation did not start. Check the network connection: Python is downloaded for the first calculation.';
type Outcome={fingerprint:string;status:'cancelled'|'failed'}|{fingerprint:string;status:'refused';message:string};

/** Calculates whenever the input is new. The previous result stays until the new one is complete. */
export function useCalculation<Result>({visible,fingerprint,current,run,keep}:{visible:boolean;/** Empty when something is missing. */fingerprint:string;/** The stored result belongs to this input. */current:boolean;
  run:(signal:AbortSignal)=>Promise<ModelOutcome<Result>>;keep:(result:Result)=>void}){
  const [running,setRunning]=useState(''),[outcome,setOutcome]=useState<Outcome>();
  const pending=useRef<AbortController>(undefined);
  const blocked=outcome?.fingerprint===fingerprint;
  useEffect(()=>{
    if(!visible||!fingerprint||current||blocked)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      pending.current=controller;
      setRunning(fingerprint);
      const reply=await run(controller.signal);
      // The page has left or the input has changed. Only the user's own cancel is remembered.
      if(pending.current!==controller)return;
      pending.current=undefined;
      setRunning('');
      if(reply.status==='success')keep(reply.result);
      else setOutcome(reply.status==='invalid-input'?{fingerprint,status:'refused',message:reply.message}:{fingerprint,status:reply.status==='cancelled'?'cancelled':'failed'});
    },300);
    return ()=>{clearTimeout(timer);if(pending.current===controller){pending.current=undefined;setRunning('');}controller.abort();};
  },[visible,fingerprint,current,blocked]);
  return {running:!!running,outcome:blocked?outcome:undefined,cancel:()=>pending.current?.abort(),retry:()=>setOutcome(undefined)};
}

/** What the calculation is doing, or what stands in its way. */
export function CalculationStatus({state:{running,outcome,cancel,retry},problem}:{state:ReturnType<typeof useCalculation>;problem?:string}){
  const t=useTranslation();
  return <div role="status">{running?<p className="model-running"><Spinner size={16}/>{t('Calculating. The first time Python is downloaded, which takes several seconds.')} <Button small onClick={cancel}>{t('Cancel')}</Button></p>:
    problem?<Callout compact intent="primary">{t(problem)}</Callout>:
    outcome?<Callout compact intent="warning">{t(outcome.status==='refused'?outcome.message:outcome.status==='failed'?notStarted:'The calculation is cancelled.')} <Button small onClick={retry}>{t('Calculate')}</Button></Callout>:null}</div>;
}

type AnyChart={title:string;kind:ChartKind;part:string};
/** Creates an ordinary chart beside the page of its model. */
export function useModelCharts<Chart extends AnyChart>(id:string,screen:string,name:string,settingsOf:(chart:Chart)=>KeptSettings,/** Page that the chart stands beside. */beside=id){
  const t=useTranslation(),session=useSession();
  return (chart:Chart)=>{
    if(!session.hasRoom(screen))return;
    const settings=settingsOf(chart),created=session.addChart(chart.kind,modelSourceId(id,chart.part),{name:t(chart.title)+' · '+name,settings}),link=settings.get('link') as CoreLink|undefined;
    if(link)session.chooseCore(created,link.sourceId);
    session.openTab(screen,created,beside,true);
  };
}

/** The page of a model stands in the work area as an ordinary tab. */
export function ModelFrame<Chart extends AnyChart>({name,theory:Theory,theoryTitle='Theory',charts,ready,missing,create,about,own=false,children}:{name:string;/** Formulas of the person and not a model of the catalog. */own?:boolean;theoryTitle?:string;theory:(props:{close:()=>void})=>ReactNode;charts:readonly Chart[];/** There is a result to draw. */ready:boolean;/** What this chart still needs. */missing?:(chart:Chart)=>string|undefined;create:(chart:Chart)=>void;/** What new charts show. */about?:ReactNode;children:ReactNode}){
  const t=useTranslation(),[theory,setTheory]=useState(false);
  return <section className="dock-panel model-panel" data-testid="dock-panel-model" aria-label={name}><div className="dock-panel-content">
    <div className="model-title"><h3>{name}</h3>{!own&&<Tag minimal>{t('Research model')}</Tag>}<Button small icon="book" onClick={()=>setTheory(true)}>{t(theoryTitle)}</Button></div>
    <ModelBlock title={t('Create a chart')}>
      <div className="model-charts">{charts.map(chart=>{const reason=ready?missing?.(chart):'Charts appear after the calculation.';
        return <Button key={chart.title} small intent="primary" disabled={!!reason} title={reason&&t(reason)} onClick={()=>create(chart)}>{t(chart.title)}</Button>;})}</div>{about}</ModelBlock>
    {children}
    {theory&&<Theory close={()=>setTheory(false)}/>}
  </div></section>;
}
export const ModelBlock=({title,number,mark,children}:{title:string;number?:number;mark?:ReactNode;children:ReactNode})=>
  <div className="model-block" role="group" aria-label={title}><h4>{number!==undefined&&number+'. '}{title} {mark}</h4>{children}</div>;
export function ModelField({id,label,help,children}:{id:string;label:string;help:string;children:(id:string)=>ReactNode}){
  return <div className="model-field"><span className="model-field-label"><label htmlFor={id}>{label}</label><ModelHelp label={label}>{help}</ModelHelp></span>{children(id)}</div>;
}
export function OutdatedTag(){return <Tag minimal intent="warning">{useTranslation()('Outdated')}</Tag>;}
