import type {ReactNode} from 'react';
import {Button,Callout,Tag} from '@blueprintjs/core';
import type {PorosityMethod} from '../adapters/compute/logPorosity';
import type {SaturationEquation} from '../adapters/compute/waterSaturation';
import type {ShaleRelation} from '../adapters/compute/shaleVolume';
import {useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import type {ChartObject,Charts} from '../workspace/screens';
import {BedChoice} from './BedChoice';
import ChainTheory from './ChainTheory';
import {chainInput,changeCommon,changeFile,chooseEquation,chooseMethod,chooseRelation,confirmStep,filled,includeShale,stepNumbers,usesShale} from './chainModel';
import type {ChainSettings,ChainStep} from './chainModel';
import {MatchWarning} from './MatchWarning';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,useModelCharts} from './ModelFrame';
import {porosityLabels,porosityReasons} from './PorosityPanel';
import {inputModel,porosityTitles} from './porosityModel';
import {saturationLabels,saturationReasons} from './SaturationPanel';
import {equationTitles,saturationChartSettings} from './saturationModel';
import type {SaturationChart} from './saturationModel';
import {relationTitles} from './shaleModel';
import {useStepCalculation} from './useLogCalculation';
import {useModelContext} from './useModels';

const chainCharts:readonly (Omit<SaturationChart,'part'>&{part:'log'|'chain'})[]=[{title:'Depth plot of the chain',kind:'tracks',part:'log'},{title:'Table of the chain',kind:'table',part:'chain'}];
const labels:Record<string,{label:string}>={clean:{label:'Clean line, gAPI'},shale:{label:'Shale line, gAPI'},...porosityLabels,...saturationLabels};
const shaleReasons:Record<string,string>={missing_gamma_ray:'no gamma ray reading'};
type Loss={name:string;rows:number;used:number;reasons:[string,number][]};

/** The page of a chain. It exists only together with its three models. */
export default function ChainPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const chart=findChart(useSession().charts,id);
  return chart?.chain?<ChainPage chart={chart} chain={chart.chain} visible={visible} screen={screen}/>:null;
}
function ChainPage({chart,chain,visible,screen}:{chart:ChartObject;chain:ChainSettings;visible:boolean;screen:string}){
  const {t,language}=useLanguage(),{id}=chart,session=useSession(),{charts}=session,{logs,shaleOf,porosityOf,saturationOf}=useModelContext();
  const name=chartName(chart,t),shale=shaleOf(chain.shale)!,porosity=porosityOf(chain.porosity)!,saturation=saturationOf(chain.saturation)!,states={shale,porosity,saturation},shaly=usesShale(charts,chain);
  const runs={shale:useStepCalculation(chain.shale,visible&&shaly),porosity:useStepCalculation(chain.porosity,visible),saturation:useStepCalculation(chain.saturation,visible)};
  const create=useModelCharts<(typeof chainCharts)[number]>(chain.saturation,screen,name,({title,kind,part})=>{
    const volume=inputModel(saturation.stored!.input.shale)??inputModel(porosity.stored?.input.shale??'');
    return part==='log'?saturationChartSettings(chain.saturation,{title,kind,part},logs.find(item=>item.id===chart.sourceId)!,saturation.stored!,
      {...porosity.stored&&{porosity:{id:chain.porosity,stored:porosity.stored}},...volume===chain.shale&&shale.stored&&{shale:{id:chain.shale,stored:shale.stored}}}):new Map();
  },id);
  const edit=(change:(charts:Charts)=>Charts)=>session.editCharts(change),common=chainInput(charts,chain),file=logs.find(item=>item.id===chart.sourceId);
  const number=(value:number,digits=0)=>value.toLocaleString(language,{maximumFractionDigits:digits});
  const ends=[shaly?shale:undefined,porosity,saturation].flatMap(state=>state?.prepared.range??[]),first=ends.length?number(Math.min(...ends.map(range=>range.from)),2):undefined,last=ends.length?number(Math.max(...ends.map(range=>range.to)),2):undefined;
  const depth=(key:'from'|'to',label:string,help:string,placeholder?:string)=><ModelField id={id+key} label={t(label)} help={t(help)}>{fieldId=>
    <input id={fieldId} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={common[key]} onChange={event=>{const {value}=event.target;edit(now=>changeCommon(now,chain,{[key]:value}));}}/>}</ModelField>;
  const choice=(key:string,label:string,value:string,titles:Record<string,string>,choose:(value:string)=>void)=><label className="chain-choice">{t(label)}<select id={id+key} value={value} onChange={event=>choose(event.target.value)}>
    {Object.entries(titles).map(([key,title])=><option key={key} value={key}>{t(title)}</option>)}</select></label>;
  const step=(key:ChainStep,title:string,controls:ReactNode,off=false)=>{
    const {prepared,stored,outdated,settings}=states[key],numbers=stepNumbers(charts,chain,key),ready=filled(numbers),run=runs[key];
    return <div className="chain-step" role="group" aria-label={t(title)}>
      <div className="chain-head"><strong>{t(title)}</strong>{off?<Tag minimal>{t('Not used')}</Tag>:outdated?<OutdatedTag/>:stored&&<Tag minimal intent="success">{t('Up to date')}</Tag>}
        <Button small onClick={()=>session.openTab(screen,chain[key],id)} aria-label={t('Open the model')+': '+t(title)}>{t('Open the model')}</Button></div>
      <div className="chain-controls">{controls}</div>
      {!off&&<><dl className="chain-numbers">{numbers.map(({key,value})=><div key={key}><dt>{t(labels[key].label)}</dt><dd className={value?undefined:'chain-missing'}>{value||t('not set')}</dd></div>)}</dl>
        <label className="check"><input type="checkbox" disabled={!ready} checked={ready&&settings.confirmed} aria-label={t('The values fit this interval')+': '+t(title)} onChange={event=>{const {checked}=event.target;edit(now=>confirmStep(now,chain,key,checked));}}/>
          {t(key==='shale'?'The lines fit this interval':key==='porosity'&&porosity.settings.method==='density_neutron'?'The values fit this interval, and neutron porosity is on the scale of the same rock':'The values fit this interval')}{!ready&&' · '+t('set the numbers on the page of the model first')}</label>
        <CalculationStatus state={run} problem={prepared.problem}/></>}
    </div>;
  };
  const losses:Loss[]=[],loss=(name:string,rows:number,used:number,counts:Readonly<Record<string,number>>,reasons:Record<string,string>)=>losses.push({name,rows,used,reasons:Object.entries(counts).filter(([,count])=>count>0).map(([reason,count])=>[reasons[reason]??reason,count])});
  if(shaly&&shale.stored){const {result}=shale.stored;loss('Shale volume Vsh',result.shaleVolume.length,result.used,result.excludedCounts,shaleReasons);}
  if(porosity.stored){const {result}=porosity.stored,kind=saturation.settings.equation==='simandoux'?'effective':'total';loss(kind==='total'?'Total porosity φt':'Effective porosity φe',result.total.length,result.used[kind],result.excludedCounts[kind],porosityReasons);}
  if(saturation.stored){const {result}=saturation.stored;loss('Water saturation Sw',result.saturation.length,result.used,result.excludedCounts,saturationReasons);}
  const outdated=saturation.outdated||porosity.outdated||shaly&&shale.outdated,homeless=saturation.settings.equation==='simandoux'&&!saturation.settings.shale,made=common.beds!==undefined;
  return <ModelFrame name={name} theory={ChainTheory} theoryTitle="How the chain works" charts={chainCharts} ready={!!saturation.stored&&!!file} create={create}>
    <ModelBlock title={t('Common data')} number={1}><MatchWarning logId={chart.sourceId} beds={made}/>
      <div className="model-fields"><label>{t('Well logs')}<select value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next)edit(now=>changeFile(now,id,next));}}>
          {!file&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <BedChoice id={id} logId={chart.sourceId} beds={common.beds} choose={beds=>edit(now=>changeCommon(now,chain,{beds}))}/>
        {depth('from','Interval from, m','Depth in the file where the interval starts. It acts on all models of the chain. Choose an interval of one type of rock with one formation water.',first)}
        {depth('to','Interval to, m','Depth in the file where the interval ends. An empty field means the end of the curves.',last)}</div>
      <p className="note">{t('After a change here every step asks to confirm its numbers again.')}</p></ModelBlock>
    <ModelBlock title={t('Steps of the chain')} number={2}>
      {step('shale','Shale volume',<><label className="check"><input type="checkbox" checked={shaly} onChange={event=>{const {checked}=event.target;edit(now=>includeShale(now,chain,checked));}}/>{t('Use shale volume')}</label>
        {shaly&&choice('relation','Relation',shale.settings.relation,relationTitles,value=>edit(now=>chooseRelation(now,chain,value as ShaleRelation)))}</>,!shaly)}
      {step('porosity','Porosity',choice('method','Method',porosity.settings.method,porosityTitles,value=>edit(now=>chooseMethod(now,chain,file,value as PorosityMethod))))}
      {step('saturation','Water saturation',<>{choice('equation','Equation',saturation.settings.equation,equationTitles,value=>edit(now=>chooseEquation(now,chain,value as SaturationEquation)))}
        {homeless&&<Callout compact intent="warning">{t('Simandoux needs shale volume. Turn that step on, choose a curve of the file on the page of the model, or choose Archie.')}</Callout>}</>)}</ModelBlock>
    <ModelBlock title={t('Result')} number={3} mark={outdated&&<OutdatedTag/>}>
      {losses.length?<div className="table-scroll"><table className="model-result chain-result"><thead><tr><th>{t('Value')}</th><th>{t(made?'Beds read':'Depths read')}</th><th>{t('With a value')}</th><th>{t('Why there is no value')}</th></tr></thead>
        <tbody>{losses.map(({name,rows,used,reasons})=><tr key={name}><th scope="row">{t(name)}</th><td>{number(rows)}</td><td>{number(used)}</td><td>{reasons.map(([reason,count])=>t(reason)+': '+number(count)).join('; ')||'—'}</td></tr>)}</tbody></table></div>
        :<p className="note">{t('Here you will see how many depths each step has calculated and why the others have no value.')}</p>}</ModelBlock>
    <div className="model-block"><Button small icon="ungroup-objects" onClick={()=>session.takeApart(id)}>{t('Take the chain apart')}</Button> <span className="note">{t('The three models stay with their settings and results.')}</span></div>
  </ModelFrame>;
}
