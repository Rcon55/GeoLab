import {useLanguage,countLabel} from "../i18n";
import {useEffect,useMemo,useRef,useState} from 'react';
import {Button,Callout} from '@blueprintjs/core';
import type {TableSource} from '../explorerData';
import {sourceIdentity} from '../explorerData';
import type {PublicSource} from '../publicData';
import {measurementGroups,pairGroups} from '../scientificQuery';
import DockWorkspace from './DockWorkspace';
import ProjectActions from '../project/ProjectActions';
import RelationEditor from './RelationEditor';
import CurveMappingDialog from './CurveMappingDialog';
import type {MappedCurves} from './CurveMappingDialog';
import type {IdentifiedTable,WorkspaceRelation} from './relations';

export default function WorkspacePage({datasets,publicDatasets,visible,id,setId,projectActive,activation,sessionView,setSessionView}:{
  datasets:TableSource[];
  publicDatasets:PublicSource[];
  visible:boolean;
  id:string;
  setId:(id:string)=>void;
  projectActive:boolean;
  activation:(active:boolean)=>void;
  sessionView:boolean;
  setSessionView:(session:boolean)=>void;
}) {
 const {t,language}=useLanguage();
  const heading=useRef<HTMLHeadingElement>(null);
 const [relation,setRelation]=useState<WorkspaceRelation>();
 const [mapped,setMapped]=useState<MappedCurves>();
 const [editing,setEditing]=useState(false);
 const [mapping,setMapping]=useState(false);
  useEffect(()=>{if(visible)heading.current?.focus();},[visible]);
 const tables=useMemo<IdentifiedTable[]>(()=>datasets.map(source=>({...source,identity:source.identity??sourceIdentity(source.id,source.table)})),[datasets]);
  const sources=[
    ...tables.map(source=>({id:source.id,name:source.name+' (Local)',local:source,public:undefined})),
    ...publicDatasets.map(source=>({id:source.id,name:source.name+' (Public)',local:undefined,public:source})),
  ];
  const selected=id?sources.find(source=>source.id===id):sources[0];
  const counterpart=relation&&tables.find(table=>table.id===relation.rightId);
  const activeRelation=relation&&selected?.id===relation.leftId&&counterpart?.identity.source===relation.index.relation.right?relation:undefined;
  const related=activeRelation?counterpart:undefined;
  const scientific=selected?.public?.data;
  const scalar=useMemo(()=>{
    if(!scientific)return null;
    const {groups}=measurementGroups(scientific);
    const x=groups.find(group=>group.property==='porosity')??groups[0];
    const y=groups.find(group=>group.property==='absolute_permeability'&&group!==x)??groups.find(group=>group!==x);
    if(!x||!y)return null;
    const pairs=pairGroups(scientific.samples,x,y);
    return pairs.paired?pairs:null;
  },[scientific]);
  return <section className="panel">
    <h2 ref={heading} tabIndex={-1}>{t("Workspace")}</h2>
    {projectActive&&sessionView&&<Button onClick={()=>setSessionView(false)}>{t("Return to current project")}</Button>}
    {projectActive&&!sessionView&&activeRelation&&<Button onClick={()=>setSessionView(true)}>{t('Return to session workspace')}</Button>}
    <div hidden={projectActive&&sessionView}><ProjectActions enabled={visible} table={selected?.local} release={selected?.public} activation={activation} confirmCreate={activeRelation?()=>window.confirm(t('This project file contains only the selected source. Linked tables and relationships stay in the current session. Continue?')):undefined}/></div>
    <div hidden={projectActive&&!sessionView}>{(selected||sources.length>0)&&<label>{t("Workspace dataset")}<select value={selected?.id??''} onChange={event=>setId(event.target.value)}>
      {!selected&&<option value="">{t("Choose a dataset")}</option>}
      {sources.map(source=><option key={source.id} value={source.id}>{source.name}</option>)}
    </select></label>}{selected?<>
    {selected.local&&tables.length>1&&<div className="dock-controls"><Button small icon="link" onClick={()=>setEditing(true)}>{t(activeRelation?'Edit relationship':'Link tables')}</Button>
    {activeRelation&&related&&<><span data-testid="active-relation">{selected.local.name} ↔ {related.name} · {activeRelation.index.relation.cardinality} · {t('Session only')}</span><Button small onClick={()=>setMapping(true)}>{t('Map experimental curves')}</Button><Button small onClick={()=>{setRelation(undefined);setMapped(undefined);}}>{t('Remove relationship')}</Button></>}</div>}
    {activeRelation&&<p className="note">{t('Relationships stay in this session. A project file contains one selected source.')}</p>}
    {relation&&selected.id===relation.leftId&&!activeRelation&&<Callout intent="warning">{t('Related source revision is unavailable. Recheck the relationship.')}</Callout>}
    {editing&&selected.local&&<RelationEditor left={selected.local} tables={tables} prior={activeRelation} onClose={()=>setEditing(false)} onConfirm={value=>{setRelation(value);setMapped(undefined);setEditing(false);}}/>}
    {mapping&&related&&activeRelation&&<CurveMappingDialog source={related} sampleColumns={activeRelation.rightColumns} prior={mapped} onClose={()=>setMapping(false)} onConfirm={value=>{setMapped(value);setMapping(false);}}/>}
    {mapped&&activeRelation&&mapped.invalid>0&&<Callout intent="warning">{mapped.invalid} {countLabel(language,'invalidExperimentalRows',mapped.invalid)}</Callout>}
    <DockWorkspace key={selected.id} id={selected.id} name={selected.name} table={selected.local?.table??scalar?.table??null} decimal={selected.local?.decimal??'.'}
      rowIds={selected.local?.identity.rows??scalar?.references.map(reference=>reference.sample)} local={selected.local} references={scalar?.references} scientific={scientific}
      relation={activeRelation?.index} related={related&&{id:related.id,name:related.name,table:related.table,decimal:related.decimal,rowIds:related.identity.rows,local:related,scientific:mapped?.data,curveRevision:mapped?.revision}}/></>:
      <>{id&&<p role="alert">{t("The selected workspace dataset is unavailable.")}</p>}<p>{t("Load a public dataset or a local table in ")}<a href="/import">{t("Import")}</a>.</p></>}</div>
  </section>;
}
