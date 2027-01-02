import type {ReactNode} from 'react';
import {Button,Callout,Menu,MenuItem,Popover,Tag} from '@blueprintjs/core';
import type {PorosityMethod} from '../adapters/compute/logPorosity';
import type {SaturationEquation} from '../adapters/compute/waterSaturation';
import type {ShaleRelation} from '../adapters/compute/shaleVolume';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import type {ChartObject,Charts} from '../workspace/screens';
import {BedChoice} from './BedChoice';
import ChainTheory from './ChainTheory';
import {chainChecks,chainInput,changeCommon,compareSettings,changeFile,chooseEquation,chooseMethod,chooseRelation,confirmStep,filled,includeShale,stepNumbers,usesShale} from './chainModel';
import type {ChainCheck,ChainSettings,ChainSide,ChainStep} from './chainModel';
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

type ChainChart=Omit<SaturationChart,'part'>&{part:'log'|'chain';/** The other chain of a comparison. */other?:string};
const chainCharts:readonly ChainChart[]=[{title:'Depth plot of the chain',kind:'tracks',part:'log'},{title:'Table of the chain',kind:'table',part:'chain'}];
const labels:Record<string,{label:string}>={clean:{label:'Clean line, gAPI'},shale:{label:'Shale line, gAPI'},...porosityLabels,...saturationLabels};
const curveLabels:Record<string,string>={gammaRay:'Gamma ray',density:'Density',slowness:'Slowness',neutron:'Neutron porosity',resistivity:'Resistivity'};
const checkHints:Record<ChainCheck['title'],string>={Curves:'They were chosen again by their quantities.','Lines of gamma ray':'They depend on the tool and on the well.','Formation water':'Its resistivity depends on salinity and temperature.',Shale:'Take readings of pure shale in this well.','Rock and fluid':'They can stay when the rock and the drilling fluid are the same.'};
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
  /** The result of a chain with the models that it was made from. */
  const sideOf=(own:ChainSettings):ChainSide|undefined=>{
    const [volumes,pores,water]=[shaleOf(own.shale)?.stored,porosityOf(own.porosity)?.stored,saturationOf(own.saturation)?.stored];
    if(!water)return undefined;
    const volume=inputModel(water.input.shale)??inputModel(pores?.input.shale??'');
    return {model:own.saturation,stored:water,inputs:{...pores&&{porosity:{id:own.porosity,stored:pores}},...volume===own.shale&&volumes&&{shale:{id:own.shale,stored:volumes}}}};
  };
  const others=charts.items.filter(item=>item.chain&&item.id!==id&&item.sourceId===chart.sourceId&&saturationOf(item.chain.saturation)?.stored);
  const create=useModelCharts<ChainChart>(chain.saturation,screen,name,({title,kind,part,other})=>{
    const own=sideOf(chain)!,source=logs.find(item=>item.id===chart.sourceId)!;
    return part!=='log'?new Map():other?compareSettings(source,own,sideOf(findChart(charts,other)!.chain!)!):saturationChartSettings(chain.saturation,{title,kind,part},source,own.stored,own.inputs);
  },id);
  function open(made:string|undefined){if(made)session.openTab(screen,made,id);}
  const wells=logs.filter(item=>item.id!==chart.sourceId),{origin}=chain;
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
  const checks=origin?chainChecks(charts,chain,file):[];
  return <ModelFrame name={name} theory={ChainTheory} theoryTitle="How the chain works" charts={[...chainCharts,...others.map((item):ChainChart=>({title:t('Compare with')+': '+chartName(item,t),kind:'tracks',part:'log',other:item.id}))]} ready={!!saturation.stored&&!!file} create={create}>
    <ModelBlock title={t('Common data')} number={1}><MatchWarning logId={chart.sourceId} beds={made}/>
      <div className="model-fields"><label>{t('Well logs')}<select value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next)edit(now=>changeFile(now,id,next));}}>
          {!file&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <BedChoice id={id} logId={chart.sourceId} beds={common.beds} choose={beds=>edit(now=>changeCommon(now,chain,{beds}))}/>
        {depth('from','Interval from, m','Depth in the file where the interval starts. It acts on all models of the chain. Choose an interval of one type of rock with one formation water.',first)}
        {depth('to','Interval to, m','Depth in the file where the interval ends. An empty field means the end of the curves.',last)}</div>
      {origin&&<p className="note">{fillMessage(t('The first numbers came from {chain}, well {file}.'),origin)}</p>}
      {origin&&checks.length>0&&<Callout compact intent="warning" title={t('Check for this well')}><ol className="chain-checks">{checks.map(({title,items})=><li key={title}><strong>{t(title)}.</strong> {items.map(({key,value})=>t(curveLabels[key]??labels[key].label)+': '+(value||t('not set'))).join('; ')}. {t(checkHints[title])}</li>)}</ol></Callout>}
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
    <ModelBlock title={t('This chain')}><div className="chain-actions">
      <Button small icon="duplicate" title={t('A variant with its own models. Change it and compare both on one depth plot.')} onClick={()=>{if(session.hasRoom(screen))open(session.duplicateChart(id,name=>fillMessage(t('{name} (copy)'),{name})));}}>{t('Make a copy')}</Button>
      <Popover placement="bottom-start" disabled={!wells.length} content={<Menu aria-label={t('Apply to another well')}>{wells.map(item=><MenuItem key={item.id} text={item.name} onClick={()=>{if(session.hasRoom(screen))open(session.applyChainTo(id,item,{chain:name,file:file?.name??''}));}}/>)}</Menu>}>
        <Button small icon="exchange" rightIcon="caret-down" disabled={!wells.length}>{t('Apply to another well')}</Button></Popover>
      <Button small icon="ungroup-objects" title={t('The three models stay with their settings and results.')} onClick={()=>session.takeApart(id)}>{t('Take the chain apart')}</Button></div>
      <p className="note">{t(wells.length?'Another well gets a new chain with these methods and numbers. You confirm every step before it is calculated.':'To apply the chain to another well, import its LAS file.')}</p></ModelBlock>
  </ModelFrame>;
}
