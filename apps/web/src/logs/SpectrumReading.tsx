import {useMemo} from 'react';
import type {CSSProperties} from 'react';
import {fillMessage,useLanguage} from '../i18n';
import {nearestSample} from './trackModel';
import {amplitudeReader,colorRamp,spectrumAxis} from './spectrumModel';
import type {SpectrumView} from './spectrumModel';
import type {LogSource,SourceSpectrum} from './logSource';

/** The spectrum of the closest recorded depth. Neighbours are never averaged. */
export function readSpectrum(source:LogSource,spectrum:SourceSpectrum,density:boolean,cursor:number|null){
  if(cursor===null)return null;
  const {logs}=source,row=nearestSample(logs.depthsM,cursor),values=new Float64Array(spectrum.positions.length),shown=new Float64Array(values.length);
  if(!amplitudeReader(logs,spectrum,false)(row,values))return {depth:logs.depthsM[row],values:null,shown:null,sum:NaN};
  amplitudeReader(logs,spectrum,density)(row,shown);
  return {depth:logs.depthsM[row],values,shown,sum:values.reduce((sum,value)=>sum+value,0)};
}
export const densityUnit=(unit:string,decade:string)=>(unit||'—')+'/'+decade;

/** Heading of a spectrum track: the spectrum at the cursor over the T2 axis, then the colors. */
export function SpectrumHeading({source,own,view,spectrum,cursor,outside}:{
  source:LogSource;own:boolean;view:SpectrumView;spectrum:SourceSpectrum;cursor:number|null;outside:{below:number;above:number};
}){
  const {t,language}=useLanguage();
  const axis=useMemo(()=>spectrumAxis(spectrum),[spectrum]);
  const reading=readSpectrum(source,spectrum,view.density,cursor);
  const number=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:4});
  const unit=view.density?densityUnit(spectrum.unit,t('decade')):spectrum.unit||'—';
  const shown=reading?.shown,top=Math.max(view.scale.high,...[...shown??[]].filter(value=>!Number.isNaN(value)));
  // A bin without a width has no density, so the step line is broken there.
  let path='',joined=false;
  shown?.forEach((value,index)=>{
    if(Number.isNaN(value)){joined=false;return;}
    const y=(48-46*Math.max(0,value)/top).toFixed(2);
    path+=`${joined?'L':'M'}${(axis.edges[index]*100).toFixed(3)} ${y}L${(axis.edges[index+1]*100).toFixed(3)} ${y}`;joined=true;
  });
  const {below,above}=outside;
  return <div className="track-legend track-spectrum">
    <span className="track-name"><strong>{spectrum.name}</strong>{!own&&<small> {source.name}</small>}</span>
    <output>{!reading?'—':reading.values?'Σ '+number(reading.sum)+' '+spectrum.unit:t('no value')}{reading&&<small> @ {reading.depth.toLocaleString(language,{maximumFractionDigits:3})}</small>}</output>
    <div className="spectrum-steps"><svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden>
      {axis.ticks.map(({x})=><line key={x} x1={x*100} x2={x*100} y1="0" y2="50" vectorEffect="non-scaling-stroke"/>)}
      <path d={path} vectorEffect="non-scaling-stroke"/></svg><small aria-hidden>{number(top)} {unit}</small></div>
    <div className="spectrum-ticks">{axis.ticks.map(({x,label})=><span key={x} style={{left:x*100+'%',transform:`translateX(${x<.03?0:x>.97?-100:-50}%)`}}>{label.toLocaleString(language)}</span>)}</div>
    <span className="note">{t(axis.times?'T2, ms':'Bin number, T2 is not known')}</span>
    {view.display==='curves'?<span className="spectrum-height"><i aria-hidden style={{height:view.height}}/>{fillMessage(t('Height of the bar: {value}'),{value:number(view.scale.high)+' '+unit})}</span>:<><span className="spectrum-colors" aria-hidden style={{'--ramp':colorRamp(false).join(','),'--ramp-dark':colorRamp(true).join(',')} as CSSProperties}/>
    <span className="track-scale-text"><span>{number(view.scale.low)}</span><span>{unit}</span><span>{number(view.scale.high)}</span></span></>}
    <small className="note"><span className="spectrum-missing" aria-hidden/> {t('no data')}{view.display==='map'&&below+above>0&&' · '+fillMessage(t('{count} outside the colors'),{count:(below+above).toLocaleString(language)})}</small>
  </div>;
}

/** The same spectrum in numbers. */
export function SpectrumTable({source,view,spectrum,cursor}:{source:LogSource;view:SpectrumView;spectrum:SourceSpectrum;cursor:number|null}){
  const {t,language}=useLanguage(),reading=readSpectrum(source,spectrum,view.density,cursor);
  const number=(value:number)=>Number.isNaN(value)?'—':value.toLocaleString(language,{maximumSignificantDigits:4});
  const edges=spectrum.edgesMs,range=(index:number)=>!edges?String(index+1):edges[index]===null?'< '+number(edges[index+1]!):number(edges[index]!)+'–'+number(edges[index+1]!);
  const depth=reading&&reading.depth.toLocaleString(language,{maximumFractionDigits:3})+' '+t('m');
  return <details className="spectrum-table"><summary>{t('Spectrum in numbers')}: {spectrum.name}</summary>
    {!reading?<p className="note">{t('Point at a depth on the tracks.')}</p>:!reading.values?<p>{depth}: {t('no value')}</p>
      :<div tabIndex={0} role="region" aria-label={t('Spectrum in numbers')+': '+spectrum.name}><table><caption>{depth}, {t('sum')} {number(reading.sum)} {spectrum.unit}</caption>
        <tbody><tr><th scope="row">{t(edges?'T2, ms':'Bin')}</th>{spectrum.positions.map((position,index)=><td key={position}>{range(index)}</td>)}</tr>
          <tr><th scope="row">{spectrum.unit||'—'}</th>{[...reading.values].map((value,index)=><td key={index}>{number(value)}</td>)}</tr>
          {view.density&&<tr><th scope="row">{densityUnit(spectrum.unit,t('decade'))}</th>{[...reading.shown!].map((value,index)=><td key={index}>{number(value)}</td>)}</tr>}
        </tbody></table></div>}
  </details>;
}
