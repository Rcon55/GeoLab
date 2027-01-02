import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {BedChoice,BedNotes,OtherModels} from './BedChoice';
import {useCurveNote} from '../dictionary/quantities';
import {LineOptions} from './LineOptions';
import {MatchWarning} from './MatchWarning';
import {useEffect,useRef,useState} from 'react';
import {Button,Callout,Spinner} from '@blueprintjs/core';
import {suggestWaterResistivity} from '../adapters/compute/waterSaturation';
import type {SaturationEquation,WaterInput,WaterResult} from '../adapters/compute/waterSaturation';
import type {ModelOutcome} from '../adapters/compute/pythonModel';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import ChainJoin from './ChainJoin';
import ChainNote from './ChainNote';
import {chainOf} from './chainModel';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,notStarted,useModelCharts} from './ModelFrame';
import SaturationTheory from './SaturationTheory';
import {inputModel,shaleCurves} from './porosityModel';
import {equationTitles,parametersOf,prepareWater,readyPorosity,resistivityCurves,saturationChartSettings,saturationCharts,suggestSaturation,waterShale} from './saturationModel';
import type {Chain,SaturationChart,SaturationParameter,SaturationSettings} from './saturationModel';
import {usePageCalculation} from './useLogCalculation';
import {useModelContext} from './useModels';

export const saturationLabels:Record<SaturationParameter,{label:string;help:string}>={
  a:{label:'Factor a',help:'Tortuosity factor of the formation factor a / φ^m. Usually 0.6–1. Archie used 1. A larger value makes saturation larger.'},
  m:{label:'Exponent m',help:'Cementation exponent. Usually 1.8–2.0 for sandstone, about 1.3 for loose sand, 2 and more for carbonates with separate vugs. A larger value makes saturation larger.'},
  n:{label:'Exponent n',help:'Saturation exponent. Usually about 2 for water-wet rock, more for oil-wet rock. A larger value moves saturation toward 1. It is measured on core.'},
  waterResistivity:{label:'Water resistivity Rw, Ω·m',help:'Resistivity of formation water at the temperature of the formation. Usually 0.02–1 Ω·m: salt water has less, fresh water has more. A larger value makes saturation larger. Use a water sample, or the hint below.'},
  shaleResistivity:{label:'Shale resistivity, Ω·m',help:'Resistivity reading in a layer of pure shale of this interval. Usually 1–10 Ω·m. A lower value makes saturation smaller where there is shale.'}};
export const saturationReasons:Record<string,string>={missing_resistivity:'no resistivity reading',resistivity_not_positive:'resistivity is zero or less',missing_porosity:'no porosity',wrong_porosity:'porosity is outside 0–1',missing_shale_volume:'no shale volume',wrong_shale_volume:'shale volume is outside 0–1'};

type Estimate={key:string;reply?:ModelOutcome<WaterResult>};
/** Apparent water resistivity of an interval. It starts only by the button and is never stored. */
function useEstimate(input:WaterInput|undefined){
  const [estimate,setEstimate]=useState<Estimate>(),running=useRef<AbortController>(undefined),key=input?JSON.stringify(input):'';
  useEffect(()=>()=>running.current?.abort(),[key]);
  async function start(){
    const controller=running.current=new AbortController();
    setEstimate({key});
    const reply=await suggestWaterResistivity(input!,controller.signal);
    if(!controller.signal.aborted)setEstimate({key,reply});
  }
  // Another interval or porosity makes the old answer meaningless.
  return {current:estimate?.key===key?estimate:undefined,start};
}

/** The page of a water saturation model. */
export default function SaturationPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage(),curveNote=useCurveNote();
  const session=useSession(),{charts}=session,chart=findChart(charts,id),{logs,saturationOf,porosityOf,shaleOf,supplyFor,linesFor}=useModelContext(),state=saturationOf(id);
  const prepared=state?.prepared,stored=state?.stored,calculation=usePageCalculation(id,visible);
  const chosenPorosity=inputModel(state?.settings.porosity??''),porosityModel=chosenPorosity===undefined?undefined:porosityOf(chosenPorosity),shaleOfPorosity=porosityModel?.settings.shale;
  const water=visible&&state?.source?prepareWater(state.source,state.settings,supplyFor(state.source.id,state.settings.beds),shaleOfPorosity):undefined,waterInput=water&&'input' in water?water.input:undefined,estimate=useEstimate(waterInput);
  const create=useModelCharts<SaturationChart>(id,screen,chart?chartName(chart,t):'',spec=>{
    const from=stored!.input,porosityId=inputModel(from.porosity),porosity=porosityId===undefined?undefined:porosityOf(porosityId)?.stored,volume=from.shale!=='none'?from.shale:porosity?.input.shale??'none',shaleId=inputModel(volume),shale=shaleId===undefined?undefined:shaleOf(shaleId)?.stored;
    const chain:Chain={...porosity&&{porosity:{id:porosityId!,stored:porosity}},...shale&&{shale:{id:shaleId!,stored:shale}}};
    return saturationChartSettings(id,spec,logs.find(item=>item.id===chart!.sourceId)!,stored!,chain);
  });
  if(!chart||!state||!prepared)return null;
  /** A chain keeps one interval for its models, so another curve does not reset it. */
  const chain=chainOf(charts,id);
  const {settings,source,outdated}=state,{equation,values}=settings,shaly=equation==='simandoux',result=stored?.result,options=source?resistivityCurves(source):[],made=!!stored?.input.beds;
  const models=(kind:'porosity'|'shale',sourceId=chart.sourceId,/** Null means by depth. */beds:string|null=settings.beds??null)=>charts.items.filter(item=>item.kind===kind&&item.sourceId===sourceId&&(!chain||item.id===chain.chain![kind])&&(item[kind]?.beds??null)===beds);
  const lines={porosity:linesFor(id,'porosity_fraction',settings.beds),shale:linesFor(id,'shale_volume_fraction',settings.beds)};
  const change=(patch:Partial<SaturationSettings>)=>session.updateChart(id,{saturation:{...settings,...patch}});
  /** Other readings can belong to another rock, so the user checks the values again. */
  const place=(patch:Partial<SaturationSettings>)=>change({confirmed:false,...patch});
  const number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits}),percent=(value:number)=>number(value*100)+'%',ohms=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:3});
  const input=(key:string,label:string,help:string,value:string,write:(value:string)=>void,placeholder?:string)=><ModelField key={key} id={id+key} label={t(label)} help={t(help)}>{fieldId=>
    <input id={fieldId} disabled={!!chain&&(key==='from'||key==='to')} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={value} onChange={event=>write(event.target.value)}/>}</ModelField>;
  /** A model of the same file or a ready curve. */
  const from=(key:'porosity'|'shale',label:string,help:string)=>{
    const made=models(key),ready=!source?[]:key==='shale'?shaleCurves(source):readyPorosity(source),value=settings[key],known=!value||made.some(item=>'model:'+item.id===value)||lines[key].some(({setting})=>setting===value)||ready.some(({position})=>'curve:'+position===value);
    return <ModelField id={id+key} label={t(label)} help={t(help)}>{fieldId=><select id={fieldId} disabled={!!chain&&key==='porosity'} value={value} onChange={event=>place({[key]:event.target.value})}>
      <option value="" disabled>{t('Choose…')}</option>{!known&&<option value={value}>{t('Source is gone')}</option>}
      {made.map(item=><option key={item.id} value={'model:'+item.id}>{t('Model')}: {chartName(item,t)}</option>)}<LineOptions lines={lines[key]}/>
      {ready.map(({position,name,unit,...own})=><option key={position} value={'curve:'+position}>{t('Curve of the file')}: {name}, {unitLabel(unit)}{curveNote(own)}</option>)}</select>}</ModelField>;
  };
  const {range}=prepared,limited=waterShale(settings,shaleOfPorosity)!==undefined,reply=estimate.current?.reply,hint=reply?.status==='success'?reply.result:undefined;
  const nothing=source&&(!models('porosity').length&&!readyPorosity(source).length&&!lines.porosity.length?'This file has no porosity yet. Create a porosity model in the catalog first.':shaly&&!models('shale').length&&!shaleCurves(source).length&&!lines.shale.length?'This file has no shale volume yet. Create the shale volume model in the catalog first, or choose Archie.':undefined);
  const mixed=shaly&&!!shaleOfPorosity&&!!settings.shale&&shaleOfPorosity!==settings.shale;
  return <ModelFrame name={chartName(chart,t)} theory={SaturationTheory} charts={saturationCharts} ready={!!result&&!!source} create={create}>
    <ModelBlock title={t('Data')} number={1}><MatchWarning logId={chart.sourceId} beds={settings.beds!==undefined}/><ChainNote chain={chain} screen={screen} id={id}/>{!chain&&source&&<ChainJoin id={id} screen={screen}/>}
      <div className="model-fields"><label>{t('Well logs')}<select disabled={!!chain} value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next)session.updateChart(id,{sourceId:next.id,saturation:{...suggestSaturation(next,models('porosity',next.id,null).map(item=>item.id),models('shale',next.id,null).map(item=>item.id)),equation,values}});}}>
          {!source&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <BedChoice disabled={!!chain} id={id} logId={chart.sourceId} beds={settings.beds} choose={beds=>{
          /** A model that reads other values cannot stay the input. */
          const fit=(kind:'porosity'|'shale')=>{const same=models(kind,chart.sourceId,beds??null);return inputModel(settings[kind])===undefined?{}:{[kind]:same.length===1?'model:'+same[0].id:''};};
          place({beds,...fit('porosity'),...fit('shale')});}}/>
        <ModelField id={id+'equation'} label={t('Equation')} help={t('Archie is for clean rock and reads total porosity. Simandoux takes the current through shale into account and reads effective porosity, shale volume and shale resistivity. In shaly rock Archie gives too much water.')}>{fieldId=>
          <select id={fieldId} value={equation} onChange={event=>place({equation:event.target.value as SaturationEquation})}>{Object.entries(equationTitles).map(([key,title])=><option key={key} value={key}>{t(title)}</option>)}</select>}</ModelField>
        <ModelField id={id+'resistivity'} label={t('Resistivity curve')} help={t('Resistivity of rock that the mud has not changed: a deep laterolog or induction curve. Shallow curves read the zone with mud filtrate and give a wrong saturation.')}>{fieldId=>
          <select id={fieldId} value={options.some(option=>option.position===settings.resistivity)?settings.resistivity:0} onChange={event=>place({resistivity:Number(event.target.value),...!chain&&{from:'',to:''}})}>
            <option value={0}>{t(options.length?'Choose a curve…':'No curve in Ω·m')}</option>{options.map(option=><option key={option.position} value={option.position}>{option.name}, {unitLabel(option.unit)}{curveNote(option)}</option>)}</select>}</ModelField>
        {from('porosity',shaly?'Effective porosity from':'Total porosity from',shaly?'Simandoux reads effective porosity. A porosity model gives it on its own. A ready curve must be effective porosity: Studio cannot check that.':'Archie reads total porosity. A porosity model gives it on its own. A ready curve must be total porosity: Studio cannot check that.')}
        {shaly&&from('shale','Shale volume from','Shale conducts current, so a part of low resistivity belongs to it and not to water. The result of another model follows its changes.')}
        {input('from','Interval from, m','Depth in the file where the interval starts. Choose an interval of one type of rock with one formation water: the values act on all of it. For another layer make a copy of the model.',settings.from,from=>place({from}),range&&number(range.from,2))}
        {input('to','Interval to, m','Depth in the file where the interval ends. An empty field means the end of the curves.',settings.to,to=>place({to}),range&&number(range.to,2))}</div>
      {settings.beds!==undefined?<><BedNotes source={source} count={prepared.count} start={prepared.start} positions={[settings.resistivity,...[settings.porosity,...shaly?[settings.shale]:[]].filter(item=>item.startsWith('curve:')).map(item=>Number(item.slice('curve:'.length)))]}/><OtherModels kind="porosity" logId={chart.sourceId} beds={settings.beds}/></>:prepared.count>0&&<p className="note" role="status">{fillMessage(t('Depths in the interval: {count}'),{count:number(prepared.count)})}</p>}
      {settings.beds===undefined&&nothing&&<p className="note">{t(nothing)}</p>}
      {mixed&&<Callout compact intent="warning">{t('The porosity model takes shale volume from another source than this model. The two corrections for shale do not agree.')}</Callout>}</ModelBlock>
    <ModelBlock title={t('Properties of the rock and water')} number={2}>
      <div className="model-fields">{parametersOf(equation).map(key=>input(key,saturationLabels[key].label,saturationLabels[key].help,values[key],value=>change({values:{...values,[key]:value}})))}</div>
      <details className="model-water"><summary>{t('Estimate Rw from a water-bearing interval')}</summary>
        <div className="model-fields">{input('waterFrom','Water from, m','Depth where an interval filled only with water starts. You decide that there is no oil or gas in it: the log alone does not prove it.',settings.water.from,from=>change({water:{...settings.water,from}}))}
          {input('waterTo','Water to, m','Depth where the interval filled only with water ends.',settings.water.to,to=>change({water:{...settings.water,to}}))}
          {limited&&input('waterShale','Shale volume at most, fraction','Depths with more shale are left out, because shale lowers resistivity. Usually 0.1–0.3.',settings.water.shale,shale=>change({water:{...settings.water,shale}}))}
          <Button disabled={!waterInput||!!estimate.current&&!reply} onClick={()=>void estimate.start()}>{t('Estimate')}</Button></div>
        <div role="status">{estimate.current&&!reply?<Spinner size={16}/>:reply&&reply.status!=='success'?<Callout compact intent="warning">{t(reply.status==='invalid-input'?reply.message:notStarted)}</Callout>:
          hint?<p className="model-check" data-testid="water-hint"><span>{fillMessage(t(settings.beds!==undefined?'Apparent Rw: median {median} Ω·m, 80% of beds from {low} to {high}. Beds: {used}, left out for shale: {shale}.':'Apparent Rw: median {median} Ω·m, 80% of depths from {low} to {high}. Depths: {used}, left out for shale: {shale}.'),{median:ohms(hint.summary.median),low:ohms(hint.summary.p10),high:ohms(hint.summary.p90),used:number(hint.used),shale:number(hint.aboveShaleLimit)})}</span>
            <Button small onClick={()=>place({values:{...values,waterResistivity:String(Number(hint.summary.median.toPrecision(3)))}})}>{t('Use as Rw')}</Button></p>:
          water&&'problem' in water?<p className="note">{t(water.problem)}</p>:null}</div></details>
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The values fit this interval')}</label></ModelBlock>
    <ModelBlock title={t('Result')} number={3} mark={outdated&&<OutdatedTag/>}>
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&<><div className="table-scroll"><table className="model-result model-saturation"><thead><tr><th/><th>{t(made?'10% of beds below':'10% of depths below')}</th><th>{t('Median')}</th><th>{t(made?'90% of beds below':'90% of depths below')}</th><th>{t(made?'Number of beds':'Depths')}</th></tr></thead>
          <tbody><tr><th scope="row">Sw, {t(equationTitles[result.equation])}</th><td>{percent(result.summary.p10)}</td><td>{percent(result.summary.median)}</td><td>{percent(result.summary.p90)}</td><td>{number(result.used)}</td></tr></tbody></table></div>
        {result.aboveOne>0&&<Callout compact intent="warning" className="model-above">{fillMessage(t(made?'Above 100%: {count} beds, {share} of all. The values are kept as they are. Usually Rw is too high, or porosity, a and m do not fit the rock.':'Above 100%: {count} depths, {share} of all. The values are kept as they are. Usually Rw is too high, or porosity, a and m do not fit the rock.'),{count:number(result.aboveOne),share:percent(result.aboveOne/result.used)})}</Callout>}
        {Object.keys(result.excludedCounts).length>0&&<p className="note" data-testid="model-excluded">{t(made?'Beds without a value:':'Depths without a value:')} {Object.entries(result.excludedCounts).map(([reason,count])=>t(saturationReasons[reason]??reason)+' — '+number(count)).join(', ')}.</p>}</>}</ModelBlock>
  </ModelFrame>;
}
