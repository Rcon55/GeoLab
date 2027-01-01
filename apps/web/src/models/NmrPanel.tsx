import {useMemo,useState} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import CoreLinkForm from '../logs/CoreLinkForm';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import {MatchWarning} from './MatchWarning';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,useModelCharts} from './ModelFrame';
import NmrTheory,{SdrTheory} from './NmrTheory';
import {boundCurves,comparedModel,nmrBases,nmrChartSettings,nmrCharts,nmrPorosities,nmrRocks,nmrSpectra,spectrumId,suggestNmr,timeCurves,timed} from './nmrModel';
import type {NmrChart,NmrParameter,NmrSettings} from './nmrModel';
import {coreOverlay} from './permeabilityLogModel';
import {usePageCalculation} from './useLogCalculation';
import {useModelContext} from './useModels';

const MD=9.869233e-16,noRoles={porosity:'',permeability:''};
const reasonLabels:Record<string,string>={missing_porosity:'no porosity',wrong_porosity:'porosity is outside 0–1',missing_bound:'no bound fluid',bound_not_positive:'bound fluid is zero or less',
  no_free_fluid:'no free fluid',missing_relaxation:'no mean T2',relaxation_not_positive:'mean T2 is zero or less',missing_spectrum:'no spectrum',negative_amplitude:'a negative amplitude in the spectrum'};
const parameterLabels:Record<NmrParameter,{label:string;help:string}>={
  coefficient:{label:'Coefficient C',help:'Fits the equation to the rock, with porosity in percent. About 10 is usual for sandstone. A larger C gives smaller permeability: with the exponent of 4, twice as large gives 16 times smaller. Take it from core of this field when you can.'},
  m:{label:'Exponent of porosity m',help:'How fast permeability grows with porosity. The usual value is 4. C was found together with it, so change them together.'},
  n:{label:'Exponent of fluids n',help:'How strongly the ratio of free and bound fluid acts. The usual value is 2.'},
  cutoff:{label:'T2 cutoff of bound fluid, ms',help:'Fluid with a shorter time is held by the rock. Usual values are 33 ms for sandstone and 92 ms for carbonate. A larger cutoff gives more bound fluid and smaller permeability. Tests of core in a centrifuge give the value for your rock.'},
  clayCutoff:{label:'T2 cutoff of clay water, ms',help:'Fluid with a shorter time is taken for clay water and leaves both porosity and bound fluid. About 3 ms is usual.'},
  firstEdge:{label:'Lower boundary of the first bin, ms',help:'The file does not say where the first bin starts, and mean T2 needs its middle. Take it from the description of the log. The more porosity the first bin holds, the stronger this value acts.'}};
/** SDR names its coefficient otherwise, and it acts the other way. */
const sdrLabels:Partial<typeof parameterLabels>={
  coefficient:{label:'Coefficient a, mD/ms²',help:'Fits the equation to the rock, with porosity as a fraction and T2 in ms. About 4 is usual for sandstone. Permeability grows in proportion to it. Take it from core of this field when you can.'},
  m:{label:'Exponent of porosity m',help:'How fast permeability grows with porosity. The usual value is 4. The coefficient was found together with it, so change them together.'},
  n:{label:'Exponent of mean T2 n',help:'How strongly mean T2 acts. The usual value is 2, and it stands for the square of the pore size.'}};

/** The page of permeability by NMR. */
export default function NmrPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage();
  const session=useSession(),{charts}=session,chart=findChart(charts,id),{logs,sources,nmrOf}=useModelContext(),state=nmrOf(id);
  const prepared=state?.prepared,stored=state?.stored,others=charts.items.filter(item=>item.kind==='nmrPermeability'&&item.id!==id&&item.sourceId===chart?.sourceId),calculation=usePageCalculation(id,visible),[linking,setLinking]=useState(false);
  const cores=useMemo(()=>sources.filter(item=>coreOverlay(item,noRoles)),[sources]),link=state?.settings.well,core=cores.find(item=>item.id===link?.sourceId),overlay=core&&coreOverlay(core,noRoles);
  const create=useModelCharts<NmrChart>(id,screen,chart?chartName(chart,t):'',spec=>nmrChartSettings(id,spec,state!.source!,stored!,link&&overlay?{link,overlay}:undefined,[chart,findChart(charts,comparedModel(spec.part)??'')].flatMap(item=>item?[chartName(item,t)]:[])));
  const against=(part:string)=>{const other=comparedModel(part);return other!==undefined&&!nmrOf(other)?.stored?'Calculate the other model first.':undefined;};
  if(!chart||!state||!prepared)return null;
  const {settings,source,outdated}=state,{values,equation}=settings,sdr=equation==='sdr',labels=sdr?{...parameterLabels,...sdrLabels}:parameterLabels,result=stored?.result,used=stored?.input,spectra=source?nmrSpectra(source):[],chosen=spectrumId(settings.input),pores=source?nmrPorosities(source):[],seconds=source?sdr?timeCurves(source):boundCurves(source):[],open=sdr&&spectra.find(item=>item.id===chosen)?.edgesMs?.[0]===null;
  const change=(patch:Partial<NmrSettings>)=>session.updateChart(id,{nmrPermeability:{...settings,...patch}});
  /** Another interval or source can be another rock, so the user confirms again. */
  const place=(patch:Partial<NmrSettings>)=>change({confirmed:false,...patch});
  const number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits}),percent=(value:number)=>number(value*100)+'%',flow=(value:number)=>(value/MD).toLocaleString(language,{maximumSignificantDigits:3});
  const input=(key:string,label:string,help:string,value:string,write:(value:string)=>void,placeholder?:string)=><ModelField key={key} id={id+key} label={t(label)} help={t(help)}>{fieldId=>
    <input id={fieldId} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={value} onChange={event=>write(event.target.value)}/>}</ModelField>;
  const parameter=(key:NmrParameter)=>input(key,labels[key].label,labels[key].help,values[key],value=>change({values:{...values,[key]:value}}));
  const curve=(key:'porosity'|'bound'|'relaxation',label:string,help:string,options:typeof pores)=><ModelField id={id+key} label={t(label)} help={t(help)}>{fieldId=>
    <select id={fieldId} value={settings[key]||''} onChange={event=>place({[key]:Number(event.target.value)})}><option value="" disabled>{t('Choose…')}</option>
      {settings[key]>0&&!options.some(({position})=>position===settings[key])&&<option value={settings[key]}>{t('Source is gone')}</option>}
      {options.map(({position,name,unit,declared})=><option key={position} value={position}>{name}, {unit}{declared?'':' · '+t('quantity not declared')}</option>)}</select>}</ModelField>;
  /** Without a spectrum there is no cutoff to fill. */
  const rocks=Object.entries(nmrRocks[equation]).filter(([,rock])=>chosen!==undefined||rock.values.coefficient),filled=(key:NmrParameter,value='')=>!value||Number(values[key].replace(',','.'))===Number(value)&&!!values[key].trim();
  const rock=rocks.find(([,rock])=>filled('coefficient',rock.values.coefficient)&&(chosen===undefined||filled('cutoff',rock.values.cutoff)&&filled('clayCutoff',rock.values.clayCutoff)))?.[0],typed=!!(values.coefficient+values.cutoff).trim();
  const {range}=prepared,known=!settings.input||settings.input==='curves'||spectra.some(item=>item.id===chosen);
  const divided=result?.equation==='coates'&&[[result.dividedBin,used?.cutoff],[result.dividedClayBin,used?.clayCutoff]].filter(([bin,value])=>bin!==null&&value!==undefined);
  return <ModelFrame name={chartName(chart,t)} theory={sdr?SdrTheory:NmrTheory} missing={({part})=>against(part)}
    charts={[...nmrCharts,...others.map(item=>({title:t('Compare with')+': '+chartName(item,t),kind:'crossplot' as const,part:'with-'+item.id}))]} ready={!!result&&!!source} create={create}>
    <ModelBlock title={t('NMR log')} number={1}><MatchWarning logId={chart.sourceId}/>
      <div className="model-fields"><label>{t('File')}<select value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next)session.updateChart(id,{sourceId:next.id,nmrPermeability:{...suggestNmr(next,equation),values,...!sdr&&{basis:settings.basis}}});}}>
          {!source&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <ModelField id={id+'input'} label={t(sdr?'Mean T2 from':'Bound fluid from')} help={t(sdr?'The spectrum gives total porosity and mean T2. When the file has a ready curve of mean T2, take it: it was made from a more detailed spectrum.':'The spectrum gives porosity and bound fluid with the cutoff that you set. Curves of the file hold what the logging company has already calculated, with its own cutoff.')}>{fieldId=>
          <select id={fieldId} value={settings.input} onChange={event=>place({input:event.target.value,...sdr&&{basis:event.target.value==='curves'?'':'total'}})}><option value="" disabled>{t('Choose…')}</option>{!known&&<option value={settings.input}>{t('Source is gone')}</option>}
            {spectra.map(item=><option key={item.id} value={'spectrum:'+item.id}>{t('Spectrum')}: {item.name}{timed(item)?'':' · '+t('times not known')}</option>)}
            <option value="curves">{t('Curves of the file')}</option></select>}</ModelField>
        {settings.input==='curves'&&<>{curve('porosity','NMR porosity',sdr?'The curve of porosity from the NMR log, total or effective.':'The curve of porosity from the NMR log. It must be of the same kind as bound fluid: both with clay water or both without it.',pores)}
          {sdr?curve('relaxation','Mean T2','The logarithmic mean of T2, often named T2LM.',seconds):curve('bound','Bound fluid','The curve of bound fluid, often named BVI or MBVI. Some files keep only its part without clay water.',seconds)}</>}
        {(!sdr||settings.input==='curves')&&<ModelField id={id+'basis'} label={t('Which porosity')} help={t(sdr?'Total porosity holds clay water, effective leaves it out. The coefficient belongs to the kind for which it was found.':'Total porosity holds clay water and so does its bound fluid. Effective leaves it out of both. C belongs to the kind for which it was found.')}>{fieldId=>
          <select id={fieldId} value={settings.basis} onChange={event=>place({basis:event.target.value as NmrSettings['basis']})}><option value="" disabled>{t('Choose…')}</option>{Object.entries(nmrBases).map(([key,label])=><option key={key} value={key}>{t(label)}</option>)}</select>}</ModelField>}
        {input('from','Interval from, m','Depth in the file where the rock starts. For another rock make a copy of this calculation.',settings.from,from=>place({from}),range&&number(range.from,2))}
        {input('to','Interval to, m','Depth in the file where the rock ends. An empty field means the end of the curve.',settings.to,to=>place({to}),range&&number(range.to,2))}</div>
      {prepared.count>0&&<p className="note" role="status">{fillMessage(t('Depths in the interval: {count}'),{count:number(prepared.count)})}</p>}
      {settings.input==='curves'&&(!pores.length||!seconds.length)&&<p className="note">{t(sdr?'Curves of porosity and mean T2 are found by the quantity that is declared at import. Import the file again and declare them.':'Curves of porosity and bound fluid are found by the quantity that is declared at import. Import the file again and declare them.')}</p>}
      {!sdr&&settings.input==='curves'&&settings.basis&&<p className="note">{t(settings.basis==='total'?'Check that the curve of bound fluid holds clay water. Without it permeability comes out too large.':'Check that neither curve holds clay water.')}</p>}</ModelBlock>
    <ModelBlock title={t('Coefficients')} number={2}>
      <div className="model-fields"><ModelField id={id+'rock'} label={t('Usual values')} help={t('Fills the fields below with values from the literature. They are only a start: one rock can need a coefficient that gives permeability many times larger or smaller.')}>{fieldId=>
          <select id={fieldId} value={rock??''} onChange={event=>{const next=nmrRocks[equation][event.target.value].values;place({values:{...values,...next}});}}>{!rock&&<option value="">{t(typed?'Own value':'Choose…')}</option>}
            {rocks.map(([key,{label,values:{coefficient,cutoff}}])=><option key={key} value={key}>{t(label)}: {[...chosen!==undefined&&cutoff?[cutoff+' '+t('ms')]:[],coefficient?(sdr?'a = ':'C = ')+coefficient:t('C is yours')].join(', ')}</option>)}</select>}</ModelField>
        {open&&parameter('firstEdge')}{!sdr&&chosen!==undefined&&parameter('cutoff')}{!sdr&&chosen!==undefined&&settings.basis==='effective'&&parameter('clayCutoff')}{parameter('coefficient')}{parameter('m')}{parameter('n')}</div>
      {rock==='carbonate'&&<p className="note">{t('There is no generally accepted C for carbonates. Take it from core.')}</p>}
      {sdr&&<p className="note">{t('There is no usual value for carbonates: published ones differ many times and come with other exponents.')}</p>}
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The values fit this interval')}</label></ModelBlock>
    <ModelBlock title={t('Result')} number={3} mark={outdated&&<OutdatedTag/>}>
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&used&&<><div className="table-scroll"><table className="model-result model-flow"><thead><tr><th/><th>{t('10% of depths below')}</th><th>{t('Median')}</th><th>{t('90% of depths below')}</th><th>{t('Depths')}</th></tr></thead>
          <tbody>{([['Permeability, mD',result.summary,flow],...result.equation==='sdr'?[['NMR porosity, %',result.means.porosity,percent],['Mean T2, ms',result.means.relaxation,number]] as const:[['Bound fluid, %',result.fluids.bound,percent],['Free fluid, %',result.fluids.free,percent]] as const] as const).map(([label,shares,format])=>
            <tr key={label}><th scope="row">{t(label)}</th><td>{format(shares.p10)}</td><td>{format(shares.median)}</td><td>{format(shares.p90)}</td><td>{number(result.used)}</td></tr>)}</tbody></table></div>
        {Object.keys(result.excludedCounts).length>0&&<p className="note" data-testid="model-excluded">{t('Depths without a value:')} {Object.entries(result.excludedCounts).map(([reason,count])=>t(reasonLabels[reason]??reason)+' — '+number(count)).join(', ')}.</p>}
        {divided&&divided.map(([bin,value])=><p className="note" key={value}>{fillMessage(t('The cutoff of {value} ms is inside bin {bin}, so the bin is divided by the logarithm of time.'),{value:number(value!,2),bin:number(bin!+1)})}</p>)}
        <p className="note">{t('This is an estimate. Until the coefficient is fitted to core, permeability can be wrong many times over.')}</p></>}
      <Callout compact intent="primary" className="model-beyond">{t(sdr?'Use it only where pores hold water. Oil and oil filtrate shift mean T2 and make permeability too high, gas makes it too low. Fractures and vugs are not described.':'Gas makes NMR porosity and permeability too low. Heavy oil looks like bound fluid. Fractures and vugs are not described.')}</Callout></ModelBlock>
    <ModelBlock title={t('Core on the depth plot')} number={4}>
      {linking&&cores.length?<CoreLinkForm cores={cores} preferred="" well={source?.logs.well??''} cancel={()=>setLinking(false)} confirm={well=>{change({well});setLinking(false);}}/>:
        core&&link?<div className="model-check"><span>{core.name}{link.well&&' · '+link.well}</span><Button small onClick={()=>change({well:undefined})}>{t('Remove core')}</Button></div>:
        <p className="note">{t(cores.length?'Measured permeability of this well can stand beside the curve. All measurements of the well are shown, also those of other test conditions.':'There is no table of core with depth and permeability in declared units.')} {cores.length>0&&<Button small onClick={()=>setLinking(true)}>{t('Choose core')}</Button>}</p>}</ModelBlock>
  </ModelFrame>;
}
