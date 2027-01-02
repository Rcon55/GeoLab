import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {useEffect,useState} from 'react';
import type {Point} from './model';
import type {Exclusion} from '../../../../src/geolab/crossplot_query';
import {useTranslation} from '../i18n';
import type {DiskWindow,DiskSource,MarginalOptions} from '../project/pairWindow';

export const exclusionLabels:Record<Exclusion,string>={
  missing:'Missing values',invalid:'Invalid values',ambiguous:'Ambiguous measurements',
  physical:'Outside physical limits',incompatible:'Incompatible conditions',
  nonpositive:'Nonpositive values on log axes',outside:'Outside axis bounds',
};

export function PairBrowser({points,label,inspect,choose,selected}:{
  points:Point[];label:(id:number)=>string;inspect?:(id:number)=>void;
  choose:(id:number)=>void;selected:ReadonlySet<number>;
}){
  const t=useTranslation();
  const [open,setOpen]=useState(false),[offset,setOffset]=useState(0);
  const start=Math.min(offset,Math.max(0,Math.floor((points.length-1)/50)*50));
  return <details className="pair-browser" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{t('Displayed pairs')} ({points.length})</summary>
    {open&&<>
      <Pager page={start/50} total={points.length} change={page=>setOffset(page*50)}/>
      <ol start={start+1}>{points.slice(start,start+50).map(({x,y,rowId})=>
        <li key={rowId}>
          <button type="button" className="secondary" aria-pressed={selected.has(rowId)} onClick={()=>choose(rowId)}>
            {t('Select pair')} · {label(rowId)} · {x}, {y}
          </button>
          {inspect&&<button type="button" className="secondary" onClick={()=>inspect(rowId)}>{t('Inspect source measurements')}</button>}
        </li>)}</ol>
    </>}
  </details>;
}

function Pager({page,total,change}:{page:number;total:number;change:(value:number)=>void}){
  const t=useTranslation();
  return total>50?<div className="dock-controls">
    <button type="button" className="secondary" disabled={page===0} onClick={()=>change(page-1)}>{t('Previous page')}</button>
    {page+1} / {Math.ceil(total/50)}
    <button type="button" className="secondary" disabled={(page+1)*50>=total} onClick={()=>change(page+1)}>{t('Next page')}</button>
  </div>:null;
}

type Members=NonNullable<DiskWindow['diagnostics'][number]['members']>;
export type Issue={status:string;label:string;inspect?:()=>void;members?:Members;origin?:DiskSource['origin']};

function Candidates({members,origin}:{members:Members;origin:DiskSource['origin']}){
  const t=useTranslation();
  const [page,setPage]=useState(0),[expanded,setExpanded]=useState(false);
  const [result,setResult]=useState<Awaited<ReturnType<Members>>>(),[error,setError]=useState('');
  useEffect(()=>{
    if(!expanded)return;
    let active=true;
    setError('');setResult(undefined);
    void members(page).then(data=>{if(active)setResult(data);},cause=>{if(active)setError(String(cause));});
    return ()=>{active=false;};
  },[members,page,expanded]);
  return <details onToggle={event=>setExpanded(event.currentTarget.open)}>
    <summary>{t('Candidate measurements')}</summary>
    {error?<p role="alert">{error}</p>:!result?<span role="status">{t('Loading…')}</span>:<>
      <Pager page={page} total={50*page+result.targets.length+Number(result.more)} change={setPage}/>
      {result.targets.map(item=><button key={item.measurement} type="button" onClick={()=>origin([item])}>
        {t('Inspect source measurements')} · {item.ordinal}
      </button>)}
    </>}
  </details>;
}
export function Exclusions({counts,page,change,entries}:{
  counts:Record<Exclusion,number>;page:number;change:(n:number)=>void;entries:()=>Issue[];
}){
  const t=useTranslation(),[open,setOpen]=useState(false);
  const keys=Object.keys(exclusionLabels) as Exclusion[];
  const total=keys.reduce((sum,key)=>sum+counts[key],0);
  if(!total)return null;
  return <details className="pair-browser" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{t('Excluded pairs')} ({total}): {keys.filter(key=>counts[key]).map(key=>t(exclusionLabels[key])+' — '+counts[key]).join(', ')}</summary>
    {open&&<>
      <Pager page={page} total={total} change={change}/>
      <ul>{entries().map((item,index)=><li key={index}>
        {t(exclusionLabels[item.status as Exclusion])} · {item.label}
        {item.members&&item.origin&&<Candidates key={item.label} members={item.members} origin={item.origin}/>}
        {item.inspect&&<button type="button" className="secondary" onClick={item.inspect}>{t('Inspect source measurements')}</button>}
      </li>)}</ul>
    </>}
  </details>;
}

export function MarginalControls({axis,options,unit,onChange,positive}:{
  axis:'X'|'Y';options:MarginalOptions;unit?:string;positive:boolean;onChange:(settings:MarginalOptions)=>void;
}){
  const t=useTranslation();
  const update=(patch:Partial<MarginalOptions>)=>onChange({...options,...patch});
  return <fieldset>
    <legend>{axis} · {t('Marginal distribution')} {unit?'['+unitLabel(unit)+']':''}</legend>
    <label>{axis} · {t('Bins')}<input type="number" min={1} max={100} value={options.bins}
      onChange={event=>{const bins=event.target.valueAsNumber;if(Number.isInteger(bins)&&bins>0&&bins<=100)update({bins});}}/></label>
    <label>{axis} · {t('Bin spacing')}<select value={!positive&&options.scale==='log'?'linear':options.scale} onChange={e=>update({scale:e.target.value as MarginalOptions['scale']})}>
      <option value="axis">{t('Match axis')}</option><option value="linear">{t('Linear')}</option>
      <option value="log" disabled={!positive}>{t('Logarithmic')}</option>
    </select></label>
    <label className="check"><input type="checkbox" checked={options.density} onChange={e=>update({density:e.target.checked})}/>{axis} · {t('Marginal density')}</label>
    <label>{axis} · {t('Thickness')} ({options.size} px)<input type="range" min={12} max={60} value={options.size}
      onChange={e=>update({size:e.target.valueAsNumber})}/></label>
  </fieldset>;
}
