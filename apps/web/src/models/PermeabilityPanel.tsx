import {useEffect,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import {calculatePermeability,presetPermeability} from '../adapters/compute/corePermeability';
import type {PermeabilityEquation,PermeabilityKind,PresetInput,PresetResult} from '../adapters/compute/corePermeability';
import type {ModelOutcome} from '../adapters/compute/pythonModel';
import {fillMessage,useLanguage} from '../i18n';
import type {Subset} from '../subsets';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,notStarted,useCalculation,useModelCharts} from './ModelFrame';
import PermeabilityTheory,{R35Theory} from './PermeabilityTheory';
import {classColors,classRange,classSubsets,compareSubsets,flowKinds,keepPermeability,micrometres,permeabilityCharts,permeabilityChartSettings,permeabilityOptions,permeabilityRoles,suggestFlow,suggestPermeability,throatLimits,valueNames} from './permeabilityModel';
import type {PermeabilityChart,PermeabilityRole,PermeabilitySettings} from './permeabilityModel';
import {useModelContext} from './useModels';
import {suggestPermeabilityLog} from './permeabilityLogModel';
import {detach} from '../workspace/viewSets';

const roleTitles:Record<PermeabilityRole,string>={sample:'Sample name',porosity:'Porosity',permeability:'Permeability',well:'Well',depth:'Depth',condition:'Test condition'};
const reasons:Record<string,string>={missing_sample:'no sample name',other_condition:'another test condition',missing_porosity:'no porosity',invalid_porosity:'porosity is outside 0–100%',missing_permeability:'no permeability',
  invalid_permeability:'permeability is not positive',conflicting_values:'different values of one sample'};

const texts:Record<PermeabilityEquation,{limits:string;help:string;preset:string;mean:string}>={
  fzi:{limits:'Limits of FZI, µm',preset:'Take from rock types',mean:'Mean FZI',help:'From one to seven numbers that go up, separated by semicolons. Each limit starts a new class. FZI is usually 0.1–20 µm: fine-grained and shaly rock has less, clean and coarse rock has more. Look for gaps on the histogram of FZI.'},
  r35:{limits:'Limits of R35, µm',preset:'Take usual pore throat sizes',mean:'Mean R35',help:'From one to seven numbers that go up, separated by semicolons. Each limit starts a new class. R35 is the radius of pore throats when mercury fills 35% of the pores. Usual limits are 0.1, 0.5, 2 and 10 µm: they divide nano-, micro-, meso-, macro- and megapores.'}};
/** Limits between discrete rock types. They come only by the button and only fill the field. */
function usePreset(data:PresetInput|undefined,rows:object|undefined,condition:string|undefined,fill:(result:PresetResult)=>void){
  // Limits are not a part of the question, so changing them keeps the answer.
  const about=useMemo(()=>({}),[rows,condition]);
  const [asked,setAsked]=useState<{about:object;reply?:ModelOutcome<PresetResult>}>(),running=useRef<AbortController>(undefined),latest=useRef(fill);
  latest.current=fill;
  useEffect(()=>()=>running.current?.abort(),[about]);
  async function start(){
    const controller=running.current=new AbortController();
    setAsked({about});
    const reply=await presetPermeability(data!,controller.signal);
    if(controller.signal.aborted)return;
    setAsked({about,reply});
    if(reply.status==='success'&&reply.result.limits.length)latest.current(reply.result);
  }
  return {current:asked?.about===about?asked:undefined,start};
}

/** The page of a permeability model for core. */
export default function PermeabilityPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage();
  const session=useSession(),chart=findChart(session.charts,id),{sources,logs,permeabilityOf}=useModelContext(),state=permeabilityOf(id);
  const prepared=state?.prepared,stored=state?.stored,fingerprint=prepared?.fingerprint??'',current=!!fingerprint&&stored?.fingerprint===fingerprint;
  const calculation=useCalculation({visible,fingerprint,current,run:signal=>calculatePermeability(prepared!.input!,signal),keep:result=>session.saveResult(id,keepPermeability(prepared!,result))});
  const create=useModelCharts<PermeabilityChart>(id,screen,chart?chartName(chart,t):'',spec=>permeabilityChartSettings(id,spec));
  const short=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:3});
  const change=(patch:Partial<PermeabilitySettings>)=>session.updateChart(id,{permeability:{...state!.settings,...patch}});
  const written=({limits}:PresetResult)=>limits.map(value=>Number(micrometres(value).toPrecision(3))).join('; ');
  const preset=usePreset(prepared?.data,prepared?.rows,state?.settings.condition,result=>change({limits:written(result),confirmed:false}));
  const source=state?.source;
  const nameOf=(number:number)=>`${valueNames[state!.settings.equation]} ${number+1}: ${classRange(stored!.result.classes[number],short)} ${t('µm')}`;
  const classes=useMemo(()=>source&&stored?classSubsets(source,state!.settings,stored,nameOf):undefined,[source,stored,state?.settings.roles,language]);
  const [before,setBefore]=useState<{subsets:readonly Subset[];made:readonly string[];ids:readonly string[]}>();
  if(!chart||!state||!prepared)return null;
  const {settings,outdated,checked}=state,result=stored?.result,r35=settings.equation==='r35',text=texts[settings.equation],number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits});
  const choice=(role:PermeabilityRole)=>{
    const options=source?permeabilityOptions(source,role):[],value=settings.roles[role],optional=role==='well'||role==='depth'||role==='condition';
    if(!options.length&&(optional||role==='sample'))return null;
    return <label key={role}>{t(roleTitles[role])}<select value={options.some(option=>option.key===value)?value:''} onChange={event=>change({confirmed:false,roles:{...settings.roles,[role]:event.target.value},...role==='condition'&&{condition:''},...role==='permeability'&&source&&{flow:suggestFlow(source,event.target.value)}})}>
      <option value="">{t(optional?'Not in the data':options.length?'Choose column':'No column with this quantity')}</option>
      {options.map(option=><option key={option.key} value={option.key}>{option.label}{option.unit&&source?.local?', '+option.unit:''}</option>)}</select></label>;
  };
  const field=(key:string,label:string,help:string,control:(id:string)=>ReactNode)=><ModelField id={id+key} label={label} help={help}>{control}</ModelField>;
  const {conditions}=prepared.rows,mixed=conditions.length>0&&conditions.length+Number(prepared.rows.rows.condition.includes(null))>1;
  const missingUnits=source?.local&&(['porosity','permeability'] as const).some(role=>!permeabilityOptions(source,role).length);
  const excluded=result?[...Object.entries(result.excludedCounts).map(([reason,count])=>fillMessage(t('Measurements left out: {count}, {reason}'),{count:number(count),reason:t(reasons[reason]??reason)})),
    ...result.repeats?[fillMessage(t('Equal repeats used once: {count}'),{count:number(result.repeats)})]:[]]:[];
  const reply=preset.current?.reply,types=reply?.status==='success'&&(!reply.result.limits.length||written(reply.result)===settings.limits)?reply.result:undefined;
  const scatter=(value:{deviation:number;factor:number}|null)=>value?<>×{short(value.factor)} <span className="note">({number(value.deviation,2)})</span></>:'—';
  const made=classes?compareSubsets(settings.subsets,session.subsets,classes.subsets):'none';
  function makeSubsets(){
    const {subsets}=session,existing=new Map(subsets.map(subset=>[subset.id,subset])),ids=result!.classes.map(()=>'');
    for(const {class:number,name,filters} of classes!.subsets){
      const old=settings.subsets[number],id=ids[number]=old&&existing.has(old)?old:crypto.randomUUID();
      session.saveSubset({id,sourceId:source!.id,name,filters},classColors[number]);
    }
    for(const old of settings.subsets)if(old&&existing.has(old)&&!ids.includes(old))session.removeSubset(old);
    setBefore({subsets:settings.subsets.flatMap(id=>existing.get(id)??[]),made:settings.subsets,ids});
    change({subsets:ids});
  }
  function returnSubsets(){
    for(const made of before!.ids)if(made&&!before!.subsets.some(subset=>subset.id===made))session.removeSubset(made);
    for(const subset of before!.subsets)session.saveSubset(subset,subset.color);
    change({subsets:before!.made});setBefore(undefined);
  }
  /** The curve is a model of its own: one for every interval with its class. */
  function createCurve(){
    const [log]=logs;
    if(!log||!session.hasRoom(screen))return;
    const pores=session.charts.items.filter(item=>item.kind==='porosity'),best=logs.find(item=>pores.some(model=>model.sourceId===item.id))??log;
    const created=session.addChart('permeabilityLog',best.id,{permeabilityLog:suggestPermeabilityLog([id],pores.filter(model=>model.sourceId===best.id).map(model=>model.id))});
    session.setViews(previous=>detach(previous,{screen,panel:created}));
    // It takes the place of this page, so its depth plot gets half of the screen.
    session.openTab(screen,created,id);
  }
  return <ModelFrame name={chartName(chart,t)} theory={r35?R35Theory:PermeabilityTheory} charts={permeabilityCharts[settings.equation]} ready={!!result} create={create}>
    <ModelBlock title={t('Data')} number={1}>
      <div className="model-fields"><label>{t('Table')}<select value={chart.sourceId} onChange={event=>{const next=sources.find(item=>item.id===event.target.value);if(next){setBefore(undefined);session.updateChart(id,{sourceId:next.id,permeability:{...suggestPermeability(next,settings.equation),limits:settings.limits}});}}}>{sources.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {permeabilityRoles.map(choice)}
        {mixed&&field('condition',t('Use the condition'),t('A sample is often measured at several pressures. Porosity and permeability fall when pressure grows, so a model takes only one condition. Choose the one closest to the formation.'),id=><select id={id} value={conditions.includes(settings.condition)?settings.condition:''} onChange={event=>change({confirmed:false,condition:event.target.value})}><option value="">{t('Choose')}</option>{conditions.map(item=><option key={item}>{item}</option>)}</select>)}
        {r35&&field('flow',t('Kind of permeability'),t('The Winland equation was made for permeability to air without correction. Permeability corrected by Klinkenberg is smaller, so it gives a smaller R35. Studio converts nothing.'),id=><select id={id} value={settings.flow} onChange={event=>change({confirmed:false,flow:event.target.value as PermeabilityKind|''})}><option value="">{t('Choose')}</option>{Object.entries(flowKinds).map(([key,label])=><option key={key} value={key}>{t(label)}</option>)}</select>)}</div>
      {r35&&settings.flow&&settings.flow!=='air'&&<Callout compact intent="warning">{t('The coefficients of Winland were found for permeability to air without correction. With another kind R35 is shifted, and usual limits may not fit.')}</Callout>}
      {missingUnits&&<p className="note">{t('A column can be chosen after its quantity and unit are declared.')} <a href="/import">{t('Quantities and units')}</a></p>}
      {checked&&<p className="note" role="status">{fillMessage(t('Checked subsets: {matched} of {total} rows'),{matched:number(checked.ids.size),total:number(checked.total)})}</p>}
      {checked?.errors.map(({name,message})=><p key={name} role="alert">{name}: {t(message)}</p>)}
      {result&&<p className="note" role="status" data-testid="model-used">{fillMessage(t('Samples used: {count}'),{count:number(result.samples.length)})}</p>}
      {excluded.length>0&&<ul className="model-excluded">{excluded.map(line=><li key={line}>{line}</li>)}</ul>}</ModelBlock>
    <ModelBlock title={t('Classes')} number={2}>
      <div className="model-fields model-limits">{field('limits',t(text.limits),t(text.help),id=>
          <input id={id} autoComplete="off" placeholder="0.5; 2" value={settings.limits} onChange={event=>change({limits:event.target.value,confirmed:false})}/>)}
        <Button small disabled={!prepared.data||!!preset.current&&!reply} loading={!!preset.current&&!reply} onClick={()=>r35?change({limits:throatLimits,confirmed:false}):void preset.start()}>{t(text.preset)}</Button></div>
      <div role="status">{types?<p className="note">{types.limits.length?fillMessage(t(types.step>1?'The samples have discrete rock types (DRT) from {low} to {high}. There are too many for separate classes, so each class takes {step} types.':'The samples have discrete rock types (DRT) from {low} to {high}. Each class is one type. Remove limits to join the rare ones.'),{low:types.types[0],high:types.types[1],step:types.step}):t('All samples have one discrete rock type. Enter a limit yourself if you see two rocks.')}</p>:
        reply&&reply.status!=='cancelled'&&reply.status!=='success'?<Callout compact intent="warning">{t(reply.status==='invalid-input'?reply.message:notStarted)}</Callout>:null}</div>
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The limits fit my rock')}</label></ModelBlock>
    <ModelBlock title={t('Result')} number={3} mark={outdated&&<OutdatedTag/>}>
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&<><div className="table-scroll"><table className="model-result model-classes"><thead><tr><th>{t('Class')}</th><th>{valueNames[settings.equation]}, {t('µm')}</th><th>{t('Samples')}</th><th>{t(text.mean)}</th><th>{t('Porosity, %')}</th><th>{t('Scatter of permeability')}</th></tr></thead>
          <tbody>{result.classes.map((item,index)=><tr key={index}><th scope="row"><span className="class-mark" style={{background:classColors[index]}} aria-hidden/>{index+1}</th><td>{classRange(item,short)}</td><td>{number(item.count)}{item.few&&<span className="note"> · {t('few')}</span>}</td><td>{item.mean===null?'—':short(micrometres(item.mean))}</td>
              <td>{item.porosity?item.porosity.map(value=>number(value*100)).filter((value,index,all)=>all.indexOf(value)===index).join('–'):'—'}</td><td>{scatter(item.scatter)}</td></tr>)}
            <tr className="model-total"><th scope="row" colSpan={2}>{t('All classes together')}</th><td>{number(result.samples.length)}</td><td/><td/><td>{scatter(result.scatter)}</td></tr>
            <tr><th scope="row" colSpan={2}>{t('One straight line')}</th><td>{number(result.samples.length)}</td><td/><td/><td>{scatter(result.straight?.scatter??null)}</td></tr></tbody></table></div>
        <p className="note">{t('Scatter shows how many times permeability usually differs from the line. The standard deviation of its decimal logarithm is in brackets.')}</p>
        <p className="note">{t('Classes are made from the measured permeability, so they almost always have less scatter than one line. It is not the error for rock whose class is unknown.')}</p></>}</ModelBlock>
    {result&&classes&&<ModelBlock title={t('Subsets by classes')} number={4}>
      {classes.problem?<p className="note">{t(classes.problem)}</p>:<>
        <p className="note" role="status">{t(made==='different'?'The subsets made before no longer match the classes.':made==='same'?'The subsets match the classes. They are in the object panel under the table.':'Every class becomes an ordinary subset of the table. It can be used on any chart, and it stays as it is when the limits change.')}</p>
        <Button small disabled={outdated||made==='same'} title={outdated?t('Wait for the calculation.'):undefined} onClick={makeSubsets}>{t(made==='different'?'Make the subsets again':'Make subsets by classes')}</Button>
        {before&&<> <Button small minimal icon="undo" onClick={returnSubsets}>{t('Undo')}</Button></>}</>}</ModelBlock>}
    {result&&<ModelBlock title={t('Permeability along the log')} number={classes?5:4}>
      <p className="note">{t(logs.length?'Porosity of a log and one of these classes give permeability at every depth. The calculation opens as a separate model, one for each interval.':'Import a LAS file with porosity, or with curves to calculate it, to get permeability at every depth.')}</p>
      <Button small disabled={!logs.length} onClick={createCurve}>{t('Calculate along the log')}</Button></ModelBlock>}
  </ModelFrame>;
}
