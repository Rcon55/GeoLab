import {useMemo,useState} from 'react';
import {fillMessage,useLanguage} from '../i18n';
import {SpectrumError,buildSpectrum,comparePorosity,firstDecrease} from '../../../../src/geolab/log_spectra.ts';
import type {LogSpectrum,SpectrumKind,SpectrumProblem} from '../../../../src/geolab/log_spectra.ts';
import type {LogSet} from '../../../../src/geolab/well_logs.ts';
import {readEdges} from './logSource';

const spectrumProblems:Record<SpectrumProblem,string>={
  columns:'Choose at least two columns.',
  units:'The columns have different units.',
  decreasing:'The values decrease from one column to the next, so the columns are not cumulative.',
  'edge-count':'The number of boundaries does not match the number of columns.',
  'edge-value':'Boundaries are positive numbers.',
  'edge-order':'Boundaries increase from the shortest time to the longest.',
};

/** Builds one spectrum from columns of a file. It states facts about the columns and leaves the choice to the person. */
export default function SpectrumForm({logs,suggested,confirm,cancel}:{
  logs:LogSet;suggested?:{name:string;positions:number[]};confirm:(spectrum:LogSpectrum)=>void;cancel:()=>void;
}){
  const {t,language}=useLanguage();
  const [name,setName]=useState(suggested?.name.replace(/[^\p{L}\p{N}]+$/u,'')||'T2');
  const [positions,setPositions]=useState<number[]>(suggested?.positions??[]);
  const [kind,setKind]=useState<SpectrumKind>();
  const [porosity,setPorosity]=useState(0);
  const [text,setText]=useState('');
  const [problem,setProblem]=useState<{code:SpectrumProblem;depthM?:number}>();
  const curve=(position:number)=>logs.curves.find(item=>item.position===position)!;
  const unit=positions.length?curve(positions[0]).unit:undefined;
  const comparable=logs.curves.filter(item=>unit!==undefined&&item.unit.toLowerCase()===unit.toLowerCase()&&!positions.includes(item.position));
  const reference=comparable.some(item=>item.position===porosity)?porosity:0;
  const enough=positions.length>1;
  const decrease=useMemo(()=>enough?firstDecrease(logs,positions):null,[logs,positions,enough]);
  const compared=useMemo(()=>enough&&reference?comparePorosity(logs,positions,reference):undefined,[logs,positions,reference,enough]);
  const number=(value:number)=>value.toLocaleString(language,{maximumSignificantDigits:4});
  const depth=(value:number)=>value.toLocaleString(language,{maximumFractionDigits:3});
  function submit(){
    if(!kind)return;
    try{confirm(buildSpectrum(logs,{name:name.trim()||'T2',positions,kind,edgesMs:readEdges(text,positions.length),porosity:reference||null}));}
    catch(error){if(!(error instanceof SpectrumError))throw error;setProblem({code:error.code,depthM:error.depthM});}
  }
  const changed=()=>setProblem(undefined);
  return <form className="spectrum-form" aria-label={t('NMR spectrum')} onSubmit={event=>{event.preventDefault();event.stopPropagation();submit();}}>
    <label>{t('Spectrum name')}<input value={name} maxLength={80} onChange={event=>setName(event.target.value)}/></label>
    <fieldset><legend>{t('Columns from the shortest T2 to the longest')}</legend>
      <p className="spectrum-order">{positions.length?fillMessage(t('{count} columns:'),{count:positions.length})+' '+positions.map(position=>curve(position).name).join(', '):t('Click columns in the order of T2.')}</p>
      <div className="spectrum-columns">{logs.curves.map(item=><label key={item.position}><input type="checkbox" checked={positions.includes(item.position)}
        disabled={unit!==undefined&&item.unit!==unit} onChange={event=>{changed();setPositions(event.target.checked?[...positions,item.position]:positions.filter(position=>position!==item.position));}}/>
        {item.name}{item.unit&&' ['+item.unit+']'}</label>)}</div>
    </fieldset>
    <label>{t('Total porosity for the check')}<select value={reference} onChange={event=>setPorosity(Number(event.target.value))}>
      <option value={0}>{t('Not chosen')}</option>{comparable.map(item=><option key={item.position} value={item.position}>{item.name}{item.description&&' · '+item.description}</option>)}</select></label>
    {enough&&<div className="spectrum-facts" role="status">
      <p>{decrease===null?t('The values never decrease from column to column.'):fillMessage(t('The values decrease from column to column. First at {depth} m.'),{depth:depth(decrease)})}</p>
      {compared&&(compared.last&&compared.sum?<table><thead><tr><th>{fillMessage(t('Difference from {name}, {unit}'),{name:curve(reference).name,unit:unit||'—'})}</th><th>{t('Median')}</th><th>{t('Largest')}</th></tr></thead><tbody>
        <tr><th scope="row">{t('Last column')}</th><td>{number(compared.last.median)}</td><td>{number(compared.last.max)}</td></tr>
        <tr><th scope="row">{t('Sum of columns')}</th><td>{number(compared.sum.median)}</td><td>{number(compared.sum.max)}</td></tr></tbody></table>
        :<p>{t('The columns and this curve have no common depths.')}</p>)}
    </div>}
    <fieldset><legend>{t('What a column holds')}</legend>
      <label><input type="radio" name="spectrum-kind" checked={kind==='cumulative'} onChange={()=>{changed();setKind('cumulative');}}/>{t('Cumulative: porosity of this bin and all shorter ones. The last column equals the total.')}</label>
      <label><input type="radio" name="spectrum-kind" checked={kind==='separate'} onChange={()=>{changed();setKind('separate');}}/>{t('Separate: porosity of this bin only. The sum equals the total.')}</label>
    </fieldset>
    <label>{t('T2 boundaries, ms')}<input value={text} placeholder={t('Not known')} aria-describedby="spectrum-edges-help" onChange={event=>{changed();setText(event.target.value);}}/></label>
    <p id="spectrum-edges-help" className="note">{fillMessage(t('Separate numbers with spaces: {all} from shortest to longest, or {open} when the first bin has no lower boundary. Leave empty when the file does not state them. Bins are then numbered.'),{all:positions.length+1,open:positions.length})}</p>
    {problem&&<p role="alert">{problem.depthM!==undefined&&depth(problem.depthM)+' '+t('m')+': '}{t(spectrumProblems[problem.code])}</p>}
    <div className="import-confirm"><button disabled={!enough||!kind}>{t('Build spectrum')}</button><button type="button" className="secondary" onClick={cancel}>{t('Cancel')}</button></div>
  </form>;
}
