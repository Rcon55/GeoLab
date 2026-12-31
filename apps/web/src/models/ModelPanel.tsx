import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {Button,Callout,Spinner,Tag} from '@blueprintjs/core';
import {calculateLeverett} from '../adapters/compute/leverett';
import type {LeaveOut,LeverettForm} from '../adapters/compute/leverett';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart,modelSourceId} from '../workspace/screens';
import ModelHelp from './ModelHelp';
import LeverettTheory from './LeverettTheory';
import {fluidSystems,keepResult,leverettForms,risesWithPressure,roleOptions,suggestRoles,worstSamples} from './leverettModel';
import type {FluidSystem,LeverettSettings,Phase,Role} from './leverettModel';
import {chartSettings,formStyles,formTitles,leverettCharts} from './modelTables';
import type {ModelChart} from './modelTables';
import {useModelContext} from './useModels';
import './models.css';

const roleTitles:Record<Role,string>={sample:'Sample name',porosity:'Porosity',permeability:'Permeability',pressure:'Capillary pressure',saturation:'Saturation',branch:'Branch of the test',well:'Well'};
const reasons:Record<string,string>={missing_sample:'no sample name',other_branch:'another branch',missing_pressure:'no pressure',nonpositive_pressure:'pressure is not positive',missing_saturation:'no saturation',
  saturation_out_of_range:'saturation is outside 0–100%',missing_porosity:'no porosity',conflicting_porosity:'different porosities in one sample',invalid_porosity:'porosity is outside 0–100%',
  missing_permeability:'no permeability',conflicting_permeability:'different permeabilities in one sample',invalid_permeability:'permeability is not positive',few_steps:'fewer than two usable steps'};
const parameterNames:Record<string,string>={lambda:'λ',alpha:'α'};
type Outcome={fingerprint:string;status:'cancelled'|'failed'}|{fingerprint:string;status:'refused';message:string};

/** The page of a J-function model. It stands in the work area as an ordinary tab. */
export default function ModelPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage();
  const session=useSession(),chart=findChart(session.charts,id),{sources,dataOf,stateOf}=useModelContext(),state=stateOf(id);
  const [theory,setTheory]=useState(false),[running,setRunning]=useState(''),[outcome,setOutcome]=useState<Outcome>();
  const pending=useRef<AbortController>(undefined);
  const prepared=state?.prepared,fingerprint=prepared?.fingerprint??'',current=!!fingerprint&&state?.stored?.fingerprint===fingerprint;
  const blocked=outcome?.fingerprint===fingerprint;
  // Every change starts a new calculation. The previous result stays until the new one is complete.
  useEffect(()=>{
    if(!visible||!fingerprint||current||blocked)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      pending.current=controller;
      setRunning(fingerprint);
      const reply=await calculateLeverett(prepared!.input!,controller.signal);
      // The page has left or the input has changed. Only the user's own cancel is remembered.
      if(pending.current!==controller)return;
      pending.current=undefined;
      setRunning('');
      if(reply.status==='success')session.saveResult(id,keepResult(prepared!,reply.result));
      else setOutcome(reply.status==='invalid-input'?{fingerprint,status:'refused',message:reply.message}:{fingerprint,status:reply.status==='cancelled'?'cancelled':'failed'});
    },300);
    return ()=>{clearTimeout(timer);if(pending.current===controller){pending.current=undefined;setRunning('');}controller.abort();};
  },[visible,fingerprint,current,blocked]);
  const [by,setBy]=useState<LeaveOut>('sample'),[checking,setChecking]=useState<{done:number;count:number}>(),[refusal,setRefusal]=useState('');
  const check=useRef<AbortController>(undefined);
  // The answer belongs to this input only.
  useEffect(()=>()=>{check.current?.abort();check.current=undefined;setChecking(undefined);setRefusal('');},[fingerprint]);
  if(!chart||!state)return null;
  async function checkPrediction(leaveOut:LeaveOut){
    const controller=new AbortController(),current=prepared!;
    check.current=controller;setRefusal('');setChecking({done:0,count:0});
    const reply=await calculateLeverett({...current.input!,leaveOut},controller.signal,setChecking);
    if(check.current!==controller)return;
    check.current=undefined;setChecking(undefined);
    if(reply.status==='success')session.saveResult(id,keepResult(current,reply.result));
    else if(reply.status!=='cancelled')setRefusal(reply.status==='invalid-input'?reply.message:'The calculation did not start. Check the network connection: Python is downloaded for the first calculation.');
  }
  const {settings,data,stored,outdated,checked}=state,name=chartName(chart,t),number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits,minimumFractionDigits:digits});
  const significant=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:3});
  const change=(patch:Partial<LeverettSettings>)=>session.updateChart(id,{model:{...settings,...patch}});
  const conditions=(patch:Partial<LeverettSettings>)=>change({confirmed:false,system:'',...patch});
  function create(spec:ModelChart){
    if(!session.hasRoom(screen))return;
    const created=session.addChart(spec.kind,modelSourceId(id,spec.part),{name:t(spec.title)+' · '+name,settings:chartSettings(id,spec)});
    session.openTab(screen,created,id,true);
  }
  /** Selects the steps and brings a chart that shows them, so that the choice is seen. */
  function show(refs:string[]){
    const spec=leverettCharts[0],shown=session.charts.items.find(item=>item.sourceId===modelSourceId(id,spec.part));
    if(shown)session.openTab(screen,shown.id,id,true);else create(spec);
    session.command(screen,'select',refs);
  }
  const choice=(role:Role)=>{
    const options=data?roleOptions(data,role):[],value=settings.roles[role],known=options.some(option=>option.key===value);
    if(!options.length&&(role==='sample'||role==='branch'||role==='well'))return null;
    return <label key={role}>{t(roleTitles[role])}<select value={known?value:''} onChange={event=>change({roles:{...settings.roles,[role]:event.target.value},...role==='branch'&&{branch:''}})}>
      <option value="">{t(role==='branch'||role==='well'?'Not in the data':options.length?'Choose column':'No column with this quantity')}</option>
      {options.map(option=><option key={option.key} value={option.key}>{option.label}{option.unit&&data?.source.local?', '+option.unit:''}</option>)}</select></label>;
  };
  const field=(key:string,label:string,help:string,control:(id:string)=>ReactNode)=><div className="model-field">
    <span className="model-field-label"><label htmlFor={id+key}>{label}</label><ModelHelp label={label}>{help}</ModelHelp></span>{control(id+key)}</div>;
  const input=(key:'tension'|'angle'|'lower',label:string,help:string,write:(value:string)=>void,disabled=false)=>field(key,label,help,id=>
    <input id={id} inputMode="decimal" autoComplete="off" value={settings[key]} disabled={disabled} onChange={event=>write(event.target.value)}/>);
  const branchName=(value:string)=>{
    if(data?.source.local)return value;
    const [branch,cycle]=value.split('#');
    return cycle===undefined?t(branch):fillMessage(t('{branch}, cycle {cycle}'),{branch:t(branch),cycle});
  };
  const branches=prepared!.rows.branches,mixed=branches.length+Number(prepared!.rows.steps.branch.includes(null))>1;
  const missingUnits=data?.source.local&&(['porosity','permeability','pressure','saturation'] as const).some(role=>!roleOptions(data,role).length);
  const result=stored?.result,prediction=result?.prediction,wells=!!settings.roles.well&&!!data&&roleOptions(data,'well').some(option=>option.key===settings.roles.well),used=result?.J.length??0;
  const flag=(value:string)=>t(value==='bound'?'stopped at its limit':value==='not_decreasing'?'saturation does not decrease':'not determined by the data');
  const excluded=result?[...Object.entries(result.excludedStepCounts).map(([reason,count])=>fillMessage(t('Steps left out: {count}, {reason}'),{count,reason:t(reasons[reason]??reason)})),
    ...[...new Set(result.excludedSamples.map(item=>item.reason))].map(reason=>fillMessage(t('Samples left out: {count}, {reason}'),{count:result.excludedSamples.filter(item=>item.reason===reason).length,reason:t(reasons[reason]??reason)}))]:[];
  return <section className="dock-panel model-panel" data-testid="dock-panel-model" aria-label={name}><div className="dock-panel-content">
    <div className="model-title"><h3>{name}</h3><Tag minimal>{t('Research model')}</Tag><Button small icon="book" onClick={()=>setTheory(true)}>{t('Theory')}</Button></div>
    <div className="model-block" role="group" aria-label={t('Create a chart')}><h4>{t('Create a chart')}</h4>
      <div className="model-charts">{leverettCharts.map(spec=><Button key={spec.title} small intent="primary" disabled={!result} title={result?undefined:t('Charts appear after the calculation.')} onClick={()=>create(spec)}>{t(spec.title)}</Button>)}</div></div>
    <div className="model-block" role="group" aria-label={t('Data')}><h4>1. {t('Data')}</h4>
      <div className="model-fields"><label>{t('Table')}<select value={chart.sourceId} onChange={event=>{const next=dataOf(event.target.value);if(next)session.updateChart(id,{sourceId:next.source.id,model:{...settings,roles:suggestRoles(next),branch:''}});}}>{sources.map(source=><option key={source.id} value={source.id}>{source.name}</option>)}</select></label>
        {(['sample','porosity','permeability','pressure','saturation','branch','well'] as const).map(choice)}
        {mixed&&field('branch',t('Use the branch'),t('Drainage and imbibition give different saturations at one pressure, so a model takes only one of them.'),id=><select id={id} value={settings.branch} onChange={event=>change({branch:event.target.value})}><option value="">{t('Choose')}</option>{branches.map(branch=><option key={branch} value={branch}>{branchName(branch)}</option>)}</select>)}</div>
      {missingUnits&&<p className="note">{t('A column can be chosen after its quantity and unit are declared.')} <a href="/import">{t('Quantities and units')}</a></p>}
      {checked&&<p className="note" role="status">{fillMessage(t('Checked subsets: {matched} of {total} rows'),{matched:checked.ids.size.toLocaleString(language),total:checked.total.toLocaleString(language)})}</p>}
      {checked?.errors.map(({name,message})=><p key={name} role="alert">{name}: {t(message)}</p>)}
      {result&&<p className="note" role="status" data-testid="model-used">{fillMessage(t('Used: {samples} samples, {steps} steps'),{samples:result.samples.length,steps:used})}</p>}
      {excluded.length>0&&<ul className="model-excluded">{excluded.map(text=><li key={text}>{text}</li>)}</ul>}
      {result&&!result.branch&&<p className="note">{t('The branch is unknown. Check that all curves are of one direction.')}</p>}</div>
    <div className="model-block" role="group" aria-label={t('Test conditions')}><h4>2. {t('Test conditions')}</h4>
      <div className="model-fields">{field('system',t('Fluids'),t('Fills the tension, the angle and the phase with usual laboratory values. Check them against your report: they depend on the fluids and the temperature.'),id=><select id={id} value={settings.system} onChange={event=>{
        const system=event.target.value as FluidSystem|'';
        if(!system)conditions({});
        else{const {tension,angle,phase}=fluidSystems[system];conditions({system,tension,angle,phase,angleThrough:'wetting'});}
      }}><option value="">{t('Own values')}</option>{Object.entries(fluidSystems).map(([key,{label}])=><option key={key} value={key}>{t(label)}</option>)}</select>)}
        {field('phase',t('Saturation in the data'),t('The curve is built for the wetting phase. When the data hold the saturation of mercury or oil, it is subtracted from 100%.'),id=><select id={id} value={settings.phase} onChange={event=>change({confirmed:false,phase:event.target.value as Phase})}><option value="wetting">{t('Of the wetting phase')}</option><option value="nonwetting">{t('Of the nonwetting phase')}</option></select>)}
        {input('tension',t('Tension σ, mN/m'),t('Interfacial tension between the two fluids of the test. Usual values: 480 for mercury and air, 72 for air and water, 15–50 for oil and water. J is inversely proportional to it.'),tension=>conditions({tension}))}
        {input('angle',t('Contact angle θ, °'),t('The angle through the wetting phase is from 0° to 90°. Mercury is often given as 140° through mercury, which is 40° through air. A larger angle makes J larger, and near 90° the calculation loses its meaning.'),angle=>conditions({angle}))}
        {field('through',t('Angle is measured through'),t('An angle given through mercury or oil is above 90°. It is recalculated for the wetting phase as 180° minus the angle.'),id=><select id={id} value={settings.angleThrough} onChange={event=>conditions({angleThrough:event.target.value as Phase})}><option value="wetting">{t('the wetting phase')}</option><option value="nonwetting">{t('the nonwetting phase')}</option></select>)}</div>
      {settings.angleThrough==='nonwetting'&&<p className="note">{fillMessage(t('Angle through the wetting phase: {angle}°'),{angle:significant(180-Number(settings.angle.replace(',','.')))})}</p>}
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The conditions fit my experiment')}</label>
      {settings.system&&<p className="note">{t('Usual laboratory values, not measurements of your samples.')}</p>}</div>
    <div className="model-block" role="group" aria-label={t('Fit')}><h4>3. {t('Fit')} <ModelHelp label={t('Form of the curve')}>{t('Several forms can be compared at once. Power law is the simplest. The threshold form has a clear entry pressure. The smooth form has no break. The piecewise form follows the medians and assumes no shape.')}</ModelHelp></h4>
      <div className="model-forms">{leverettForms.map((form:LeverettForm)=><label className="check" key={form}><input type="checkbox" checked={settings.forms.includes(form)}
        onChange={event=>change({forms:event.target.checked?[...settings.forms,form]:settings.forms.filter(item=>item!==form)})}/>
        <svg width="28" height="8" aria-hidden><line x1="0" x2="28" y1="4" y2="4" stroke={formStyles[form].color} strokeWidth="2.5" strokeDasharray={formStyles[form].dash.join(' ')}/></svg>{t(formTitles[form])}</label>)}</div>
      <div className="model-fields">
        {input('lower',t('Residual saturation Swr, %'),t('Saturation that the curve approaches at a high pressure. Usually 0–40%. A larger value makes the end of the curve steeper. The piecewise form does not use it.'),lower=>change({lower}),settings.fitLower)}
        {field('knots',t('Knots of the piecewise form'),t('The number of points where the median of the samples is taken, from 3 to 8. More knots follow the data closer, and also follow their scatter.'),id=>
          <select id={id} value={settings.knots} disabled={!settings.forms.includes('piecewise')} onChange={event=>change({knots:Number(event.target.value)})}>{[3,4,5,6,7,8].map(value=><option key={value}>{value}</option>)}</select>)}</div>
      <label className="check"><input type="checkbox" checked={settings.fitLower} onChange={event=>change({fitLower:event.target.checked})}/>{t('Fit Swr from the data')}<ModelHelp label={t('Fit Swr from the data')}>{t('Swr is found together with the other parameters. It is reliable only when the curves reach a high pressure and level off.')}</ModelHelp></label></div>
    <div className="model-block" role="group" aria-label={t('Result')}><h4>4. {t('Result')} {outdated&&<Tag minimal intent="warning">{t('Outdated')}</Tag>}</h4>
      <div role="status">{running?<p className="model-running"><Spinner size={16}/>{t('Calculating. The first time Python is downloaded, which takes several seconds.')} <Button small onClick={()=>pending.current?.abort()}>{t('Cancel')}</Button></p>:
        prepared!.problem?<Callout compact intent="primary">{t(prepared!.problem)}</Callout>:
        blocked&&outcome?<Callout compact intent="warning">{outcome.status==='refused'?t(outcome.message):t(outcome.status==='failed'?'The calculation did not start. Check the network connection: Python is downloaded for the first calculation.':'The calculation is cancelled.')} <Button small onClick={()=>setOutcome(undefined)}>{t('Calculate')}</Button></Callout>:null}</div>
      {stored&&risesWithPressure(stored)&&<Callout compact intent="warning">{t('Saturation of the wetting phase grows with pressure in most samples. Check which phase the saturation in the data belongs to.')}</Callout>}
      {result&&<><p className="note">{fillMessage(t('Error of the fit in percentage points of saturation. Common steps: {common} of {steps}.'),{common:result.commonSteps,steps:used})}</p>
        <div className="table-scroll"><table className="model-result model-fits"><thead><tr><th>{t('Form')}</th><th>{t('Parameters')}</th><th>RMSE</th><th>MAE</th><th>{t('Bias')}</th><th>{t('Outside the model')}</th></tr></thead><tbody>
          {result.forms.map(({form,parameters,flags,errors,outside})=><tr key={form}><th scope="row">{t(formTitles[form])}</th><td>
            {form==='piecewise'?<details><summary>{fillMessage(t('Knots: {count}'),{count:parameters.knots.length})}</summary><table><thead><tr><th>J</th><th>S, %</th><th>{t('Samples')}</th></tr></thead><tbody>{parameters.knots.map(knot=><tr key={knot.J}><td>{significant(knot.J)}</td><td>{number(knot.S*100)}</td><td>{knot.samples}</td></tr>)}</tbody></table></details>:
              Object.entries(parameters).map(([key,value])=><div key={key}>{parameterNames[key]??key} = {key==='Swr'?number(value*100)+'%':significant(value)}{flags[key]&&<span className="note"> · {flag(flags[key])}</span>}</div>)}
            {flags.knots&&<span className="note">{flag(flags.knots)}</span>}</td>
            {[errors.rmse,errors.mae,errors.bias].map((value,index)=><td key={index}>{value===null?'—':number(value*100)}</td>)}<td>{outside}</td></tr>)}</tbody></table></div>
        <p className="note">{t('A small error of the fit does not prove a good prediction for another sample.')}</p></>}</div>
    {result&&<div className="model-block" role="group" aria-label={t('Prediction for new core')}><h4>5. {t('Prediction for new core')} <ModelHelp label={t('Prediction for new core')}>{t('The fit is repeated without one sample or well, and the curve predicts the samples it has not seen. Every one is left out in turn. Usually this error is larger than the error of the fit.')}</ModelHelp></h4>
      <div className="model-check"><label>{t('Leave out')} <select value={wells?by:'sample'} disabled={!!checking} onChange={event=>setBy(event.target.value as LeaveOut)}><option value="sample">{t('one sample')}</option><option value="well" disabled={!wells}>{t(wells?'one well':'one well (choose the column of wells)')}</option></select></label>
        <Button small intent="primary" disabled={!current||!!checking} onClick={()=>void checkPrediction(wells?by:'sample')}>{t('Check the prediction')}</Button></div>
      <div role="status">{checking&&<p className="model-running"><Spinner size={16}/>{checking.count?fillMessage(t('Repeated fits: {done} of {count}'),checking):t('Calculating.')} <Button small onClick={()=>check.current?.abort()}>{t('Cancel')}</Button></p>}
        {refusal&&<Callout compact intent="warning">{t(refusal)}</Callout>}</div>
      {prediction&&<><p className="note">{fillMessage(t(prediction.by==='well'?'Wells left out in turn: {groups}. Errors in percentage points on the same steps: {common} of {steps}.':'Samples left out in turn: {groups}. Errors in percentage points on the same steps: {common} of {steps}.'),{groups:prediction.groups,common:prediction.commonSteps,steps:used})}</p>
        <div className="table-scroll"><table className="model-result model-prediction"><thead><tr><th>{t('Form')}</th><th>{t('RMSE of the fit')}</th><th>{t('RMSE of the prediction')}</th><th>{t('MAE of the prediction')}</th><th>{t('Bias of the prediction')}</th><th>{t('Steps without a prediction')}</th></tr></thead><tbody>
          {prediction.forms.map(({form,errors,fitErrors,outside})=><tr key={form}><th scope="row">{t(formTitles[form])}</th>{[fitErrors.rmse,errors.rmse,errors.mae,errors.bias].map((value,index)=><td key={index}>{value===null?'—':number(value*100)}</td>)}<td>{outside}</td></tr>)}</tbody></table></div>
        <p className="note">{t('There is no prediction where J is outside the range of the other samples or the form is not defined.')}</p>
        {[...new Set(prediction.refused.map(item=>item.message))].map(message=><p key={message} role="alert">{t(message)} {prediction.refused.filter(item=>item.message===message).map(item=>item.group+' · '+t(formTitles[item.form])).join(', ')}</p>)}
        <h4>{t('Samples with the largest prediction error')}</h4>
        <div className="table-scroll"><table className="model-result model-worst"><thead><tr><th>{t('Sample')}</th>{prediction.forms.map(({form})=><th key={form}>{t(formTitles[form])}</th>)}<th/></tr></thead><tbody>
          {worstSamples(stored!).map(({sample,errors,refs})=><tr key={sample}><th scope="row">{sample}</th>{errors.map((value,index)=><td key={index}>{value===null?'—':number(value*100)}</td>)}
            <td><Button small aria-label={fillMessage(t('Show the steps of {name} on the chart'),{name:sample})} onClick={()=>show(refs)}>{t('Show on the chart')}</Button></td></tr>)}</tbody></table></div></>}</div>}
    {theory&&<LeverettTheory close={()=>setTheory(false)}/>}
  </div></section>;
}
