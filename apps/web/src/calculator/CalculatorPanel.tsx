import {useEffect,useMemo,useRef,useState} from 'react';
import {Button} from '@blueprintjs/core';
import {formulaMessages,languageVersion} from '../../../../src/geolab/curve_formula.ts';
import type {FormulaError} from '../../../../src/geolab/curve_formula.ts';
import {logUnit,readOwnUnit,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {useQuantities,useUnits} from '../dictionary/quantities';
import {fillMessage,useLanguage} from '../i18n';
import {BedChoice} from '../models/BedChoice';
import {MatchWarning} from '../models/MatchWarning';
import {ModelBlock,ModelField,ModelFrame,OutdatedTag,useModelCharts} from '../models/ModelFrame';
import {useModelContext} from '../models/useModels';
import {layeringName} from '../picking/layering';
import {addColumns,maxColumns} from '../picking/readings';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import CalculatorHelp from './CalculatorHelp';
import {calculatorChartSettings,calculatorCharts,changeText,chooseSource,curveKey,inputCurves,inputUnits,insertCurve,moveCalculator,orders,readsBeds,resultUnit,resultUnits,similarCurve} from './calculatorModel';
import type {CalculatorChart,CalculatorInput,CalculatorResult,CalculatorSettings,InputCurve} from './calculatorModel';
import './calculator.css';

/** The page of own formulas. Results are ready at once, so nothing has to be started. */
export default function CalculatorPanel({id,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage(),session=useSession(),{charts}=session,chart=findChart(charts,id),{logs,calculatedLogs,calculatorOf,calculatorCurves}=useModelContext(),state=calculatorOf(id);
  const curves=useMemo(()=>calculatorCurves(id),[calculatorCurves,id]),{choices}=useQuantities(),unitsOf=useUnits();
  const quantities=useMemo(()=>choices.filter(item=>resultUnits(item.id).length),[choices]);
  const field=useRef<HTMLTextAreaElement>(null),cursor=useRef<number>(undefined);
  const stored=state?.settings.text??'',[draft,setDraft]=useState(stored),committed=useRef(stored);
  // The text can be changed elsewhere, for example by opening a project.
  if(stored!==committed.current){committed.current=stored;setDraft(stored);}
  const create=useModelCharts<CalculatorChart>(id,screen,chart?chartName(chart,t):'',spec=>{
    const logOf=(logId:string)=>calculatedLogs.find(log=>log.id===logId);
    return calculatorChartSettings(spec,logOf('model:'+id+':log')!,state!.calculation,key=>{const [,model,position]=/^(?:model:(.+)|curve):(\d+)$/.exec(key)??[],log=model===undefined?state!.source:logOf('model:'+model+':log');return log&&{log,position:Number(position)};});
  });
  const change=(settings:CalculatorSettings)=>{committed.current=settings.text;session.updateChart(id,{calculator:settings});};
  const divisions=session.interpretation.layerings.filter(item=>item.logId===chart?.sourceId);
  /** The only division of the file is clear. */
  const divided=(settings:CalculatorSettings):CalculatorSettings=>settings.beds===undefined&&settings.division===undefined&&divisions.length===1&&readsBeds(settings.text)?{...settings,division:divisions[0].id}:settings;
  const commit=(text=draft)=>{if(state&&text!==committed.current)change(divided(changeText(state.settings,text,curves)));};
  const leave=useRef(commit);
  leave.current=commit;
  // Calculation waits for a short pause in typing.
  useEffect(()=>{if(draft===committed.current)return;const timer=setTimeout(()=>leave.current(),300);return ()=>clearTimeout(timer);},[draft]);
  useEffect(()=>()=>leave.current(),[]);
  useEffect(()=>{if(cursor.current===undefined)return;const at=cursor.current;cursor.current=undefined;field.current?.focus();field.current?.setSelectionRange(at,at);},[draft]);
  if(!chart||!state)return null;
  const {settings,source,rows,problem,calculation:{formula,inputs,lines,waiting,stopped},outdated}=state,{beds,division}=settings,functions=readsBeds(settings.text),{options,circular}=curves,name=chartName(chart,t);
  const number=(value:number)=>value.toLocaleString(language),short=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:4});
  const label=(option:InputCurve)=>option.name+(option.unit?', '+unitLabel(option.unit):'');
  const groups=[{title:t('Curves of the file'),items:options.filter(({model})=>model===undefined)},...[...new Set(options.flatMap(({model})=>model??[]))].map(model=>({title:model,items:options.filter(item=>item.model===model)}))].filter(({items})=>items.length);
  const list=groups.map(({title,items})=><optgroup key={title} label={title}>{items.map(item=><option key={item.key} value={item.key} disabled={circular.has(item.key)}>{label(item)}{circular.has(item.key)?' · '+fillMessage(t('closes a circle: {names}'),{names:circular.get(item.key)!}):''}</option>)}</optgroup>);
  const setInput=(name:string,next:(input:CalculatorInput)=>CalculatorInput)=>change({...settings,inputs:settings.inputs.map(input=>input.name===name?next(input):input)});
  const choose=(name:string,key:string)=>{const option=options.find(item=>item.key===key);if(option&&!circular.has(key))setInput(name,input=>chooseSource(input,option));};
  const setResult=(name:string,patch:Partial<CalculatorResult>)=>change({...settings,results:settings.results.map(result=>result.name===name?{...result,...patch}:result)});
  function insert(key:string){
    const option=options.find(item=>item.key===key),area=field.current;
    if(!option||!area)return;
    const next=insertCurve(settings,draft,area.selectionStart,area.selectionEnd,option,curves);
    cursor.current=next.at;setDraft(next.settings.text);change(next.settings);
  }
  function show({line,column}:FormulaError){
    const at=draft.split('\n').slice(0,line-1).reduce((sum,row)=>sum+row.length+1,0)+column-1;
    field.current?.focus();field.current?.setSelectionRange(at,Math.min(draft.length,at+1));
  }
  const message=({code,name}:FormulaError)=>fillMessage(t(formulaMessages[code]),{name});
  const unread=inputs.flatMap(({name,unread})=>unread?[{name,unread}]:[]),reading=divisions.find(item=>item.id===beds),byHand=inputs.reduce((sum,{manual})=>sum+(manual?.length??0),0),outside=lines.some(line=>line.bedded||line.outside>0);
  const unitChoices=(quantity:string,present:string,allowed:readonly string[])=>unitsOf(quantity,present).filter(({code})=>allowed.includes(code)||code===present||readOwnUnit(code));
  return <ModelFrame own name={name} theory={CalculatorHelp} theoryTitle="How to write a formula" charts={calculatorCharts} ready={lines.some(({count})=>count>0)} create={create}>
    <ModelBlock title={t('Well logs')} number={1}><MatchWarning logId={chart.sourceId} beds={beds!==undefined} functions={functions}/>
      <div className="model-fields"><label>{t('File')}<select value={chart.sourceId} onChange={event=>{
          const next=logs.find(item=>item.id===event.target.value);
          if(next&&source)session.updateChart(id,{sourceId:next.id,calculator:moveCalculator(settings,options,inputCurves(next,next.logs.depthsM.length,curveKey))});
        }}>{!source&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <BedChoice id={id} logId={chart.sourceId} beds={beds} choose={beds=>change({...settings,beds,division:beds===undefined?division:undefined})}/>
        {beds===undefined&&(functions||division!==undefined)&&<ModelField id={id+'division'} label={t('Beds for functions of a bed')} help={t('mean, median, geomean, low and high read all samples of a bed of this division and give one value to the whole bed.')}>{fieldId=>
          <select id={fieldId} value={division??''} onChange={event=>change({...settings,division:event.target.value||undefined})}><option value="" disabled>{t('Choose…')}</option>{division!==undefined&&!divisions.some(item=>item.id===division)&&<option value={division}>{t('Source is gone')}</option>}
            {divisions.map(item=><option key={item.id} value={item.id}>{layeringName(item,t)}</option>)}</select>}</ModelField>}</div>
      {functions&&beds===undefined&&!divisions.length&&<p className="note" role="note">{t('This file has no division into beds yet. Mark bed boundaries on its depth tracks first.')}</p>}
      {problem&&<p className="note" role="note">{t(problem)}</p>}
      {rows?.beds&&<p className="note" role="status" data-testid="model-beds">{fillMessage(t('Beds: {count}. Values set by hand: {manual}.'),{count:number(rows.beds.rows.length),manual:number(byHand)})}{rows.beds.skipped>0&&' '+fillMessage(t('Beds marked as not interpreted: {count}.'),{count:number(rows.beds.skipped)})}</p>}
      {(rows?.beds||lines.some(({bedded})=>bedded))&&<p className="note" data-testid="formula-order">{t('Order')}: {t(rows?.beds?orders.readings:orders.depths)}. {t('The other order gives other numbers.')}</p>}
      {unread.length>0&&reading&&<p className="model-check"><span>{fillMessage(t('No readings in this division: {names}.'),{names:unread.map(({name})=>name).join(', ')})}</span>
        <Button small disabled={reading.readings.columns.length+unread.length>maxColumns} onClick={()=>session.changeLayers(reading.id,now=>({...now,readings:addColumns(now.readings,unread.map(({unread})=>unread))}))}>{t('Take readings')}</Button></p>}</ModelBlock>
    <ModelBlock title={t('Formulas')} number={2}>
      <div className="formula-tools"><label>{t('Insert a curve')}<select value="" disabled={!options.length} onChange={event=>insert(event.target.value)}><option value="" disabled>{t('Choose…')}</option>{list}</select></label>
        <span className="note">{t('One line makes one curve: name = expression')}</span></div>
      <textarea ref={field} className="formula-text" aria-label={t('Formulas')} aria-invalid={formula.errors.length>0} aria-describedby={id+'errors'} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" maxLength={60000} rows={Math.min(24,Math.max(6,draft.split('\n').length+1))}
        placeholder={'phi = (2.65 - RHOB) / (2.65 - 1.00)'} value={draft} onChange={event=>setDraft(event.target.value)} onBlur={()=>commit()}/>
      <div role="status" id={id+'errors'} data-testid="formula-errors">{formula.errors.length>0&&<ul className="formula-errors">{formula.errors.slice(0,10).map(error=><li key={error.line+':'+error.column}>
        <Button small minimal intent="danger" icon="error" className="formula-place" onClick={()=>show(error)}>{fillMessage(t('Line {line}, place {column}'),{line:error.line,column:error.column})}</Button> {message(error)}</li>)}
        {formula.errors.length>10&&<li className="note">{fillMessage(t('More mistakes: {count}'),{count:formula.errors.length-10})}</li>}</ul>}</div>
      {settings.language!==languageVersion&&<p className="note" role="note">{t('The formulas were written for another version of the language.')}</p>}</ModelBlock>
    <ModelBlock title={t('Inputs')} number={3}>
      {inputs.length?<div className="table-scroll"><table className="formula-table" data-testid="formula-inputs"><thead><tr><th>{t('Name')}</th><th>{t('Curve')}</th><th>{t('Unit in the formula')}</th></tr></thead><tbody>{inputs.map(input=>{
        const {name,source:key,unit,curve,problem,plain}=input,units=curve?inputUnits(curve):[],similar=key?undefined:similarCurve(name,options.filter(item=>!circular.has(item.key)));
        return <tr key={name}><th scope="row">{name}</th>
          <td><select aria-label={t('Curve')+': '+name} value={key} onChange={event=>choose(name,event.target.value)}><option value="" disabled>{t('Choose…')}</option>{key&&!options.some(item=>item.key===key)&&<option value={key}>{t('Source is gone')}</option>}{list}</select>
            {!key&&<p className="note" role="note">{similar?<>{fillMessage(t('There is no curve {name}, but there is {other}.'),{name,other:similar.name})} <Button small onClick={()=>choose(name,similar.key)}>{fillMessage(t('Take {name}'),{name:similar.name})}</Button></>:t('Choose the curve for this name.')}</p>}
            {problem&&!input.unread&&<p className="note" role="note">{t(problem)}</p>}{input.outdated&&<p className="note" role="note">{t('This source has changed and is not calculated again yet.')}</p>}</td>
          <td>{curve&&(plain?<span className="note">{t('Numbers as they are')}: {unitLabel(curve.unit)||t('no unit')}. {t('The unit is not in the dictionary.')}</span>:
            <select aria-label={t('Unit in the formula')+': '+name} value={unit} onChange={event=>setInput(name,input=>({...input,unit:event.target.value}))}>{unitChoices(curve.quantity,unit,units).map(({code,label})=><option key={code} value={code}>{label}</option>)}</select>)}</td></tr>;
      })}</tbody></table></div>:<p className="note">{t('Names that no line calculates appear here. Choose a curve and a unit for each.')}</p>}</ModelBlock>
    <ModelBlock title={t('Result')} number={4} mark={outdated&&<OutdatedTag/>}>
      {lines.length>0&&<div className="table-scroll"><table className="formula-table" data-testid="formula-results"><thead><tr><th>{t('Curve')}</th><th>{t('Quantity')}</th><th>{t('Unit')}</th><th className="formula-number">{t(rows?.beds?'Number of beds':'Depths')}</th><th className="formula-number">{t('Smallest')}</th><th className="formula-number">{t('Largest')}</th><th className="formula-number">{t('No input')}</th><th className="formula-number">{t('Formula gives no value')}</th>{outside&&<th className="formula-number">{t('Outside beds')}</th>}</tr></thead>
        <tbody>{lines.map(({name,quantity,unit,count,min,max,missing,failed,outside:beyond})=>{const units=unitChoices(quantity,unit,resultUnits(quantity)).filter(({code})=>logUnit(quantity,resultUnit(quantity,code))!==undefined);
          return <tr key={name}><th scope="row">{name}</th>
            <td><select aria-label={t('Quantity')+': '+name} value={quantity} onChange={event=>{const next=event.target.value,allowed=resultUnits(next);setResult(name,{quantity:next,unit:!next||allowed.includes(unit)?unit:allowed[0]??''});}}><option value="">{t('Not declared')}</option>{quantities.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></td>
            <td>{quantity?<select aria-label={t('Unit')+': '+name} value={unit} onChange={event=>setResult(name,{unit:event.target.value})}>{units.map(({code,label})=><option key={code} value={code}>{label}</option>)}</select>:
              <input aria-label={t('Unit')+': '+name} value={unit} maxLength={24} autoComplete="off" onChange={event=>setResult(name,{unit:event.target.value})}/>}</td>
            <td className="formula-number">{number(count)}</td><td className="formula-number">{count?short(min):'—'}</td><td className="formula-number">{count?short(max):'—'}</td><td className="formula-number">{number(missing)}</td><td className="formula-number">{number(failed)}</td>{outside&&<td className="formula-number">{number(beyond)}</td>}</tr>;})}</tbody></table></div>}
      {waiting.map(({name,inputs})=><p key={name} className="note" role="note">{fillMessage(t('{name} waits for: {inputs}.'),{name,inputs:inputs.join(', ')})}</p>)}
      {stopped.map(({name,problem,names})=><p key={name} className="note" role="note">{fillMessage(t(problem),{name,names:names.join(', ')})}</p>)}
      {!lines.length&&!waiting.length&&!stopped.length&&<p className="note">{t('Curves appear here as soon as a line is complete.')}</p>}
      {lines.length>0&&<p className="note">{t('Curves are on the depths of the file and change together with the formula and its inputs. Studio does not check whether the formula suits this rock.')}</p>}</ModelBlock>
  </ModelFrame>;
}
