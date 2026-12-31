import {useEffect,useMemo,useState} from 'react';
import {Button} from '@blueprintjs/core';
import {useLanguage,countLabel,fillMessage} from '../i18n';
import SelectionFilters from '../SelectionFilters';
import {subsetMembers,subsetScope,toColumnFilters,toSubsetFilters} from '../subsets';
import type {AnalysisSource,Subset,SubsetScope} from '../subsets';

/** Conditions of one subset. Charts keep the saved conditions until the draft is applied. */
export default function SubsetConditions({subset,created,source,save,cancel,onDirty}:{
  subset:Subset;created:boolean;source?:AnalysisSource;save:(subset:Subset)=>void;cancel:()=>void;onDirty:(dirty:boolean)=>void;
}){
  const {t,language}=useLanguage();
  const scope=source&&subsetScope(source);
  const [name,setName]=useState(subset.name),[filters,setFilters]=useState(subset.filters),[error,setError]=useState(''),[applied,setApplied]=useState(false);
  // The subset can be renamed in the object panel while its conditions are open.
  useEffect(()=>setName(subset.name),[subset.name]);
  const dirty=name!==subset.name||filters!==subset.filters;
  useEffect(()=>onDirty(dirty),[onDirty,dirty]);
  const preview=useMemo(()=>{
    if(!scope)return undefined;
    try{return subsetMembers(scope,filters);}catch{return undefined;}
  },[scope,filters]);
  if(!scope)return <p role="alert">{t('The dataset of this subset is unavailable.')}</p>;
  const edited=()=>{setError('');setApplied(false);};
  return <form className="subset-editor" aria-label={t(created?'New subset':'Subset conditions')} onSubmit={event=>{
    event.preventDefault();
    if(!name.trim())return setError('Enter a subset name.');
    try{subsetMembers(scope,filters);}catch(problem){return setError(problem instanceof Error?problem.message:String(problem));}
    save({...subset,name:name.trim(),filters});setApplied(true);
  }}>
    <div className="dock-controls"><label>{t('Subset name')}<input value={name} maxLength={80} onChange={event=>{setName(event.target.value);edited();}}/></label><span className="note">{source.name}</span></div>
    <p className="note">{t('A subset keeps the rows that match your conditions, for example one well or a depth interval. Check it in the object panel to see only its rows.')}</p>
    <SelectionFilters source={editorSource(scope)} filters={toColumnFilters(scope,filters)} update={next=>{setFilters(toSubsetFilters(scope,next));edited();}}/>
    {error&&<p role="alert">{t(error)}</p>}
    <div className="dock-controls">
      <Button small type="submit" intent="primary">{t(created?'Create subset':'Apply conditions')}</Button>
      <Button small onClick={cancel}>{t(created?'Cancel':'Close')}</Button>
      <span className="note" role="status">{preview&&<>{fillMessage(t('{matched} of {total}'),{matched:preview.matched,total:preview.total})} {countLabel(language,'records',preview.total)}
        {preview.missing>0&&<> · {t('without a value:')} {preview.missing}</>}
        {preview.repeated>0&&<> · {t('with repeated values:')} {preview.repeated}</>}</>}
        {applied&&!dirty&&<> · {t('Conditions applied.')}</>}</span>
    </div>
  </form>;
}
/** Units are shown next to local columns. Names of measurement groups already contain them. */
const editorSource=({schema,table}:SubsetScope)=>({table,decimal:schema.decimal,domains:schema.fields.map(field=>field.analysisUnit),
  units:Object.fromEntries(schema.fields.flatMap((field,index)=>field.analysisUnit&&field.unit?[[index,{quantity:field.quantity!,unit:field.unit}]]:[]))});
