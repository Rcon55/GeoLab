import {useEffect,useMemo,useRef,useState} from 'react';
import {fillMessage,useLanguage} from '../i18n';
import {maxBytes} from '../../../../src/geolab/well_logs.ts';
import type {LasProblem,LogSet} from '../../../../src/geolab/well_logs.ts';
import {curveUnit,meantUnit} from '../dictionary/set';
import type {Suggestion} from '../dictionary/set';
import {useActiveSet,useDictionary,useQuantities} from '../dictionary/quantities';
import {canRemember,dictionaryStore,rememberChoices} from '../dictionary/store';
import type {Encoding} from '../../../../src/geolab/table_import.ts';
import type {LasReply,LasRequest} from './las.worker';
import {curveSuggestions,quantitiesFor,summarizeCurve} from './logSource';
import type {LogSource,SourceSpectrum} from './logSource';
import {suggestSpectra} from '../../../../src/geolab/log_spectra.ts';
import SpectrumForm from './SpectrumForm';
import './logs.css';

const problems:Record<LasProblem,string>={
  size:'The file is larger than 200 MB or has more than 20 million samples. Keep only the curves you need.',
  encoding:'The names in this file use an unknown encoding. Choose the encoding.',
  version:'Only LAS 1.2 and 2.0 are supported.',
  wrap:'The header does not say whether lines are wrapped (WRAP).',
  null:'The header has no valid NULL value.',
  curves:'The header needs a depth column and at least one curve.',
  data:'The file has no data section (~A).',
  section:'Another section follows the data.',
  header:'The header line cannot be read.',
  'depth-unit':'The first column is not depth in metres or feet.',
  number:'A data value is not a number.',
  width:'The number of values differs from the number of curves in the header.',
  incomplete:'The data end inside a record.',
  empty:'The data section is empty.',
  'depth-missing':'A depth is missing.',
  'depth-repeats':'A depth is repeated.',
  'depth-turns':'Depth changes direction inside the file.',
};
const encodings:Encoding[]=['utf-8','windows-1251','windows-1252'];
export const depthKinds={unknown:'Depth, kind not stated',measured:'Measured depth',vertical:'True vertical depth'} as const;
type Loaded={logs:LogSet;checksum:string};
type Problem={text:string;line?:number;encoding?:boolean};

/** Reads one LAS file in a worker and shows what it holds before it joins the session. */
export default function LasImport({file,add,close}:{
  file:File;/** False when the file was not added. */add:(source:Omit<LogSource,'id'|'name'>)=>boolean;close:()=>void;
}){
  const {t,language}=useLanguage(),{nameOf,choices}=useQuantities(),ready=canRemember(useDictionary()),set=useActiveSet()?.set;
  const [encoding,setEncoding]=useState<Encoding>();
  const [loaded,setLoaded]=useState<Loaded>();
  const [problem,setProblem]=useState<Problem>();
  const [quantities,setQuantities]=useState<Record<number,string>>({});
  const [suggested,setSuggested]=useState<Record<number,Suggestion>>({});
  /** Curves whose names go to the active set together with the file. */
  const [remembered,setRemembered]=useState<readonly number[]>([]);
  const [depthKind,setDepthKind]=useState<LogSet['depthKind']>('unknown');
  const [spectra,setSpectra]=useState<SourceSpectrum[]>([]);
  const [building,setBuilding]=useState<{name:string;positions:number[]}|'manual'>();
  const [declined,setDeclined]=useState<string[]>([]);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    setLoaded(undefined);setProblem(undefined);setSpectra([]);setBuilding(undefined);setDeclined([]);
    heading.current?.focus();
    if(file.size>maxBytes){setProblem({text:problems.size});return;}
    let gone=false;
    const worker=new Worker(new URL('./las.worker.ts',import.meta.url),{type:'module'});
    worker.onmessage=({data}:MessageEvent<LasReply>)=>{
      if('logs' in data)void dictionaryStore.load().then(()=>{
        if(gone)return;
        const found=curveSuggestions(data.logs,dictionaryStore.active);
        setLoaded(data);setSuggested(found);setRemembered([]);
        setQuantities(Object.fromEntries(Object.entries(found).flatMap(([position,{quantity}])=>quantity?[[position,quantity]]:[])));
      });
      else if('problem' in data)setProblem({text:problems[data.problem],line:data.line,encoding:data.problem==='encoding'});
      else setProblem({text:data.failure});
      worker.terminate();
    };
    worker.onerror=()=>setProblem({text:'The LAS reader could not start. Reload the page.'});
    worker.postMessage({file,encoding} satisfies LasRequest);
    return ()=>{gone=true;worker.terminate();};
  },[file,encoding]);
  const logs=loaded?.logs;
  const curves=useMemo(()=>logs?.curves.map(curve=>summarizeCurve(curve,logs.depthsM))??[],[logs]);
  const suggestions=useMemo(()=>logs?suggestSpectra(logs):[],[logs]);
  const offered=suggestions.filter(({name,positions})=>!declined.includes(name)&&!spectra.some(spectrum=>spectrum.positions.some(position=>positions.includes(position))));
  const curveName=(position:number)=>logs!.curves.find(curve=>curve.position===position)!.name;
  const number=(value:number,digits=6)=>value.toLocaleString(language,{maximumSignificantDigits:digits});
  const empty=curves.filter(({count})=>!count).length;
  const names=curves.map(({curve})=>curve.name),repeated=[...new Set(names.filter((name,index)=>names.indexOf(name)!==index))];
  const depths=logs?.depthsM,ends=depths?[depths[0],depths[depths.length-1]].sort((a,b)=>a-b):[];

  const label=new Map(choices.map(item=>[item.id,item.label])),ids=choices.map(item=>item.id);
  function confirm(){
    if(!loaded||!logs)return;
    // An own unit goes into the curve with its factor, so the file needs no set afterwards.
    const declared=logs.curves.map(curve=>{const quantity=quantities[curve.position],unit=quantity&&curveUnit(set,quantity,curve.unit);return unit?{...curve,unit}:curve;});
    if(!add({fileName:file.name,checksum:loaded.checksum,logs:{...logs,curves:declared,depthKind},quantities,spectra,images:[]}))return;
    rememberChoices(logs.curves.flatMap(({position,name,unit})=>{
      const quantity=quantities[position];
      return remembered.includes(position)&&quantity&&quantity!==suggested[position]?.quantity?[{name,quantity,unit:meantUnit(set,quantity,unit)!}]:[];
    }),t('My set'));
  }

  return <div className="import-draft" data-testid="las-import">
    <h3 ref={heading} tabIndex={-1}>{t('Check the well logs')}: {file.name}</h3>
    {!logs&&!problem&&<p role="status">{t('Reading local file…')}</p>}
    {problem&&<p role="alert">{problem.line!==undefined&&fillMessage(t('Line {line}:'),{line:problem.line})+' '}{t(problem.text)}</p>}
    {problem?.encoding&&<label>{t('Encoding')} <select value={encoding??''} onChange={event=>setEncoding(event.target.value as Encoding)}>
      <option value="" disabled>{t('Choose the encoding')}</option>{encodings.map(item=><option key={item}>{item}</option>)}</select></label>}
    {logs&&<>
      <p className="las-summary"><strong>{logs.well||t('Well not named')}</strong> · {fillMessage(t('{from}–{to} m, {count} depths, {curves} curves'),
        {from:number(ends[0]),to:number(ends[1]),count:logs.depthsM.length.toLocaleString(language),curves:logs.curves.length})}</p>
      <div className="import-format"><label>{t('Depth in the file')}<select value={depthKind} onChange={event=>setDepthKind(event.target.value as LogSet['depthKind'])}>
        {Object.entries(depthKinds).map(([key,label])=><option key={key} value={key}>{t(label)}</option>)}</select></label>
        {!/^m$/i.test(logs.depthUnit)&&<span className="note">{t('Depth is converted from feet to metres.')}</span>}</div>
      <p className="note">{t('The file does not say which curves are measured and which are calculated. A quantity is needed for standard scales and unit conversion; check the suggested ones.')}</p>
      {empty>0&&<p className="note">{t('Curves without values:')} {empty}</p>}
      {repeated.length>0&&<p className="note">{t('Repeated curve names, told apart by their number:')} {repeated.join(', ')}</p>}
      <div className="import-review" tabIndex={0} role="region" aria-label={t('Curves of the file')}><table>
        <thead><tr><th>№</th><th>{t('Curve')}</th><th>{t('Quantity')}</th><th>{t('Unit')}</th><th>{t('Description')}</th><th className="import-number">{t('Values')}</th><th className="import-number">{t('Interval, m')}</th><th className="import-number">{t('Range')}</th></tr></thead>
        <tbody>{curves.map(({curve,count,from,to,min,max})=>{
          const known=quantitiesFor(curve.unit,ids,set),suggestion=suggested[curve.position],chosen=quantities[curve.position];
          return <tr key={curve.position}><td>{curve.position}</td><th scope="row">{curve.name}</th>
            <td>{known.length?<select aria-label={t('Quantity')+': '+curve.name+' '+curve.position} value={quantities[curve.position]??''} onChange={event=>{
              const {[curve.position]:_,...rest}=quantities;
              setQuantities(event.target.value?{...rest,[curve.position]:event.target.value}:rest);
            }}><option value="">{t('Not declared')}</option>{known.map(key=><option key={key} value={key}>{label.get(key)}</option>)}</select>
              :<span className="note">{t('Unit not recognized')}</span>}
              {chosen&&chosen===suggestion?.quantity&&suggestion.from==='set'&&<small>{t('from the set')}</small>}
              {!chosen&&suggestion?.several&&<small>{t('Several')}: {suggestion.several.map(nameOf).join(', ')}</small>}
              {chosen&&chosen!==suggestion?.quantity&&<label className="import-remember"><input type="checkbox" disabled={!ready} checked={remembered.includes(curve.position)} aria-label={fillMessage(t('Remember {name}'),{name:curve.name+' '+curve.position})}
                onChange={event=>setRemembered(previous=>event.target.checked?[...previous,curve.position]:previous.filter(item=>item!==curve.position))}/>{t('remember')}</label>}</td>
            <td>{curve.unit||'—'}</td><td title={curve.description}>{curve.description}</td><td className="import-number">{count.toLocaleString(language)}</td>
            <td className="import-number">{count?number(from)+'–'+number(to):'—'}</td><td className="import-number">{count?number(min,4)+' … '+number(max,4):'—'}</td></tr>;
        })}</tbody></table></div>
      <section className="las-spectra" aria-label={t('NMR spectra')}>
        {spectra.map(spectrum=><p key={spectrum.id}><strong>{t('Spectrum')} {spectrum.name}</strong> · {fillMessage(t('{count} columns:'),{count:spectrum.positions.length})} {curveName(spectrum.positions[0])}…{curveName(spectrum.positions[spectrum.positions.length-1])} <button type="button" className="secondary" onClick={()=>setSpectra(previous=>previous.filter(item=>item.id!==spectrum.id))}>{t('Remove')}</button></p>)}
        {building?<SpectrumForm key={building==='manual'?'':building.name} logs={logs} suggested={building==='manual'?undefined:building} cancel={()=>setBuilding(undefined)}
          confirm={spectrum=>{setSpectra(previous=>[...previous,{...spectrum,id:'spectrum:'+crypto.randomUUID()}]);setBuilding(undefined);}}/>:<>
          {offered.map(item=><p key={item.name}>{fillMessage(t('Columns {from}–{to} have consecutive numbers and may be an NMR spectrum.'),{from:curveName(item.positions[0]),to:curveName(item.positions[item.positions.length-1])})} <button type="button" onClick={()=>setBuilding(item)}>{t('Check and build')}</button> <button type="button" className="secondary" onClick={()=>setDeclined(previous=>[...previous,item.name])}>{t('Not a spectrum')}</button></p>)}
          <button type="button" className="secondary" onClick={()=>setBuilding('manual')}>{t('Build an NMR spectrum from columns…')}</button></>}
      </section>
    </>}
    <div className="import-confirm">
      {logs&&loaded&&<button type="button" disabled={!!building} onClick={confirm}>{t('Add and open the logs')}</button>}
      <button type="button" className="secondary" onClick={close}>{t(logs?'Cancel':'Close')}</button>
    </div>
  </div>;
}
