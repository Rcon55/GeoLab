import {useState} from 'react';
import type {ReactNode} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import {calculateRelative} from '../adapters/compute/relativePermeability';
import type {EndName,FitWeights,RelativeCurve,RelativePhase} from '../adapters/compute/relativePermeability';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,useCalculation,useModelCharts} from './ModelFrame';
import ModelHelp from './ModelHelp';
import {LetTheory,RelativeTheory} from './RelativeTheory';
import {branchLabel,curveLabel,endNames,keepRelative,lastPoints,phaseColor,phaseNames,phasePairs,references,relativeChartSettings,relativeCharts,relativeOptions,relativeRoles,samplesOf,shapeNames,suggestRelative} from './relativeModel';
import type {PhasePair,Reference,RelativeChart,RelativeRole,RelativeSettings} from './relativeModel';
import {useModelContext} from './useModels';

const reasons:Record<string,string>={missing_sample:'no sample name',missing_saturation:'no saturation',saturation_out_of_range:'saturation is outside 0–100%',missing_value:'no relative permeability',negative_value:'relative permeability is negative',
  beyond_residual:'saturation is beyond the residual saturations'};
const refusals:Record<string,string>={missing_end:'The column has no value of an end point.',conflicting_end:'An end point has different values in one test.',wrong_residuals:'The sum of the residual saturations is 100% or more.',
  no_end_point:'Nothing was measured at the residual saturation of the other phase. Type the end of the curve or take the residual saturation from the last point.',zero_end:'The end of the curve is zero.',few_points:'Fewer than three points between the residual saturations.',few_points_let:'Fewer than five points between the residual saturations.'};
const shapeHelp:Record<'L'|'E'|'T',string>={
  L:'Shapes the lower part of the curve, near the residual saturation of the phase. From 1. A larger L keeps the curve low for longer.',
  E:'Moves the steep part of the curve. Above zero. At 1 it is near the middle, and a larger E shifts it towards the end of the curve.',
  T:'Shapes the upper part of the curve, near its end. Usually from 0.5. A larger T makes the curve flatter there.'};
const endHelp:Record<'s1r'|'s2r'|'kr',string>={
  s1r:'Saturation at which the first phase stops flowing. For water it is usually 10–35%. In the pair of oil and gas it is residual oil together with connate water. A larger value makes the exponent smaller.',
  s2r:'Saturation at which the second phase stops flowing. Residual oil after water is usually 15–40%. A test can end before the true residual is reached, so the last point may be too high.',
  kr:'Relative permeability where the other phase has its residual saturation: the highest point of the curve. It can be above 1 when values are divided by permeability to a phase.'};

/** The page of a relative permeability model. */
export default function RelativePanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage();
  const session=useSession(),chart=findChart(session.charts,id),{sources,relativeOf}=useModelContext(),state=relativeOf(id),[sample,setSample]=useState('');
  const prepared=state?.prepared,stored=state?.stored,fingerprint=prepared?.fingerprint??'',current=!!fingerprint&&stored?.fingerprint===fingerprint;
  const calculation=useCalculation({visible,fingerprint,current,run:signal=>calculateRelative(prepared!.input!,signal),keep:result=>session.saveResult(id,keepRelative(prepared!,state!.settings,result))});
  const create=useModelCharts<RelativeChart>(id,screen,chart?(sample?sample+' · ':'')+chartName(chart,t):'',spec=>relativeChartSettings(id,stored!.pair,spec));
  if(!chart||!state||!prepared)return null;
  const {settings,source,outdated,checked}=state,isLet=settings.equation==='let',shapeOf=shapeNames[settings.equation],result=stored?.result,byHand=settings.input==='typed',phases=phaseNames(settings.pair);
  const number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits}),short=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:3});
  const change=(patch:Partial<RelativeSettings>)=>session.updateChart(id,{relativePermeability:{...settings,...patch}}),ask=(patch:Partial<RelativeSettings>)=>change({confirmed:false,...patch});
  const titles:Record<RelativeRole,string>={sample:t('Sample name'),saturation:t('Saturation'),kr1:`kr: ${t(phases[0]).toLowerCase()}`,kr2:`kr: ${t(phases[1]).toLowerCase()}`,branch:t('Branch of the test'),experiment:t('Experiment')};
  const choice=(role:RelativeRole)=>{
    const options=source?relativeOptions(source,role):[],value=settings.roles[role],optional=role!=='sample'&&role!=='saturation';
    if(!options.length&&(role==='sample'||role==='branch'||role==='experiment'))return null;
    return <label key={role}>{titles[role]}<select value={options.some(option=>option.key===value)?value:''} onChange={event=>ask({roles:{...settings.roles,[role]:event.target.value}})}>
      <option value="">{t(!options.length?'No column with this quantity':optional?'Not in the data':'Choose column')}</option>
      {options.map(option=><option key={option.key} value={option.key}>{option.label}{option.unit&&source?.local?', '+option.unit:''}</option>)}</select></label>;
  };
  const field=(key:string,label:string,help:string,control:(id:string)=>ReactNode)=><ModelField id={id+key} label={label} help={help}>{control}</ModelField>;
  const input=(key:string,label:string,help:string,value:string,write:(value:string)=>void)=>field(key,label,help,id=><input id={id} inputMode="decimal" autoComplete="off" value={value} onChange={event=>write(event.target.value)}/>);
  const endTitle=(name:EndName)=>name==='s1r'||name==='s2r'?`${t('Residual saturation')}: ${t(phases[name==='s1r'?0:1]).toLowerCase()}, %`:`${t('End of the curve')}: ${t(phases[name==='kr1'?0:1]).toLowerCase()}`;
  const endText=(name:EndName)=>t(endHelp[name==='s1r'||name==='s2r'?name:'kr']);
  const setEnd=(name:EndName,patch:Partial<RelativeSettings['ends'][EndName]>)=>ask({ends:{...settings.ends,[name]:{...settings.ends[name],...patch}}});
  const end=(name:EndName)=>{
    const {from,value}=settings.ends[name],options=source?relativeOptions(source,name).filter(option=>source.local&&option.key!==settings.roles.saturation&&option.key!==settings.roles.kr1&&option.key!==settings.roles.kr2):[],known=from===''||from==='last'||from==='typed'||options.some(option=>option.key===from);
    return <div className="model-end" key={name}>{field(name,endTitle(name),endText(name),id=><select id={id} value={known?from:''} onChange={event=>setEnd(name,{from:event.target.value})}>
        <option value="">{t('Choose')}</option><option value="last">{t('From the last point of the test')}</option><option value="typed">{t('Typed value')}</option>{options.map(option=><option key={option.key} value={option.key}>{option.label}{option.unit?', '+option.unit:''}</option>)}</select>)}
      {from==='typed'&&<input inputMode="decimal" autoComplete="off" aria-label={endTitle(name)+': '+t('Typed value').toLowerCase()} value={value} onChange={event=>setEnd(name,{value:event.target.value})}/>}</div>;
  };
  const used=endNames.filter(name=>name==='s1r'||name==='s2r'||!!source&&relativeOptions(source,name).some(option=>option.key===settings.roles[name])),last=settings.ends.s1r.from==='last'||settings.ends.s2r.from==='last';
  const pairField=field('pair',t('Pair of phases'),t('The first phase gives the axis of the charts: water, or all the liquid in the pair of oil and gas. It is an agreement about the axis. It says nothing about wettability.'),id=><select id={id} value={settings.pair} onChange={event=>ask({pair:event.target.value as PhasePair|'',axis:''})}><option value="">{t('Choose')}</option>{Object.entries(phasePairs).map(([key,{label}])=><option key={key} value={key}>{t(label)}</option>)}</select>);
  const missingUnits=source?.local&&(!relativeOptions(source,'saturation').length||!relativeOptions(source,'kr1').length);
  const excluded=result?Object.entries(result.excludedCounts).map(([reason,count])=>fillMessage(t('Measurements left out: {count}, {reason}'),{count:number(count),reason:t(reasons[reason]??reason)})):[];
  const names=result?samplesOf(result):[],shown=names.includes(sample)?sample:'';
  const fitted=result?.curves.filter(curve=>curve.shape)??[],refused=result?.curves.filter(curve=>!curve.shape)??[],total=(key:'zeros'|'aboveOne'|'wrongWay')=>result?.curves.reduce((sum,curve)=>sum+(curve[key]??0),0)??0;
  const places=(value:number|null)=>value===null?'—':number(value*100);
  const shifted=({shifted}:RelativeCurve)=>!shifted||shifted.every(value=>value===null)?'—':shifted.map(value=>value===null?'—':short(value)).join(' / ');
  const typedFields=<div className="model-fields">{pairField}{endNames.map(name=><div key={name}>{input('typed-'+name,endTitle(name),endText(name),settings.ends[name].value,value=>change({ends:{...settings.ends,[name]:{...settings.ends[name],value}}}))}</div>)}
    {isLet?([1,2] as const).flatMap(phase=>(['L','E','T'] as const).map(name=><div key={name+phase}>{input(name+phase,`${name}: ${t(phases[phase-1]).toLowerCase()}`,t(shapeHelp[name]),settings.shapes[`${name}${phase}`],value=>change({shapes:{...settings.shapes,[name+phase]:value}}))}</div>)):(['n1','n2'] as const).map((name,index)=><div key={name}>{input(name,`${t('Exponent n')}: ${t(phases[index]).toLowerCase()}`,t('Shows how fast relative permeability falls towards the residual saturation. Usually from 1 to 6. At 1 the curve is a straight line, and a larger exponent bends it down.'),settings[name],value=>change({[name]:value}))}</div>)}</div>;
  const mark=({bound,loose}:{bound?:string[];loose?:string[]},name:string)=>bound?.includes(name)?<span className="note"> · {t('stopped at its limit')}</span>:loose?.includes(name)&&<span className="note"> · {t('poorly determined')}</span>;
  const rivals=isLet?fitted.filter(curve=>curve.rival):[],better=rivals.filter(curve=>curve.rival!.clear).length,scale=stored?.weights??'log';
  const against=rivals.length>0&&<><h4>{t('LET against Corey')}</h4>
    <p role="status" data-testid="let-check">{better?fillMessage(t('LET describes the points better than Corey in {better} of {count} curves. For the others Corey is enough.'),{better:number(better),count:number(rivals.length)}):t('The data do not distinguish LET and Corey. Corey is enough: it has fewer parameters.')}</p>
    <div className="table-scroll"><table className="model-result model-rivals"><thead><tr><th>{t('Test')}</th><th>{t('Phase')}</th><th>{t('Error of LET')}</th><th>{t('Error of Corey')}</th><th>{t('n by Corey')}</th><th>{t('Chance gain')}</th><th>{t('Which one')}</th></tr></thead>
      <tbody>{rivals.map(({rival,adjusted,...curve},index)=><tr key={index}><th scope="row">{curveLabel(curve,result!.curves,t)}</th><td><span className="class-mark" style={{background:phaseColor(stored!.pair,curve.phase)}} aria-hidden/>{t(phasePairs[stored!.pair].phases[curve.phase-1])}</td><td>{number(adjusted![scale],3)}</td><td>{number(rival!.adjusted[scale],3)}</td><td>{short(rival!.shape.n!)}</td><td>{rival!.chance<.001?'<'+number(.1)+'%':number(rival!.chance*100)+'%'}</td><td>{rival!.clear?'LET':t('Corey is enough')}</td></tr>)}</tbody></table></div>
    <p className="note">{t('Both equations are fitted to the same points. Their errors take the number of parameters into account. “Chance gain” is how often random scatter alone would give LET such an advantage: below 5% LET is preferred.')}</p></>;
  const commons=result?.common??[],times=(error:number)=>'×'+number(10**error,2),held=new Map<string,number[]>();
  for(const [index,group] of commons.entries())if(group.shape)for(const {sample,errors} of group.held){const row=held.get(sample)??commons.map(()=>NaN);row[index]=errors.log;held.set(sample,row);}
  const worst=[...held].map(([sample,errors])=>({sample,errors,largest:Math.max(...errors.filter(Number.isFinite))})).sort((a,b)=>b.largest-a.largest),groupName=(group:typeof commons[number])=>[branchLabel(group.branch,t),t(phasePairs[stored!.pair].phases[group.phase-1])].filter(Boolean).join(' · ');
  const commonBlock=!byHand&&<ModelBlock title={t('Common curve')} number={4}>
    <div className="model-check"><label className="check"><input type="checkbox" checked={settings.common} onChange={event=>change({common:event.target.checked})}/>{t('Fit one curve to all samples')}</label><ModelHelp label={t('Common curve')}>{t('One set of parameters for all samples of a branch. Saturation is normalized and kr is divided by the end of its curve, so samples with different ends can be put together. Every test weighs the same. Use it for samples of one rock type: check subsets in the tree to choose them.')}</ModelHelp></div>
    {settings.common&&commons.some(group=>group.shape)&&<><div className="table-scroll"><table className="model-result model-common"><thead><tr><th>{t('Curve')}</th>{shapeOf.map(name=><th key={name}>{name==='n'?t('Exponent n'):name}</th>)}<th>{t('Samples')}</th><th>{t('Own curves')}</th><th>{t('Common curve')}</th><th>{t('Without the sample')}</th></tr></thead>
        <tbody>{commons.map((group,index)=>group.shape&&<tr key={index}><th scope="row"><span className="class-mark" style={{background:phaseColor(stored!.pair,group.phase)}} aria-hidden/>{groupName(group)}</th>{shapeOf.map(name=><td key={name}>{short(group.shape[name]!)}{mark(group,name)}</td>)}<td>{number(group.samples)}</td><td>{times(group.own.log)}</td><td>{times(group.errors.log)}</td><td>{times(group.check.log)}</td></tr>)}</tbody></table></div>
      <p className="note">{t('The last three columns show how many times calculated kr usually differs from the measured one: by the curve of each sample, by the common curve, and by the common curve of the other samples. The last one is the error to expect for a new sample. Its end points still have to be known.')}</p>
      <h4>{t('Error when the sample is left out')}</h4>
      <div className="table-scroll"><table className="model-result model-held"><thead><tr><th>{t('Sample')}</th>{commons.map((group,index)=>group.shape&&<th key={index}>{groupName(group)}</th>)}</tr></thead>
        <tbody>{worst.slice(0,20).map(({sample,errors})=><tr key={sample}><th scope="row">{sample}</th>{commons.map((group,index)=>group.shape&&<td key={index}>{Number.isFinite(errors[index])?times(errors[index]):'—'}</td>)}</tr>)}</tbody></table></div>
      {worst.length>20&&<p className="note">{fillMessage(t('The 20 samples with the largest errors of {count} are shown.'),{count:number(worst.length)})}</p>}</>}
    {settings.common&&commons.some(group=>!group.shape)&&<p className="note">{t('No common curve, because only one sample is fitted:')} {commons.filter(group=>!group.shape).map(groupName).join(', ')}.</p>}</ModelBlock>;
  return <ModelFrame name={chartName(chart,t)} theory={isLet?LetTheory:RelativeTheory} charts={relativeCharts(settings,shown,commons.some(group=>group.shape))} ready={!!result&&(result.points.length>0)!==byHand} create={create}
    about={names.length>1&&<div className="model-narrow">{field('sample',t('Samples on new charts'),t('Curves of many samples cover one another. Choose one sample, then press a button of a chart.'),id=><select id={id} value={shown} onChange={event=>setSample(event.target.value)}><option value="">{t('All samples')}</option>{names.map(name=><option key={name}>{name}</option>)}</select>)}</div>}>
    <ModelBlock title={t('Data')} number={1}>
      <div className="model-forms" role="radiogroup" aria-label={t('What the curves are made from')}>{([['data','Measurements of core'],['typed','Parameters without measurements']] as const).map(([value,label])=><label className="check" key={value}><input type="radio" name={id+'input'} checked={settings.input===value} onChange={()=>ask({input:value})}/>{t(label)}</label>)}</div>
      {byHand?typedFields:<>
      <div className="model-fields"><label>{t('Table')}<select value={chart.sourceId} onChange={event=>{const next=sources.find(item=>item.id===event.target.value);if(next)session.updateChart(id,{sourceId:next.id,relativePermeability:{...suggestRelative(next,settings.equation),pair:settings.pair,weights:settings.weights}});}}>{!source&&<option value={chart.sourceId}>{t('Choose')}</option>}{sources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {pairField}{relativeRoles.map(choice)}
        {field('axis',t('Saturation in the data'),t('The charts use the saturation of the first phase. When the data hold the other one, it is subtracted from 100%.'),id=><select id={id} value={settings.axis} disabled={!settings.pair} onChange={event=>ask({axis:event.target.value?Number(event.target.value) as RelativePhase:''})}><option value="">{t('Choose')}</option>{phases.map((phase,index)=><option key={phase} value={index+1}>{t(settings.pair==='oil-gas'&&index===0?'Liquid: oil and connate water':phase)}</option>)}</select>)}
        {field('reference',t('Values are divided by'),t('Relative permeability is permeability to a phase divided by a chosen permeability. Look for it in the laboratory report. Studio does not convert one kind into another, so do not mix them in one table.'),id=><select id={id} value={settings.reference} onChange={event=>ask({reference:event.target.value as Reference|''})}><option value="">{t('Choose')}</option>{Object.entries(references).map(([key,label])=><option key={key} value={key}>{t(label)}</option>)}</select>)}</div>
      {missingUnits&&<p className="note">{t('A column can be chosen after its quantity and unit are declared.')} <a href="/import">{t('Quantities and units')}</a></p>}
      {checked&&<p className="note" role="status">{fillMessage(t('Checked subsets: {matched} of {total} rows'),{matched:number(checked.ids.size),total:number(checked.total)})}</p>}
      {checked?.errors.map(({name,message})=><p key={name} role="alert">{name}: {t(message)}</p>)}
      {result&&<p className="note" role="status" data-testid="model-used">{fillMessage(t('Fitted curves: {curves}. Samples: {samples}'),{curves:number(fitted.length),samples:number(names.length)})}</p>}
      {excluded.length>0&&<ul className="model-excluded">{excluded.map(line=><li key={line}>{line}</li>)}</ul>}</>}
      <Callout compact intent="warning">{t('Capillary end effects make measured relative permeability too low. They are not corrected here: ask the laboratory whether its values are. Wettability is not inferred from the curves.')}</Callout></ModelBlock>
    {!byHand&&<ModelBlock title={t('End points')} number={2}>
      <div className="model-fields">{used.map(end)}</div>
      <Button small onClick={()=>ask({ends:{...settings.ends,...lastPoints}})}>{t('Take all from the last points')}</Button>
      {last&&<p className="note">{t('The last point is not always the limit: with more flow the true residual saturation can be lower.')}</p>}
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The phases and the end points fit my data')}</label></ModelBlock>}
    <ModelBlock title={t('Result')} number={byHand?2:3} mark={outdated&&<OutdatedTag/>}>
      {!byHand&&<div className="model-narrow">{field('weights',t('The fit compares'),t('Logarithms give small values near the residual saturation the same weight as large ones. Plain values describe the upper part of the curve better. The error is shown in both ways.'),id=><select id={id} value={settings.weights} onChange={event=>change({weights:event.target.value as FitWeights})}><option value="log">{t('logarithms of kr')}</option><option value="linear">{t('values of kr')}</option></select>)}</div>}
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&stored&&fitted.some(curve=>curve.points!==undefined)&&<><div className="table-scroll"><table className="model-result model-relative"><thead><tr><th>{t('Test')}</th><th>{t('Phase')}</th>{shapeOf.map(name=><th key={name}>{name==='n'?t('Exponent n'):name}</th>)}<th>{t('Residual saturations, %')}</th><th>{t('End of the curve')}</th><th>{t('Points')}</th><th>{t('Error of log₁₀ kr')}</th><th>{t('Error of kr')}</th><th>{t(isLet?'L when the residual is ∓2%':'n when the residual is ∓2%')}</th></tr></thead>
          <tbody>{fitted.map((curve,index)=><tr key={index}><th scope="row">{curveLabel(curve,result.curves,t)}</th><td><span className="class-mark" style={{background:phaseColor(stored.pair,curve.phase)}} aria-hidden/>{t(phasePairs[stored.pair].phases[curve.phase-1])}</td>{shapeOf.map(name=><td key={name}>{short(curve.shape![name]!)}{mark(curve,name)}</td>)}
            <td>{places(curve.s1r)} / {places(curve.s2r)}</td><td>{short(curve.end!)}</td><td>{curve.points}</td><td>{number(curve.errors!.log,3)}</td><td>{number(curve.errors!.linear,3)}</td><td>{shifted(curve)}</td></tr>)}</tbody></table></div>
        <p className="note">{isLet?t('The last column shows L when the residual saturation of the phase is 2 percentage points smaller and larger. A poorly determined parameter can be twice as large or as small with almost the same error.'):t('The last column shows the exponent when the residual saturation of the phase is 2 percentage points smaller and larger. A large difference means that the residual saturation decides more than the points do.')}</p>
        {against}</>}
      {refused.length>0&&<ul className="model-excluded">{refused.map((curve,index)=><li key={index}>{curveLabel(curve,result!.curves,t)}, {t(phasePairs[stored!.pair].phases[curve.phase-1]).toLowerCase()}: {t(refusals[isLet&&curve.reason==='few_points'?'few_points_let':curve.reason!]??curve.reason!)}</li>)}</ul>}
      {total('wrongWay')>0&&<p className="note">{fillMessage(t('Steps where relative permeability changes the wrong way: {count}. The points stay in the fit.'),{count:number(total('wrongWay'))})}</p>}
      {total('zeros')>0&&<p className="note">{fillMessage(t('Zero values: {count}. They are not in the fit, and a logarithmic chart cannot show them.'),{count:number(total('zeros'))})}</p>}
      {total('aboveOne')>0&&<p className="note">{fillMessage(t('Values above 1: {count}. This is possible when they are divided by permeability to a phase.'),{count:number(total('aboveOne'))})}</p>}</ModelBlock>
    {commonBlock}
  </ModelFrame>;
}
