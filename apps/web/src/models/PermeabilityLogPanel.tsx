import {unitFactor,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {useCurveNote} from '../dictionary/quantities';
import {useState} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import CoreLinkForm from '../logs/CoreLinkForm';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import {LineOptions} from './LineOptions';
import {MatchWarning} from './MatchWarning';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,useModelCharts} from './ModelFrame';
import {PermeabilityLogTheory} from './PermeabilityTheory';
import {coreOverlay,findClass,permeabilityLogChartSettings,permeabilityLogCharts,suggestPermeabilityLog} from './permeabilityLogModel';
import type {PermeabilityLogChart,PermeabilityLogSettings} from './permeabilityLogModel';
import {classRange,valueNames} from './permeabilityModel';
import {inputLine,inputModel} from './porosityModel';
import {readyPorosity} from './saturationModel';
import {usePageCalculation} from './useLogCalculation';
import {useModelContext} from './useModels';

const MD=unitFactor('absolute_permeability_m2','mD')!;
const reasonLabels:Record<string,string>={missing_porosity:'no porosity',wrong_porosity:'porosity is outside 0–1'};

/** The page of permeability along a log. The class comes from a permeability model for core. */
export default function PermeabilityLogPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage(),curveNote=useCurveNote();
  const session=useSession(),{charts}=session,chart=findChart(charts,id),{logs,permeabilityOf,permeabilityLogOf,linesFor}=useModelContext(),state=permeabilityLogOf(id);
  const prepared=state?.prepared,stored=state?.stored,calculation=usePageCalculation(id,visible),[linking,setLinking]=useState(false);
  const coreId=inputModel(state?.settings.core??''),core=coreId===undefined?undefined:permeabilityOf(coreId),overlay=core&&coreOverlay(core.source,core.settings.roles),link=state?.settings.well,linked=!!overlay&&link?.sourceId===core?.source?.id;
  const create=useModelCharts<PermeabilityLogChart>(id,screen,chart?chartName(chart,t):'',spec=>permeabilityLogChartSettings(id,spec,state!.source!,stored!,linked&&link&&overlay?{link,overlay}:undefined));
  if(!chart||!state||!prepared)return null;
  const {settings,source,outdated}=state,result=stored?.result,cores=charts.items.filter(item=>item.kind==='permeability'),models=(sourceId=chart.sourceId)=>charts.items.filter(item=>item.kind==='porosity'&&item.sourceId===sourceId&&item.porosity?.beds===undefined),ready=source?readyPorosity(source):[];
  const lines=linesFor(id,'porosity_fraction');
  const change=(patch:Partial<PermeabilityLogSettings>)=>session.updateChart(id,{permeabilityLog:{...settings,...patch}});
  /** Another interval or class can be another rock, so the user confirms again. */
  const place=(patch:Partial<PermeabilityLogSettings>)=>change({confirmed:false,...patch});
  const number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits}),percent=(value:number)=>number(value*100)+'%',short=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:3}),flow=(value:number)=>short(value/MD);
  const classes=core?.stored&&!core.outdated?core.stored.result.classes:[],chosen=findClass(classes,settings.class),named=core?valueNames[core.settings.equation]:'';
  const input=(key:'from'|'to',label:string,help:string,placeholder?:string)=><ModelField id={id+key} label={t(label)} help={t(help)}>{fieldId=>
    <input id={fieldId} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={settings[key]} onChange={event=>place({[key]:event.target.value})}/>}</ModelField>;
  const {range}=prepared,known=!settings.porosity||models().some(item=>'model:'+item.id===settings.porosity)||lines.some(({setting})=>setting===settings.porosity)||ready.some(({position})=>'curve:'+position===settings.porosity);
  const beyond=result?result.belowClass+result.aboveClass:0,used=stored?.input;
  return <ModelFrame name={chartName(chart,t)} theory={PermeabilityLogTheory} charts={permeabilityLogCharts} ready={!!result&&!!source} create={create}>
    <ModelBlock title={t('Rock class from core')} number={1}>
      <div className="model-fields"><ModelField id={id+'core'} label={t('Permeability model for core')} help={t('A calculated FZI or R35 model. It gives the line of every class. When its limits move, the class has to be chosen again.')}>{fieldId=>
          <select id={fieldId} value={settings.core} onChange={event=>place({core:event.target.value,class:null,well:undefined})}>
            <option value="" disabled>{t('Choose…')}</option>{settings.core&&!core&&<option value={settings.core}>{t('Source is gone')}</option>}
            {cores.map(item=><option key={item.id} value={'model:'+item.id}>{chartName(item,t)}</option>)}</select>}</ModelField>
        <ModelField id={id+'class'} label={t('Class of the rock')} help={t('One class for the whole interval. Porosity alone does not tell the class: take it from description of core or from other logs. A class with larger FZI or R35 gives larger permeability at the same porosity.')}>{fieldId=>
          <select id={fieldId} value={chosen<0?'':chosen} disabled={!classes.length} onChange={event=>{const {from,to}=classes[Number(event.target.value)];place({class:{from,to}});}}>
            <option value="" disabled>{t('Choose…')}</option>{classes.map((item,index)=>item.porosity&&<option key={index} value={index}>{named} {index+1}: {classRange(item,short)} {t('µm')}, {t('samples')}: {item.count}</option>)}</select>}</ModelField></div>
      {!cores.length&&<p className="note">{t('There is no permeability model for core yet. Create permeability by FZI or R35 in the catalog first.')}</p>}
      {chosen>=0&&<p className="note" role="status">{fillMessage(t('Porosity of the samples of this class: {low}–{high}%.'),{low:number(classes[chosen].porosity![0]*100),high:number(classes[chosen].porosity![1]*100)})}</p>}</ModelBlock>
    <ModelBlock title={t('Well logs')} number={2}><MatchWarning logId={chart.sourceId}/>
      <div className="model-fields"><label>{t('File')}<select value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next)session.updateChart(id,{sourceId:next.id,permeabilityLog:{...suggestPermeabilityLog([],models(next.id).map(item=>item.id)),core:settings.core,class:settings.class,pores:settings.pores}});}}>
          {!source&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <ModelField id={id+'porosity'} label={t('Porosity from')} help={t('The result of a porosity model follows its changes. A ready curve is read from the file as it is.')}>{fieldId=>
          <select id={fieldId} value={settings.porosity} onChange={event=>place({porosity:event.target.value})}>
            <option value="" disabled>{t('Choose…')}</option>{!known&&<option value={settings.porosity}>{t('Source is gone')}</option>}
            {models().map(item=><option key={item.id} value={'model:'+item.id}>{t('Model')}: {chartName(item,t)}</option>)}<LineOptions lines={lines}/>
            {ready.map(({position,name,unit,...own})=><option key={position} value={'curve:'+position}>{t('Curve of the file')}: {name}, {unitLabel(unit)}{curveNote(own)}</option>)}</select>}</ModelField>
        {inputModel(settings.porosity)!==undefined&&inputLine(settings.porosity)===undefined&&<ModelField id={id+'pores'} label={t('Which porosity')} help={t('Effective porosity leaves out water held by shale, and flow goes through the rest. Core is often measured dry, and then its porosity is closer to total. Take the one that agrees with core on the porosity model. In shaly rock total porosity gives larger permeability.')}>{fieldId=>
          <select id={fieldId} value={settings.pores} onChange={event=>place({pores:event.target.value as PermeabilityLogSettings['pores']})}><option value="effective">{t('Effective')}</option><option value="total">{t('Total')}</option></select>}</ModelField>}
        {input('from','Interval from, m','Depth in the file where the rock of this class starts. For another rock make a copy of this calculation.',range&&number(range.from,2))}
        {input('to','Interval to, m','Depth in the file where the rock of this class ends. An empty field means the end of the curve.',range&&number(range.to,2))}</div>
      {prepared.count>0&&<p className="note" role="status">{fillMessage(t('Depths in the interval: {count}'),{count:number(prepared.count)})}</p>}
      {source&&!models().length&&!ready.length&&!lines.length&&<p className="note">{t('This file has no porosity yet. Create a porosity model in the catalog first.')}</p>}
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The interval is rock of this class')}</label></ModelBlock>
    <ModelBlock title={t('Result')} number={3} mark={outdated&&<OutdatedTag/>}>
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&used&&<><div className="table-scroll"><table className="model-result model-flow"><thead><tr><th/><th>{t('10% of depths below')}</th><th>{t('Median')}</th><th>{t('90% of depths below')}</th><th>{t('Depths')}</th></tr></thead>
          <tbody><tr><th scope="row">{t('Permeability, mD')}</th><td>{flow(result.summary.p10)}</td><td>{flow(result.summary.median)}</td><td>{flow(result.summary.p90)}</td><td>{number(result.used)}</td></tr></tbody></table></div>
        {beyond>0&&<Callout compact intent="warning" className="model-beyond">{fillMessage(t('Porosity is outside the samples of the class at {count} depths, {share} of all: {below} below, {above} above. There the line goes beyond core. These depths are red on the depth plot.'),{count:number(beyond),share:percent(beyond/result.used),below:number(result.belowClass),above:number(result.aboveClass)})}</Callout>}
        {Object.keys(result.excludedCounts).length>0&&<p className="note" data-testid="model-excluded">{t('Depths without a value:')} {Object.entries(result.excludedCounts).map(([reason,count])=>t(reasonLabels[reason]??reason)+' — '+number(count)).join(', ')}.</p>}
        <p className="note">{t('This is a calculation by the line of one class. Where the rock is another one, it can be wrong many times over.')}</p></>}</ModelBlock>
    <ModelBlock title={t('Core on the depth plot')} number={4}>
      {linking&&core?.source&&overlay?<CoreLinkForm cores={[core.source]} preferred="" well={source?.logs.well??''} cancel={()=>setLinking(false)} confirm={well=>{change({well});setLinking(false);}}/>:
        linked&&link?<div className="model-check"><span>{core!.source!.name}{link.well&&' · '+link.well}</span><Button small onClick={()=>change({well:undefined})}>{t('Remove core')}</Button></div>:
        <p className="note">{t(!core?'Choose the permeability model for core first.':overlay?'Measured permeability of this well can stand beside the curve. All measurements of the well are shown, also those of other test conditions.':'The table of core has no depth with a declared unit, so its samples cannot stand on the depth plot.')} {overlay&&<Button small onClick={()=>setLinking(true)}>{t('Choose core')}</Button>}</p>}</ModelBlock>
  </ModelFrame>;
}
