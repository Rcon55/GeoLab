import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {Button,Callout} from '@blueprintjs/core';
import type {JointComponent,JointLog} from '../adapters/compute/jointLogModel';
import {useCurveNote} from '../dictionary/quantities';
import {fillMessage,useLanguage} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName,findChart} from '../workspace/screens';
import CoreCheck from './CoreCheck';
import JointTheory from './JointTheory';
import {usesShale} from './chainModel';
import {asked,chosenLogs,jointChartSettings,jointCharts,jointCurves,jointLogNames,jointLogs,minerals,neededFor,suggestJoint,usedComponents} from './jointModel';
import type {JointChart,JointSettings} from './jointModel';
import {MatchWarning} from './MatchWarning';
import {CalculationStatus,ModelBlock,ModelField,ModelFrame,OutdatedTag,useModelCharts} from './ModelFrame';
import ModelHelp from './ModelHelp';
import {corePorosities,fluids,rocks} from './porosityModel';
import {saturationLabels} from './SaturationPanel';
import {parametersOf,resistivityCurves} from './saturationModel';
import {usePageCalculation} from './useLogCalculation';
import {useModelContext} from './useModels';

const curveHelp:Record<JointLog,string>={
  gammaRay:'Natural gamma ray. It tells shale from rock. Radioactive sand looks like shale, and then other logs disagree with it.',
  density:'Bulk density. It reacts to pores most of all. In washed-out parts of the hole it reads too low.',
  neutron:'Neutron porosity. Shale reads high because of its water. The values of rock must be in the scale of this curve: on a limestone scale clean sandstone reads a little below zero.',
  slowness:'Slowness of the compressional wave, often DT or DTC. Loose sand and fractures make it larger than the equation expects.'};
const componentLabels:Record<JointComponent,{label:string;help:string}>={
  rock:{label:'Rock',help:'What each log reads in this rock without pores and shale. For gamma ray it is the clean line: a reading in the cleanest layer. Density and slowness can be filled from the usual values above.'},
  mineral:{label:'Second mineral',help:'What each log reads in this mineral without pores. The neutron value must be in the scale of the curve.'},
  shale:{label:'Shale',help:'What each log reads in a thick layer of pure shale of this interval. Take the readings from the depth plot. They already include the water of shale, so the model gives effective porosity.'},
  fluid:{label:'Fluid in pores',help:'What each log reads in the fluid near the hole. These logs see the zone that mud filtrate has entered, so it is usually water. Fluid gives no gamma rays.'}};
const reasonLabels:Record<string,string>={missing_gammaRay:'no gamma ray reading',missing_density:'no density reading',missing_neutron:'no neutron reading',missing_slowness:'no sonic reading',
  missing_resistivity:'no resistivity reading',resistivity_not_positive:'resistivity is zero or less',no_pores:'no pores'};

/** The page of a model that finds shale, porosity and saturation together. */
export default function JointPanel({id,visible,screen}:{id:string;/** The screen is in front. */visible:boolean;screen:string}){
  const {t,language}=useLanguage(),curveNote=useCurveNote();
  const session=useSession(),{charts}=session,chart=findChart(charts,id),{logs,sources,jointOf,shaleOf,porosityOf,saturationOf,coreOf}=useModelContext(),state=jointOf(id);
  const prepared=state?.prepared,stored=state?.stored,calculation=usePageCalculation(id,visible);
  const create=useModelCharts<JointChart>(id,screen,chart?chartName(chart,t):'',spec=>{
    const core=state!.settings.core,from=core&&sources.find(item=>item.id===core.sourceId),factor=from&&corePorosities(from).find(field=>field.ref===core!.field)?.factor;
    const chain=findChart(charts,spec.chain??'')?.chain;
    return jointChartSettings(id,spec,state!.source!,stored!,{...core&&factor&&{core:{choice:core,factor}},...chain&&{chain:{...usesShale(charts,chain)&&{shale:chain.shale},porosity:chain.porosity,saturation:chain.saturation}}});
  });
  if(!chart||!state||!prepared)return null;
  const {settings,source,outdated}=state,{curves,errors,properties,water}=settings,used=chosenLogs(settings),result=stored?.result,electric=source?resistivityCurves(source):[];
  const change=(patch:Partial<JointSettings>)=>session.updateChart(id,{joint:{...settings,...patch}});
  /** Other readings can belong to another rock, so the user checks the values again. */
  const place=(patch:Partial<JointSettings>)=>change({confirmed:false,...patch});
  const number=(value:number,digits=1)=>value.toLocaleString(language,{maximumFractionDigits:digits}),percent=(value:number)=>number(value*100)+'%',digits=(value:number)=>value<.01?'< '+number(.01,2):value.toLocaleString(language,{maximumSignificantDigits:2});
  const input=(key:string,label:string,help:string,value:string,write:(value:string)=>void,placeholder?:string)=><ModelField key={key} id={id+key} label={t(label)} help={t(help)}>{fieldId=>
    <input id={fieldId} inputMode="decimal" autoComplete="off" placeholder={placeholder} value={value} onChange={event=>write(event.target.value)}/>}</ModelField>;
  const fill=(component:JointComponent,values:Partial<Record<JointLog,string>>)=>place({properties:{...properties,[component]:{...properties[component],...values}}});
  const same=(value:string,usual:string)=>!!value.trim()&&Number(value.replace(',','.'))===Number(usual);
  const preset=(component:'rock'|'fluid',label:string,help:string,usual:typeof rocks)=>{
    const own=properties[component],chosen=Object.entries(usual).find(([,item])=>same(own.density,item.density)&&same(own.slowness,item.slowness))?.[0];
    return <ModelField id={id+component} label={t(label)} help={t(help)}>{fieldId=><select id={fieldId} value={chosen??''} onChange={event=>{const {density,slowness}=usual[event.target.value];fill(component,{density,slowness});}}>
      {!chosen&&<option value="">{t((own.density+own.slowness).trim()?'Own value':'Choose…')}</option>}{Object.entries(usual).map(([key,item])=><option key={key} value={key}>{t(item.label)}</option>)}</select>}</ModelField>;
  };
  /** Without a chosen mineral the rock is one. */
  const chooseMineral=(key:string)=>place(!key?{mineral:false}:{mineral:true,properties:{...properties,mineral:{...properties.mineral,gammaRay:'',density:'',slowness:'',...minerals[key]?.values}}});
  const mineralNow=!settings.mineral?'':Object.entries(minerals).find(([,{values}])=>same(properties.mineral.density,values.density!)&&same(properties.mineral.slowness,values.slowness!))?.[0]??'own';
  const needed=neededFor(settings.mineral),spare=used.length>needed,comparison=coreOf(id);
  const chains=charts.items.filter(({chain,sourceId})=>!!chain&&sourceId===chart.sourceId),counted=chains.filter(({chain})=>!!porosityOf(chain!.porosity)?.stored&&!!saturationOf(chain!.saturation)?.stored&&(!usesShale(charts,chain!)||!!shaleOf(chain!.shale)?.stored));
  const signed=(value:number,places=2)=>value.toLocaleString(language,{maximumFractionDigits:places,signDisplay:'exceptZero'});
  const {range}=prepared,excluded=(counts:Record<string,number>)=>Object.entries(counts).map(([reason,count])=>t(reasonLabels[reason]??reason)+' — '+number(count)).join(', ');
  const rows=result?([['Shale volume Vsh',result.summary.shaleVolume,percent],['Second mineral',result.summary.mineral,percent],['Effective porosity φe',result.summary.porosity,percent],['Effective porosity without the limit',result.summary.porosityWithoutLimit,percent],
    ['Water saturation Sw',result.summary.saturation,percent],['Misfit',result.summary.misfit,digits]] as const).flatMap(([label,shares,format])=>shares?[{label,shares,format}]:[]):[];
  const share=result&&result.largeMisfit!==null?result.largeMisfit/result.used:undefined,curveName=(log:JointLog)=>t(jointLogs[log].label);
  return <ModelFrame name={chartName(chart,t)} theory={JointTheory} charts={jointCharts} ready={!!result&&!!source} create={create}
    missing={({part})=>part==='core'&&!comparison?.pairs.length?'Choose core with porosity in the “Comparison with core” block first.':part==='without'&&!result?.checks?.some(({predicted})=>predicted)?'Turn on “Predict each log from the others” first.':undefined}>
    <ModelBlock title={t('Data')} number={1}><MatchWarning logId={chart.sourceId} core={!!settings.core}/>
      <div className="model-fields"><label>{t('Well logs')}<select value={chart.sourceId} onChange={event=>{const next=logs.find(item=>item.id===event.target.value);if(next){const {curves,resistivity}=suggestJoint(next);session.updateChart(id,{sourceId:next.id,joint:{...settings,curves,resistivity,from:'',to:'',confirmed:false}});}}}>
          {!source&&<option value={chart.sourceId}>{t('Not loaded')}</option>}{logs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        {input('from','Interval from, m','Depth in the file where the interval starts. Choose an interval of one type of rock with one formation water: the values act on all of it. For another layer make a copy of the model.',settings.from,from=>place({from}),range&&number(range.from,2))}
        {input('to','Interval to, m','Depth in the file where the interval ends. An empty field means the end of the curves.',settings.to,to=>place({to}),range&&number(range.to,2))}</div>
      {prepared.count>0&&<p className="note" role="status">{fillMessage(t('Depths in the interval: {count}'),{count:number(prepared.count)})}</p>}</ModelBlock>
    <ModelBlock title={t('Logs and their uncertainties')} number={2}>
      <div className="table-scroll"><table className="model-result model-joint"><thead><tr><th>{t('Logging method')}</th><th>{t('Curve')}</th><th>{t('Uncertainty')} <ModelHelp label={t('Uncertainty')}>{t('How far a reading can be from the calculated one without a reason. It holds the error of the tool and of the equation. A log with a smaller uncertainty acts more strongly on the result.')}</ModelHelp></th></tr></thead>
        <tbody>{jointLogNames.map(log=>{const options=source?jointCurves(source,log):[],{unit}=jointLogs[log];return <tr key={log}><th scope="row">{curveName(log)} <ModelHelp label={curveName(log)}>{t(curveHelp[log])}</ModelHelp></th>
          <td><select aria-label={t('Curve')+': '+curveName(log)} disabled={!options.length} value={options.some(({position})=>position===curves[log])?curves[log]:0} onChange={event=>place({curves:{...curves,[log]:Number(event.target.value)}})}>
            <option value={0}>{t(options.length?'Not used':'No such curve in the file')}</option>{options.map(({position,name,unit,...own})=><option key={position} value={position}>{name}, {unitLabel(unit)}{curveNote(own)}</option>)}</select></td>
          <td><span className="model-unit"><input aria-label={t('Uncertainty')+': '+curveName(log)} inputMode="decimal" autoComplete="off" disabled={!curves[log]} value={errors[log]} onChange={event=>change({errors:{...errors,[log]:event.target.value}})}/> {t(unit)}</span></td></tr>;})}</tbody></table></div>
      <p className="note">{t('The starting uncertainties are our estimate. No expert has checked them yet.')}</p>
      {used.length===needed&&<p className="note">{t(settings.mineral?'Three logs are enough for two minerals, but nothing is left to check them. Add one more to see the misfit.':'Two logs are enough for the volumes, but nothing is left to check them. Add one more to see the misfit.')}</p>}
      <div className="model-fields model-limits">{input('large','Large misfit from','A depth with a larger misfit is marked. One means that the logs differ as much as their uncertainties allow. With 4 they differ twice as much.',settings.largeMisfit,largeMisfit=>change({largeMisfit}))}</div>
      <div className="model-check"><label className="check"><input type="checkbox" disabled={!spare} checked={settings.check&&spare} onChange={event=>change({check:event.target.checked})}/>{t('Predict each log from the others')}</label>
        <ModelHelp label={t('Predict each log from the others')}>{t('The model is calculated again without one log and predicts what this log should read. A log that stands apart is then easier to see. It needs a spare log and takes longer.')}</ModelHelp></div></ModelBlock>
    <ModelBlock title={t('Readings in pure rock, shale and fluid')} number={3}>
      <div className="model-fields">{preset('rock','Rock: usual values','Fills density and slowness of the rock with usual values. Measured grain density of core is better.',rocks)}{preset('fluid','Fluid: usual values','Fills density and slowness of the fluid. Near the hole it is usually mud filtrate.',fluids)}
        <ModelField id={id+'mineral'} label={t('Second mineral')} help={t('Turns on a second mineral beside the rock and fills its usual values. Choose it only when core or cuttings show it: one more unknown makes every volume less certain. Potassium feldspar has high gamma ray, and with one rock the model takes it for shale.')}>{fieldId=>
          <select id={fieldId} value={mineralNow} onChange={event=>chooseMineral(event.target.value)}><option value="">{t('No second mineral')}</option>{Object.entries(minerals).map(([key,{label}])=><option key={key} value={key}>{t(label)}</option>)}<option value="own">{t('Own value')}</option></select>}</ModelField></div>
      {used.length>0&&<div className="table-scroll"><table className="model-result model-joint"><thead><tr><th/>{used.map(log=><th key={log}>{curveName(log)}, {t(jointLogs[log].unit)}</th>)}</tr></thead>
        <tbody>{usedComponents(settings).map(component=>{const {label,help}=componentLabels[component];return <tr key={component}><th scope="row">{t(label)} <ModelHelp label={t(label)}>{t(help)}</ModelHelp></th>
          {used.map(log=><td key={log}>{asked(component,log)?<input aria-label={t(label)+': '+curveName(log)} inputMode="decimal" autoComplete="off" value={properties[component][log]} onChange={event=>change({properties:{...properties,[component]:{...properties[component],[log]:event.target.value}}})}/>:'0'}</td>)}</tr>;})}</tbody></table></div>}</ModelBlock>
    <ModelBlock title={t('Water saturation')} number={4}>
      <div className="model-fields"><ModelField id={id+'resistivity'} label={t('Resistivity curve')} help={t('Resistivity of rock that the mud has not changed: a deep laterolog or induction curve. Shallow curves read the zone with mud filtrate and give a wrong saturation.')}>{fieldId=>
          <select id={fieldId} disabled={!electric.length} value={electric.some(({position})=>position===settings.resistivity)?settings.resistivity:0} onChange={event=>place({resistivity:Number(event.target.value)})}>
            <option value={0}>{t(electric.length?'Do not calculate saturation':'No curve in Ω·m')}</option>{electric.map(({position,name,unit,...own})=><option key={position} value={position}>{name}, {unitLabel(unit)}{curveNote(own)}</option>)}</select>}</ModelField>
        {settings.resistivity>0&&parametersOf('simandoux').map(key=>input(key,saturationLabels[key].label,saturationLabels[key].help,water[key],value=>change({water:{...water,[key]:value}})))}
        {settings.resistivity>0&&settings.limit&&input('doubt','Uncertainty of resistivity, share','How far resistivity can be from the calculated one, as a share of the reading. 0.1 means 10%. A smaller value moves porosity more strongly.',settings.resistivityError,resistivityError=>change({resistivityError}))}</div>
      {settings.resistivity>0&&<><label className="check"><input type="checkbox" checked={settings.limit} onChange={event=>change({limit:event.target.checked})}/>{t('Saturation is not above 100%, and porosity follows it')}</label>
        <p className="note">{t('When it is off, resistivity does not change shale volume and porosity, and saturation above 100% stays visible. When it is on, porosity grows where the pores hold too little water for the reading. A wrong Rw then gives a wrong porosity.')}</p></>}
      <label className="check"><input type="checkbox" checked={settings.confirmed} onChange={event=>change({confirmed:event.target.checked})}/>{t('The values fit this interval')}</label></ModelBlock>
    <ModelBlock title={t('Result')} number={5} mark={outdated&&<OutdatedTag/>}>
      <CalculationStatus state={calculation} problem={prepared.problem}/>
      {result&&stored&&<><div className="table-scroll"><table className="model-result model-volumes"><thead><tr><th/><th>{t('10% of depths below')}</th><th>{t('Median')}</th><th>{t('90% of depths below')}</th></tr></thead>
          <tbody>{rows.map(({label,shares,format})=><tr key={label}><th scope="row">{t(label)}</th><td>{format(shares.p10)}</td><td>{format(shares.median)}</td><td>{format(shares.p90)}</td></tr>)}</tbody></table></div>
        <p className="note" data-testid="joint-depths">{fillMessage(t('Depths: {used}. On {boundary} of them one of the volumes is zero.'),{used:number(result.used),boundary:number(result.boundary)})}</p>
        {share!==undefined&&result.worst?<Callout compact intent={share>.1?'warning':undefined} className="model-above" data-testid="joint-misfit">{fillMessage(t('Large misfit: {count} depths, {share} of all. The largest difference is in this log: {log}, on average {times} of its uncertainty.'),{count:number(result.largeMisfit!),share:percent(share),log:curveName(result.worst),times:digits(result.errors[result.worst]!)})}
            {share>.1&&<> {t('Most often the readings in rock or shale do not fit, or the interval holds another mineral.')}</>}</Callout>:<p className="note">{t('There is no spare log, so the misfit is not known.')}</p>}
        {result.limited!==undefined&&<p className="note" data-testid="joint-limited">{fillMessage(t('The limit of saturation changed the volumes at {count} depths.'),{count:number(result.limited)})}</p>}
        {!!result.aboveOne&&<Callout compact intent="warning" className="model-above">{fillMessage(t('Above 100%: {count} depths, {share} of all. The values are kept as they are. Usually Rw is too high, or porosity, a and m do not fit the rock.'),{count:number(result.aboveOne),share:percent(result.aboveOne/result.used)})}</Callout>}
        <p className="note">{fillMessage(t('Uncertainty from the logs alone: shale volume ±{shale}, porosity ±{porosity}. Errors of the readings in pure rock and shale are not included.'),{shale:percent(result.uncertainties.shaleVolume),porosity:percent(result.uncertainties.porosity)})}</p>
        {result.uncertainties.mineral!==undefined&&(result.uncertainties.mineral>.25?<Callout compact intent="warning" className="model-above" data-testid="joint-mineral">{fillMessage(t('The second mineral is almost not determined: ±{share} from the logs alone. Shale and porosity are more certain. Do not read its share as a composition.'),{share:percent(result.uncertainties.mineral)})}</Callout>:
          <p className="note" data-testid="joint-mineral">{fillMessage(t('Uncertainty of the second mineral from the logs alone: ±{share}.'),{share:percent(result.uncertainties.mineral)})}</p>)}
        {result.checks&&<><h5>{t('Each log predicted from the others')}</h5><div className="table-scroll"><table className="model-result model-joint" data-testid="joint-checks"><thead><tr><th>{t('Logging method')}</th><th>{t('Median difference')} <ModelHelp label={t('Median difference')}>{t('Predicted minus measured. The number in brackets is the same difference in uncertainties of this log.')}</ModelHelp></th><th>{t('80% of depths')}</th></tr></thead>
          <tbody>{result.checks.map(({log,predicted,difference})=>{const {factor,unit}=jointLogs[log],places=log==='density'||log==='neutron'?3:1;return <tr key={log}><th scope="row">{curveName(log)}</th>{!predicted?<td colSpan={2}>{t('Without this log the volumes cannot be told apart.')}</td>:!difference?<td colSpan={2}>{t('No readings to compare')}</td>:
            <><td>{signed(difference.median/factor,places)} {t(unit)} ({signed(difference.median/stored.input.uncertainties[log]!)})</td><td>{signed(difference.p10/factor,places)} … {signed(difference.p90/factor,places)}</td></>}</tr>;})}</tbody></table></div>
          <p className="note">{t('One log with a large difference is not always the wrong one. Its readings in rock or shale can be wrong, or another log pulls the volumes.')}</p></>}
        {Object.keys(result.excludedCounts).length>0&&<p className="note" data-testid="model-excluded">{t('Depths without a value:')} {excluded(result.excludedCounts)}.</p>}
        {!!result.saturationExcludedCounts&&Object.keys(result.saturationExcludedCounts).length>0&&<p className="note">{t('Depths without saturation:')} {excluded(result.saturationExcludedCounts)}.</p>}</>}
      <Callout compact intent="primary" className="model-beyond">{t('A small misfit does not prove the volumes: different minerals can give the same readings. Gas near the hole, washouts and thin layers also shift the result.')}</Callout></ModelBlock>
    <CoreCheck number={6} core={settings.core} change={core=>change({core})} sources={sources} well={source?.logs.well??''} comparison={comparison}
      result="Compared core points: {count}. Effective porosity minus core: median {median}, mean absolute difference {mae} percentage points."
      how="Each point is compared with the nearest depth of the log. Core follows the depth match of the file when there is one. Dried core often shows total porosity, which is larger than effective porosity in shale."/>
    <ModelBlock title={t('Comparison with a calculation chain')} number={7}>
      {counted.length?<><p className="note">{t('Opens shale volume, porosity and saturation of both calculations on the same tracks.')}</p>
        <div className="model-charts">{counted.map(item=><Button key={item.id} small disabled={!result} title={result?undefined:t('Charts appear after the calculation.')} onClick={()=>create({title:'With the chain',kind:'tracks',part:'chain',chain:item.id})}>{chartName(item,t)}</Button>)}</div></>:
        <p className="note">{t(chains.length?'The chain of this file is not calculated yet. Open its page and finish it.':'Create a calculation chain for the same file in the catalog to see both results side by side.')}</p>}</ModelBlock>
  </ModelFrame>;
}
