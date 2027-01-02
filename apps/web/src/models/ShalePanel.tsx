import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {BedChoice,BedNotes} from './BedChoice';
import {useCurveNote} from '../dictionary/quantities';
import {MatchWarning} from './MatchWarning';
import {useMemo} from 'react';
import type {ReactNode} from 'react';
import {Button} from '@blueprintjs/core';
import type {ShaleRelation} from '../adapters/compute/shaleVolume';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import ChainNote from './ChainNote';
import {chainOf} from './chainModel';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,useModelCharts} from './ModelFrame';
import ShaleTheory from './ShaleTheory';
import {gammaRayCurves,lineHint,prepareShale,relationTitles,shaleChartSettings,shaleCharts,shaleRelations,suggestShale} from './shaleModel';
import type {ShaleChart,ShaleSettings} from './shaleModel';
import {usePageCalculation} from './useLogCalculation';
import {useModelContext} from './useModels';

/** The page of a shale volume model: one curve of one file and one interval. */
export default function ShalePanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage(),curveNote=useCurveNote();
  const session=useSession(),chart=findChart(session.charts,id),{logs,shaleOf}=useModelContext(),state=shaleOf(id);
  const prepared=state?.prepared,stored=state?.stored;
  const calculation=usePageCalculation(id,visible);
  const create=useModelCharts<ShaleChart>(id,screen,chart?chartName(chart,t):'',spec=>shaleChartSettings(id,spec,logs.find(item=>item.id===chart!.sourceId)!,stored!));
  const beds=state?.settings.beds!==undefined,file=beds?logs.find(item=>item.id===chart?.sourceId):undefined,sampled=useMemo(()=>file&&state?prepareShale(file,state.settings).readings:undefined,[file,state]);
  if(!chart||!state||!prepared)return null;
  /** A chain keeps one interval for its models, so another curve does not reset it. */
  const chain=chainOf(session.charts,id);
  const {settings,source,outdated}=state,options=source?gammaRayCurves(source):[],hint=lineHint(sampled??prepared.readings),result=stored?.result,made=!!stored?.input.beds;
  const change=(patch:Partial<ShaleSettings>)=>session.updateChart(id,{shale:{...settings,...patch}});
  /** Other readings need other lines, so the user checks them again. */
  const place=(patch:Partial<ShaleSettings>)=>change({confirmed:false,...patch});
  const number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits}),percent=(value:number)=>number(value*100)+'%';
  const field=(key:string,label:string,help:string,control:(id:string)=>ReactNode)=><ModelField id={id+key} label={label} help={help}>{control}</ModelField>;
  const input=(key:'from'|'to'|'clean'|'shale',label:string,help:string,write:(value:string)=>void,placeholder?:string)=>field(key,label,help,id=>
    <input id={id} disabled={!!chain&&(key==='from'||key==='to')} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={settings[key]} onChange={event=>write(event.target.value)}/>);
  const {range}=prepared,readings=prepared.readings.filter(value=>value!==null).length;
  return <ModelFrame name={chartName(chart,t)} theory={ShaleTheory} charts={shaleCharts} ready={!!result&&!!source} create={create}>
    <ModelBlock title={t('Data')} number={1}><MatchWarning logId={chart.sourceId} beds={settings.beds!==undefined}/><ChainNote chain={chain} screen={screen} id={id}/>
      <div className="model-fields"><label>{t('Well logs')}<select disabled={!!chain} value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next)session.updateChart(id,{sourceId:next.id,shale:{...settings,...suggestShale(next),relation:settings.relation,beds:undefined}});}}>
          {!source&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <BedChoice disabled={!!chain} id={id} logId={chart.sourceId} beds={settings.beds} choose={beds=>place({beds})}/>
        <label>{t('Gamma ray curve')}<select value={options.some(option=>option.position===settings.curve)?settings.curve:0} onChange={event=>place({curve:Number(event.target.value),...!chain&&{from:'',to:''}})}>
          <option value={0}>{t(options.length?'Choose a curve…':'No curve in gAPI')}</option>{options.map(option=><option key={option.position} value={option.position}>{option.name}, {unitLabel(option.unit)}{curveNote(option)}</option>)}</select></label>
        {input('from',t('Interval from, m'),t('Depth in the file where the interval starts. Choose an interval of one type of rock: the lines act on all of it. For another layer make a copy of the model.'),from=>place({from}),range&&number(range.from,2))}
        {input('to',t('Interval to, m'),t('Depth in the file where the interval ends. An empty field means the end of the curve.'),to=>place({to}),range&&number(range.to,2))}</div>
      {beds?<BedNotes source={source} count={prepared.readings.length} start={prepared.start} positions={[settings.curve]}/>:readings>0&&<p className="note" role="status">{fillMessage(t('Readings in the interval: {count}'),{count:number(readings)})}</p>}</ModelBlock>
    <ModelBlock title={t('Shale volume')} number={2}>
      <div className="model-fields">{field('relation',t('Relation'),t('Turns the gamma ray index into shale volume. The linear one gives the largest volume, the others give less at the same reading. Choose by the age of the rock or by core.'),id=>
          <select id={id} value={settings.relation} onChange={event=>change({relation:event.target.value as ShaleRelation})}>{shaleRelations.map(key=><option key={key} value={key}>{t(relationTitles[key])}</option>)}</select>)}
        {input('clean',t('Clean line, gAPI'),t('Reading in a layer without shale. Usually 15–60 gAPI. A larger value makes the shale volume of the whole interval smaller.'),clean=>change({clean}))}
        {input('shale',t('Shale line, gAPI'),t('Reading in shale. Usually 90–200 gAPI. A larger value makes the shale volume smaller. Feldspar and uranium raise gamma ray without shale, so check it against core.'),shale=>change({shale}))}</div>
      {hint&&<p className="model-check">{fillMessage(t('5% of the readings are below {clean} gAPI and 95% are below {shale} gAPI.'),{clean:number(hint.clean),shale:number(hint.shale)})} <Button small onClick={()=>place({clean:String(hint.clean),shale:String(hint.shale)})}>{t('Use as the lines')}</Button></p>}
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The lines fit this interval')}</label></ModelBlock>
    <ModelBlock title={t('Result')} number={3} mark={outdated&&<OutdatedTag/>}>
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&<><div className="table-scroll"><table className="model-result model-shale"><thead><tr><th/><th>{t(made?'10% of beds below':'10% of depths below')}</th><th>{t('Median')}</th><th>{t(made?'90% of beds below':'90% of depths below')}</th></tr></thead>
          <tbody><tr><th scope="row">Vsh</th><td>{percent(result.summary.p10)}</td><td>{percent(result.summary.median)}</td><td>{percent(result.summary.p90)}</td></tr></tbody></table></div>
        <p className="note" data-testid="model-used">{fillMessage(t(made?'Calculated beds: {used}. Without a reading: {missing}.':'Calculated depths: {used}. Without a reading: {missing}.'),{used:number(result.used),missing:number(result.excludedCounts.missing_gamma_ray??0)})}</p>
        <p className="note">{fillMessage(t('Readings outside the lines: {below} below the clean line, taken as 0, and {above} above the shale line, taken as full shale.'),{below:number(result.belowClean),above:number(result.aboveShale)})}</p></>}</ModelBlock>
  </ModelFrame>;
}
