import {useMemo,useState} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import {fillMessage,useLanguage} from '../i18n';
import CoreLinkForm from '../logs/CoreLinkForm';
import type {LogSource} from '../logs/logSource';
import type {AnalysisSource} from '../subsets';
import {ModelBlock,ModelField} from './ModelFrame';
import {typed} from './logInput';
import {corePermeabilities,defaultWindow,fittedText} from './nmrCore';
import type {StoredFit} from './nmrCore';
import {fromCore} from './nmrModel';
import type {NmrSettings} from './nmrModel';

const reasonLabels:Record<string,string>={outside_interval:'outside the interval',core_not_positive:'permeability is zero or less',missing_core:'no depth or value',nothing_calculated:'nothing is calculated around the sample'};

/** Core of the well, the coefficient that it gives, and the way back. */
export default function NmrCoreBlock({id,log,settings,change,sources,fit,waiting}:{id:string;log?:LogSource;settings:NmrSettings;change:(patch:Partial<NmrSettings>)=>void;sources:readonly AnalysisSource[];fit?:StoredFit;/** The numbers belong to other settings. */waiting:boolean}){
  const {t,language}=useLanguage(),[linking,setLinking]=useState(false);
  const cores=useMemo(()=>sources.filter(item=>corePermeabilities(item).length),[sources]),{well,values,equation}=settings,core=cores.find(item=>item.id===well?.sourceId),fields=corePermeabilities(core),chosen=settings.fit;
  const name=equation==='sdr'?'a':'C',number=(value:number,digits=3)=>value.toLocaleString(language,{maximumSignificantDigits:digits}),origin=fromCore(settings);
  const window=typed(chosen?.window??''),wrong=!!chosen&&!(window!==null&&window>0),coefficient=fit&&fit.coefficient!==null?fittedText(fit.coefficient):undefined,same=coefficient!==undefined&&Number(values.coefficient.replace(',','.'))===Number(coefficient);
  const start=(source:AnalysisSource|undefined)=>({field:corePermeabilities(source)[0].ref,window:defaultWindow});
  const left=fit?[...Object.entries(fit.excludedCounts).map(([reason,count])=>[reasonLabels[reason]??reason,count] as const),...fit.unread?[['without one depth and one value',fit.unread] as const]:[]]:[];
  return <ModelBlock title={t('Core and the coefficient')} number={4}>
    {linking&&cores.length?<CoreLinkForm cores={cores} preferred="" well={log?.logs.well??''} cancel={()=>setLinking(false)} confirm={link=>{change({well:link,fit:start(cores.find(item=>item.id===link.sourceId))});setLinking(false);}}/>:
      !core||!well?<p className="note">{t(well?'The core is not loaded.':cores.length?'Measured permeability of this well can stand beside the curve and give the coefficient.':'There is no table of core with depth and permeability in declared units.')} {cores.length>0&&<Button small onClick={()=>setLinking(true)}>{t('Choose core')}</Button>}</p>:<>
      <div className="model-check"><span>{core.name}{well.well&&' · '+well.well}</span>{!chosen&&<Button small onClick={()=>change({fit:start(core)})}>{t('Fit to core')}</Button>}<Button small onClick={()=>change({well:undefined,fit:undefined})}>{t('Remove core')}</Button></div>
      {chosen&&<><div className="model-fields">
          <ModelField id={id+'measured'} label={t('Core permeability')} help={t('The measurement that the curve is fitted to. Permeability to gas is larger than to liquid, most of all in tight rock, and the coefficient follows the kind that you choose.')}>{fieldId=>
            <select id={fieldId} value={chosen.field} onChange={event=>change({fit:{...chosen,field:event.target.value}})}>{!fields.some(({ref})=>ref===chosen.field)&&<option value={chosen.field}>{t('Choose…')}</option>}{fields.map(({ref,name})=><option key={ref} value={ref}>{name}</option>)}</select>}</ModelField>
          <ModelField id={id+'window'} label={t('Averaging window, m')} help={t('The tool sees much more rock than a sample. Each sample is compared with the mean of the curve, by logarithm, in this window around it. Take the vertical resolution of the tool: 0.5 m is a start.')}>{fieldId=>
            <input id={fieldId} inputMode="decimal" autoComplete="off" value={chosen.window} onChange={event=>change({fit:{...chosen,window:event.target.value}})}/>}</ModelField></div>
        {wrong?<p role="status">{t('Enter a window larger than zero.')}</p>:fit?<div data-testid="core-fit">
          {fit.coefficient===null?<p>{fillMessage(t('Samples with a calculated value: {count}, at different depths: {places}. At least five depths are needed to fit the coefficient.'),{count:number(fit.pairs.length),places:number(fit.places)})}</p>:<>
            <table className="model-result model-fit"><tbody>{[[fillMessage(t('{coefficient} by core'),{coefficient:name}),number(fit.coefficient)],[t('Samples compared'),String(fit.pairs.length)],[t('At different depths'),String(fit.places)],[t('Half of the samples differ by less than'),'×'+number(fit.scatter!,2)],[t('Correlation of logarithms'),fit.correlation===null?'—':fit.correlation.toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:2})]].map(([label,value])=><tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table>
            {fit.weak&&<Callout compact intent="warning">{t('Core and the curve are hardly related, so the coefficient would only shift the curve. Match the depths of core and the log first.')}</Callout>}
            <div className="model-check"><Button intent="primary" disabled={waiting||same} onClick={()=>change({values:{...values,coefficient:coefficient!},fitted:{before:origin?origin.before:values.coefficient,value:coefficient!,m:values.m,n:values.n,core:core.name,pairs:fit.pairs.length}})}>{fillMessage(t('Apply {coefficient} = {value}'),{coefficient:name,value:number(Number(coefficient))})}</Button>
              {origin&&<Button onClick={()=>change({values:{...values,coefficient:origin.before},fitted:undefined})}>{fillMessage(t('Return {coefficient} = {value}'),{coefficient:name,value:origin.before})}</Button>}</div>
            <p className="note">{t('The exponents stay as they are. The difference is found on the same samples, so it does not tell how wrong the curve is where there is no core.')}</p></>}
          {left.length>0&&<p className="note">{t('Not compared:')} {left.map(([label,count])=>t(label)+' — '+number(count)).join(', ')}.</p>}
          <p className="note">{t('All measurements of the well are used, also those of other test conditions.')}</p></div>:
          <p className="note" role="status">{t('The comparison appears after the calculation.')}</p>}</>}</>}
  </ModelBlock>;
}
