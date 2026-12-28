import {useMemo,useState} from 'react';
import {Button} from '@blueprintjs/core';
import {useLanguage,countLabel,fillMessage} from '../i18n';
import SelectionFilters from '../SelectionFilters';
import {subsetMembers,subsetScope,toColumnFilters,toSubsetFilters} from '../subsets';
import type {AnalysisSource,Subset,SubsetScope} from '../subsets';
import {readMembers} from './PanelData';
import type {AnalysisSession} from './PanelData';

export type SubsetEdit={subset:Subset;created:boolean;panel?:string};
export default function SubsetPanel({subsets,setSubsets,sources,sourceId,open,setOpen,editing,setEditing,create,usage,removed,applied}:AnalysisSession&{
  sourceId:string;open:boolean;setOpen:(open:boolean)=>void;editing?:SubsetEdit;setEditing:(edit?:SubsetEdit)=>void;
  create:(sourceId:string)=>void;usage:(id:string)=>number;removed:(id:string)=>void;applied:(subset:Subset,panel:string)=>void;
}){
  const {t}=useLanguage();
  const [target,setTarget]=useState('');
  const chosen=sources.find(source=>source.id===target)??sources.find(source=>source.id===sourceId)??sources[0];
  const ordered=[...subsets].sort((a,b)=>Number(b.sourceId===sourceId)-Number(a.sourceId===sourceId));
  function remove(subset:Subset){
    const panels=usage(subset.id);
    if(panels&&!window.confirm(fillMessage(t('Tabs that use “{name}”: {count}. Delete the subset? Its series will be removed.'),{name:subset.name,count:panels})))return;
    setSubsets(previous=>previous.filter(item=>item.id!==subset.id));
    removed(subset.id);
    if(editing?.subset.id===subset.id)setEditing();
  }
  return <details className="workspace-subsets" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{t('Subsets')} <span className="note">{subsets.length}</span></summary>
    {!subsets.length&&!editing&&<p className="note">{t('A subset keeps the rows that match your conditions, for example one well or a depth interval. Use it in charts and tables, or compare several on one crossplot.')}</p>}
    <ul className="subset-list" aria-label={t('Subsets')}>{ordered.map(subset=><SubsetRow key={subset.id} subset={subset} source={sources.find(source=>source.id===subset.sourceId)}
      edit={()=>setEditing({subset,created:false})} remove={()=>remove(subset)}
      copy={()=>setEditing({created:true,subset:{...subset,id:crypto.randomUUID(),name:fillMessage(t('{name} (copy)'),{name:subset.name}),filters:subset.filters.map(filter=>({...filter,id:crypto.randomUUID()}))}})}/>)}</ul>
    {editing?<SubsetEditor key={editing.subset.id} edit={editing} source={sources.find(source=>source.id===editing.subset.sourceId)} cancel={()=>setEditing()}
      save={subset=>{setSubsets(previous=>previous.some(item=>item.id===subset.id)?previous.map(item=>item.id===subset.id?subset:item):[...previous,subset]);setEditing();if(editing.panel)applied(subset,editing.panel);}}/>:
      <div className="dock-controls">
        {sources.length>1&&<label>{t('Dataset')}<select aria-label={t('Dataset of the new subset')} value={chosen?.id??''} onChange={event=>setTarget(event.target.value)}>
          {sources.map(source=><option key={source.id} value={source.id}>{source.name}</option>)}</select></label>}
        <Button small icon="plus" disabled={!chosen} onClick={()=>chosen&&create(chosen.id)}>{t('New subset')}</Button>
      </div>}
    <p className="note">{t('Subsets stay in this tab until it is closed. They are not saved in a project file.')}</p>
  </details>;
}

function SubsetRow({subset,source,edit,copy,remove}:{subset:Subset;source?:AnalysisSource;edit:()=>void;copy:()=>void;remove:()=>void}){
  const {t,language}=useLanguage();
  const {members,error}=useMemo(()=>readMembers(source,subset),[source,subset]);
  return <li><strong>{subset.name}</strong><span className="note">{source?.name}</span>
    {error?<span role="alert">{t(error)}</span>:members&&<span>{fillMessage(t('{matched} of {total}'),{matched:members.matched,total:members.total})} {countLabel(language,'records',members.total)}</span>}
    <span><Button small minimal icon="edit" aria-label={fillMessage(t('Edit subset {name}'),{name:subset.name})} onClick={edit}/>
      <Button small minimal icon="duplicate" aria-label={fillMessage(t('Duplicate subset {name}'),{name:subset.name})} onClick={copy}/>
      <Button small minimal icon="trash" aria-label={fillMessage(t('Delete subset {name}'),{name:subset.name})} onClick={remove}/></span>
  </li>;
}

function SubsetEditor({edit,source,save,cancel}:{edit:SubsetEdit;source?:AnalysisSource;save:(subset:Subset)=>void;cancel:()=>void}){
  const {t,language}=useLanguage();
  const scope=source&&subsetScope(source);
  const [name,setName]=useState(edit.subset.name),[filters,setFilters]=useState(edit.subset.filters),[error,setError]=useState('');
  // The count follows the draft. Charts keep the saved conditions until they are applied.
  const preview=useMemo(()=>{
    if(!scope)return undefined;
    try{return subsetMembers(scope,filters);}catch{return undefined;}
  },[scope,filters]);
  if(!scope)return <p role="alert">{t('The dataset of this subset is unavailable.')}</p>;
  return <form className="subset-editor" aria-label={t(edit.created?'New subset':'Edit subset')} onSubmit={event=>{
    event.preventDefault();
    if(!name.trim())return setError('Enter a subset name.');
    try{subsetMembers(scope,filters);}catch(problem){return setError(problem instanceof Error?problem.message:String(problem));}
    save({...edit.subset,name:name.trim(),filters});
  }}>
    <div className="dock-controls"><label>{t('Subset name')}<input value={name} maxLength={80} onChange={event=>{setName(event.target.value);setError('');}}/></label><span className="note">{source.name}</span></div>
    <SelectionFilters source={editorSource(scope)} filters={toColumnFilters(scope,filters)} update={next=>{setFilters(toSubsetFilters(scope,next));setError('');}}/>
    {error&&<p role="alert">{t(error)}</p>}
    <div className="dock-controls">
      <Button small type="submit" intent="primary">{t(edit.created?'Create subset':'Apply conditions')}</Button>
      <Button small onClick={cancel}>{t('Cancel')}</Button>
      <span className="note" role="status">{preview&&<>{fillMessage(t('{matched} of {total}'),{matched:preview.matched,total:preview.total})} {countLabel(language,'records',preview.total)}
        {preview.missing>0&&<> · {t('without a value:')} {preview.missing}</>}
        {preview.repeated>0&&<> · {t('with repeated values:')} {preview.repeated}</>}</>}</span>
    </div>
  </form>;
}
/** Units are shown next to local columns. Names of measurement groups already contain them. */
const editorSource=({schema,table}:SubsetScope)=>({table,decimal:schema.decimal,domains:schema.fields.map(field=>field.analysisUnit),
  units:Object.fromEntries(schema.fields.flatMap((field,index)=>field.analysisUnit&&field.unit?[[index,{quantity:field.quantity!,unit:field.unit}]]:[]))});
