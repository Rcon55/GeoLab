import {BedChoice,BedNotes,OtherModels} from './BedChoice';
import {useCurveNote} from '../dictionary/quantities';
import {MatchWarning} from './MatchWarning';
import {useState} from 'react';
import {Button} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import CoreLinkForm from '../logs/CoreLinkForm';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import ChainNote from './ChainNote';
import {chainOf} from './chainModel';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,useModelCharts} from './ModelFrame';
import PorosityTheory from './PorosityTheory';
import {corePorosities,fluids,inputModel,methodCurves,parametersOf,porosityChartSettings,porosityCharts,porosityCurves,rocks,shaleCurves,suggestPorosity} from './porosityModel';
import type {PorosityChart,PorosityCurve,PorosityParameter,PorositySettings} from './porosityModel';
import {usePageCalculation} from './useLogCalculation';
import {useModelContext} from './useModels';

const curveLabels:Record<PorosityCurve,{label:string;empty:string;help:string}>={
  density:{label:'Density curve',empty:'No density curve',help:'Bulk density of the rock with its fluid. Where the hole is washed out the tool reads mud, so density is too low and porosity too high.'},
  slowness:{label:'Sonic curve',empty:'No sonic curve',help:'Slowness of the compressional wave, often DT or DTC. The shear wave, often DTS, gives a wrong porosity in this equation.'},
  neutron:{label:'Neutron curve',empty:'No neutron curve with a declared quantity',help:'Neutron porosity. Its scale must belong to the same rock as the matrix density. A limestone scale in sandstone reads too low by several percentage points. Set the quantity of the curve at import.'}};
export const porosityLabels:Record<PorosityParameter,{label:string;help:string}>={
  matrixDensity:{label:'Matrix density, g/cm³',help:'Density of the grains without pores. Usually 2.65 for quartz sandstone, 2.71 for limestone, 2.87 for dolomite. A larger value makes porosity larger. Measured grain density of core is better than a usual value.'},
  fluidDensity:{label:'Fluid density, g/cm³',help:'Density of the fluid near the hole, mostly mud filtrate. Usually 1.0–1.1 for water. A larger value makes porosity larger. Gas needs a lower value.'},
  shaleDensity:{label:'Shale density, g/cm³',help:'Density reading in a layer of pure shale of this interval. Usually 2.2–2.65. A lower value makes effective porosity smaller.'},
  matrixSlowness:{label:'Matrix slowness, µs/ft',help:'Travel time in the grains without pores. Usually 51–55.5 for sandstone, 47.5 for limestone, 43.5 for dolomite. A larger value makes porosity smaller.'},
  fluidSlowness:{label:'Fluid slowness, µs/ft',help:'Travel time in the fluid. Usually 189 for fresh water and 185 for salt water. A larger value makes porosity smaller.'},
  shaleSlowness:{label:'Shale slowness, µs/ft',help:'Sonic reading in a layer of pure shale of this interval. Usually 70–150. A larger value makes effective porosity smaller.'},
  shaleNeutron:{label:'Neutron porosity of shale, fraction',help:'Neutron reading in a layer of pure shale of this interval. Usually 0.25–0.45. A larger value makes effective porosity smaller.'},
  compaction:{label:'Compaction factor',help:'Correction for rock that is not compacted. 1 means compacted rock. In loose sand it is often shale slowness in µs/ft divided by 100. A larger value makes porosity smaller.'}};
export const porosityReasons:Record<string,string>={missing_density:'no density reading',missing_slowness:'no sonic reading',missing_neutron:'no neutron reading',not_positive:'porosity is zero or less',not_below_one:'porosity is one or more',missing_shale_volume:'no shale volume',wrong_shale_volume:'shale volume is outside 0–1'};

/** The page of a porosity model. The record of the catalog has set its method. */
export default function PorosityPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage(),curveNote=useCurveNote();
  const session=useSession(),{charts}=session,chart=findChart(charts,id),{logs,sources,porosityOf,coreOf}=useModelContext(),state=porosityOf(id);
  const prepared=state?.prepared,stored=state?.stored,[linking,setLinking]=useState(false);
  const calculation=usePageCalculation(id,visible);
  const core=state?.settings.core,coreSource=sources.find(item=>item.id===core?.sourceId),coreField=coreSource&&corePorosities(coreSource).find(field=>field.ref===core!.field),comparison=coreOf(id);
  const create=useModelCharts<PorosityChart>(id,screen,chart?chartName(chart,t):'',spec=>porosityChartSettings(id,spec,logs.find(item=>item.id===chart!.sourceId)!,stored!,core&&coreField&&{choice:core,factor:coreField.factor}));
  if(!chart||!state||!prepared)return null;
  /** A chain keeps one interval for its models, so another curve does not reset it. */
  const chain=chainOf(charts,id);
  const {settings,source,outdated}=state,{method,values}=settings,result=stored?.result,usable=sources.filter(item=>corePorosities(item).length),made=!!stored?.input.beds;
  const shales=charts.items.filter(item=>item.kind==='shale'&&item.sourceId===chart.sourceId&&item.shale?.beds===settings.beds&&(!chain||item.id===chain.chain!.shale)),ready=source?shaleCurves(source):[];
  const change=(patch:Partial<PorositySettings>)=>session.updateChart(id,{porosity:{...settings,...patch}});
  /** Other readings can belong to another rock, so the user checks the values again. */
  const place=(patch:Partial<PorositySettings>)=>change({confirmed:false,...patch});
  const number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits}),percent=(value:number)=>number(value*100)+'%';
  const fill=(patch:Partial<Record<PorosityParameter,string>>)=>change({values:{...values,...patch}});
  const sonic=method==='sonic',used=sonic?'slowness':'density' as const,matrix=sonic?'matrixSlowness':'matrixDensity' as const,fluid=sonic?'fluidSlowness':'fluidDensity' as const;
  /** A choice of usual values only fills two fields, and typing another number leaves it. */
  const preset=(label:string,help:string,choices:typeof rocks,field:'matrix'|'fluid')=><ModelField id={id+label} label={t(label)} help={t(help)}>{fieldId=>{
    const current=values[field==='matrix'?matrix:fluid],chosen=Object.keys(choices).find(key=>Number(choices[key][used])===Number(current.replace(',','.')||NaN));
    return <select id={fieldId} value={chosen??''} onChange={event=>{const {density,slowness}=choices[event.target.value];fill(field==='matrix'?{matrixDensity:density,matrixSlowness:slowness}:{fluidDensity:density,fluidSlowness:slowness});}}>
      {!chosen&&<option value="">{t(current.trim()?'Own value':'Choose…')}</option>}{Object.entries(choices).map(([key,{label,...value}])=><option key={key} value={key}>{t(label)}, {number(Number(value[used]),2)}</option>)}</select>;
  }}</ModelField>;
  const input=(key:string,label:string,help:string,value:string,write:(value:string)=>void,placeholder?:string)=><ModelField key={key} id={id+key} label={t(label)} help={t(help)}>{fieldId=>
    <input id={fieldId} disabled={!!chain&&(key==='from'||key==='to')} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={value} onChange={event=>write(event.target.value)}/>}</ModelField>;
  const {range}=prepared,model=inputModel(settings.shale),known=!settings.shale||settings.shale==='none'||shales.some(item=>item.id===model)||ready.some(({position})=>'curve:'+position===settings.shale);
  const reasons=result&&Object.entries({...result.excludedCounts.total,...result.excludedCounts.effective});
  const points=(value:number)=>(value>0?'+':'')+number(value*100);
  return <ModelFrame name={chartName(chart,t)} theory={PorosityTheory} charts={porosityCharts(method)} ready={!!result&&!!source} create={create}
    missing={({part})=>part==='core'&&!comparison?.pairs.length?'Choose core with porosity in the “Comparison with core” block first.':undefined}>
    <ModelBlock title={t('Data')} number={1}><MatchWarning logId={chart.sourceId} beds={settings.beds!==undefined}/><ChainNote chain={chain} screen={screen} id={id}/>
      <div className="model-fields"><label>{t('Well logs')}<select disabled={!!chain} value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next)session.updateChart(id,{sourceId:next.id,porosity:{...suggestPorosity(method,next,charts.items.filter(item=>item.kind==='shale'&&item.sourceId===next.id&&item.shale?.beds===undefined).map(item=>item.id)),values}});}}>
          {!source&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <BedChoice disabled={!!chain} id={id} logId={chart.sourceId} beds={settings.beds} choose={beds=>{const same=charts.items.filter(item=>item.kind==='shale'&&item.sourceId===chart.sourceId&&item.shale?.beds===beds);place({beds,...model!==undefined&&{shale:same.length===1?'model:'+same[0].id:''}});}}/>
        {methodCurves[method].map(curve=>{
          const options=source?porosityCurves(source,curve):[],{label,empty,help}=curveLabels[curve],position=settings.curves[curve];
          return <ModelField key={curve} id={id+curve} label={t(label)} help={t(help)}>{fieldId=><select id={fieldId} value={options.some(option=>option.position===position)?position:0} onChange={event=>place({curves:{...settings.curves,[curve]:Number(event.target.value)},...!chain&&{from:'',to:''}})}>
            <option value={0}>{t(options.length?'Choose a curve…':empty)}</option>{options.map(option=><option key={option.position} value={option.position}>{option.name}, {option.unit}{curveNote(option)}</option>)}</select>}</ModelField>;
        })}
        {input('from','Interval from, m','Depth in the file where the interval starts. Choose an interval of one type of rock: the values of matrix and shale act on all of it. For another layer make a copy of the model.',settings.from,from=>place({from}),range&&number(range.from,2))}
        {input('to','Interval to, m','Depth in the file where the interval ends. An empty field means the end of the curves.',settings.to,to=>place({to}),range&&number(range.to,2))}</div>
      {settings.beds!==undefined?<BedNotes source={source} count={prepared.count} start={prepared.start} positions={[...methodCurves[method].map(curve=>settings.curves[curve]),...settings.shale.startsWith('curve:')?[Number(settings.shale.slice('curve:'.length))]:[]]}/>:prepared.count>0&&<p className="note" role="status">{fillMessage(t('Depths in the interval: {count}'),{count:number(prepared.count)})}</p>}</ModelBlock>
    <ModelBlock title={t('Shale')} number={2}>
      <div className="model-fields"><ModelField id={id+'shale'} label={t('Shale volume from')} help={t('Shale holds water that does not move, so it is taken out of effective porosity. The result of another model follows its changes. Without a correction effective porosity equals total porosity.')}>{fieldId=>
        <select id={fieldId} value={settings.shale} onChange={event=>change({shale:event.target.value})}>
          <option value="" disabled>{t('Choose…')}</option>{!known&&<option value={settings.shale}>{t('Source is gone')}</option>}
          {shales.map(item=><option key={item.id} value={'model:'+item.id}>{t('Model')}: {chartName(item,t)}</option>)}
          {ready.map(({position,name,unit,...own})=><option key={position} value={'curve:'+position}>{t('Curve of the file')}: {name}, {unit}{curveNote(own)}</option>)}
          <option value="none">{t('No shale correction')}</option></select>}</ModelField></div>
      <OtherModels kind="shale" logId={chart.sourceId} beds={settings.beds}/>
      {!shales.length&&!ready.length&&<p className="note">{t('This file has no shale volume yet. Create the shale volume model in the catalog, or calculate without the correction.')}</p>}</ModelBlock>
    <ModelBlock title={t('Properties of the rock')} number={3}>
      <div className="model-fields">{preset('Rock','Fills the value of the matrix with a usual one. You can change it below.',rocks,'matrix')}{preset('Fluid','Fills the value of the fluid with a usual one. You can change it below.',fluids,'fluid')}
        {parametersOf(method,!!settings.shale&&settings.shale!=='none').map(key=>input(key,porosityLabels[key].label,porosityLabels[key].help,values[key],value=>fill({[key]:value})))}</div>
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t(method==='density_neutron'?'The values fit this interval, and neutron porosity is on the scale of the same rock':'The values fit this interval')}</label></ModelBlock>
    <ModelBlock title={t('Result')} number={4} mark={outdated&&<OutdatedTag/>}>
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&<><div className="table-scroll"><table className="model-result model-porosity"><thead><tr><th/><th>{t(made?'10% of beds below':'10% of depths below')}</th><th>{t('Median')}</th><th>{t(made?'90% of beds below':'90% of depths below')}</th><th>{t(made?'Number of beds':'Depths')}</th></tr></thead>
          <tbody>{(['total','effective'] as const).map(key=>{const summary=result.summary[key];return <tr key={key}><th scope="row">{t(key==='total'?'Total porosity φt':'Effective porosity φe')}</th>
            <td>{summary?percent(summary.p10):'—'}</td><td>{summary?percent(summary.median):'—'}</td><td>{summary?percent(summary.p90):'—'}</td><td>{number(result.used[key])}</td></tr>;})}</tbody></table></div>
        {reasons!.length>0&&<><p className="note">{t(made?'Beds without a value:':'Depths without a value:')}</p><table className="model-excluded-depths"><thead><tr><th>{t('Reason')}</th><th>φt</th><th>φe</th></tr></thead>
          <tbody>{reasons!.map(([reason])=><tr key={reason}><td>{t(porosityReasons[reason]??reason)}</td><td>{number(result.excludedCounts.total[reason]??0)}</td><td>{number(result.excludedCounts.effective[reason]??0)}</td></tr>)}</tbody></table></>}</>}</ModelBlock>
    <ModelBlock title={t('Comparison with core')} number={5}>
      {linking?<CoreLinkForm cores={usable} preferred="" well={source?.logs.well??''} cancel={()=>setLinking(false)} confirm={link=>{change({core:{...link,field:corePorosities(usable.find(item=>item.id===link.sourceId)!)[0].ref}});setLinking(false);}}/>:
        !core?<p className="note">{t(usable.length?'Core porosity of this well can be compared with the result.':'Import a table of core with depth and porosity, and set their units, to compare it with the result.')} {usable.length>0&&<Button small onClick={()=>setLinking(true)}>{t('Choose core')}</Button>}</p>:
        <><div className="model-check"><span>{coreSource?.name??t('Not loaded')}{core.well&&' · '+core.well}</span>
            {coreSource&&<label>{t('Core porosity')}<select value={core.field} onChange={event=>change({core:{...core,field:event.target.value}})}>{!coreField&&<option value={core.field}>{t('Choose…')}</option>}{corePorosities(coreSource).map(field=><option key={field.ref} value={field.ref}>{field.name}</option>)}</select></label>}
            <Button small onClick={()=>change({core:undefined})}>{t('Remove core')}</Button></div>
          {comparison&&(comparison.pairs.length?<p data-testid="core-comparison">{fillMessage(t('Compared core points: {count}. Total porosity minus core: median {median}, mean absolute difference {mae} percentage points.'),{count:number(comparison.pairs.length),median:points(comparison.median!),mae:number(comparison.mae!*100)})}</p>:<p role="status">{t(made?'No core point falls into a calculated bed.':'No core point falls on the calculated depths.')}</p>)}
          {comparison&&<p className="note">{fillMessage(t('Not compared: {outside} outside the interval, {empty} where the model has no porosity, {unread} without one depth and one value.'),{outside:number(comparison.outside),empty:number(comparison.empty),unread:number(comparison.unread)})} {t(made?'Each point is compared with the value of its bed. Points on a boundary and outside the beds are left out.':'Each point is compared with the nearest depth of the log, without shifting depths. Core depth and log depth can differ by a metre or more, so the difference is approximate.')}</p>}</>}</ModelBlock>
  </ModelFrame>;
}
