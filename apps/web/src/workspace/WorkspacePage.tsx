import {useTranslation} from "../i18n";
import {useEffect,useMemo,useRef} from 'react';
import {Button} from '@blueprintjs/core';
import type {TableSource} from '../explorerData';
import type {PublicSource} from '../publicData';
import {measurementGroups,pairGroups} from '../scientificQuery';
import DockWorkspace from './DockWorkspace';
import ProjectActions from '../project/ProjectActions';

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
 const t=useTranslation();
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(visible)heading.current?.focus();},[visible]);
  const sources=[
    ...datasets.map(source=>({id:source.id,name:source.name+' (Local)',local:source,public:undefined})),
    ...publicDatasets.map(source=>({id:source.id,name:source.name+' (Public)',local:undefined,public:source})),
  ];
  const selected=id?sources.find(source=>source.id===id):sources[0];
  const scientific=selected?.public?.data;
  const scalar=useMemo(()=>{
    if(!scientific)return null;
    const {groups}=measurementGroups(scientific);
    const x=groups.find(group=>group.property==='porosity')??groups[0];
    const y=groups.find(group=>group.property==='absolute_permeability'&&group!==x)??groups.find(group=>group!==x);
    if(!x||!y)return null;
    const pairs=pairGroups(scientific.samples,x,y);
    return pairs.paired?pairs.table:null;
  },[scientific]);
  return <section className="panel">
    <h2 ref={heading} tabIndex={-1}>{t("Workspace")}</h2>
    {projectActive&&sessionView&&<Button onClick={()=>setSessionView(false)}>{t("Return to current project")}</Button>}
    <div hidden={projectActive&&sessionView}><ProjectActions enabled={visible} table={selected?.local} release={selected?.public} activation={activation}/></div>
    <div hidden={projectActive&&!sessionView}>{(selected||sources.length>0)&&<label>{t("Workspace dataset")}<select value={selected?.id??''} onChange={event=>setId(event.target.value)}>
      {!selected&&<option value="">{t("Choose a dataset")}</option>}
      {sources.map(source=><option key={source.id} value={source.id}>{source.name}</option>)}
    </select></label>}{selected?<>
    <DockWorkspace key={selected.id} table={selected.local?.table??scalar} decimal={selected.local?.decimal??'.'}
      scientific={scientific}/></>:
      <>{id&&<p role="alert">{t("The selected workspace dataset is unavailable.")}</p>}<p>{t("Load a public dataset or a local table in ")}<a href="/import">{t("Import")}</a>.</p></>}</div>
  </section>;
}
