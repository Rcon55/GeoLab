import {LanguageProvider,useTranslation} from "./i18n";
import {useEffect,useMemo,useRef,useState} from 'react';
import type {MouseEvent} from 'react';
import {createRoot} from 'react-dom/client';
import {Callout} from '@blueprintjs/core';
import '@blueprintjs/core/lib/css/blueprint.css';
import '@blueprintjs/icons/lib/css/blueprint-icons.css';
import './style.css';
import './studio.css';
import {StudioShell} from './StudioShell';
import {isRemoved,pageAt,pages,redirect,redirectedUrl} from './routes';
import type {Page} from './routes';
import ObjectTree from './objects/ObjectTree';
import {datasetNode,pageNode,projectNode,recordsNode} from './objects/nodes';
import type {ObjectAction,RecordSection} from './objects/nodes';
import LocalImport from './LocalImport';
import type {TableSource} from './explorerData';
import PublishedCatalog from './PublishedCatalogPanel';
import SourceCatalog from './SourceCatalog';
import RecordBrowser from './RecordBrowser';
import type {PublicSource} from './publicData';
import type {Subset} from './subsets';
import {uniqueName} from './logs/logSource';
import type {LogSource} from './logs/logSource';
import {useProject} from './project/useProject';
import ProjectCommands from './project/ProjectCommands';
import ProjectWorkspace from './project/ProjectWorkspace';
import WorkspacePage from './workspace/WorkspacePage';
import CapillaryLab from './CapillaryLab';
import HydrostaticCalculator from './HydrostaticCalculator';

function App() {
  const t=useTranslation();
  const [page,setPage]=useState<Page|null>(()=>pageAt(location));
  const [fromRemoved,setFromRemoved]=useState(()=>isRemoved(location));
  const [records,setRecords]=useState<{id:string;section:RecordSection}|null>(null);
  const [datasets,setDatasets]=useState<TableSource[]>([]);
  const [publicDatasets,setPublicDatasets]=useState<PublicSource[]>([]);
  const [logs,setLogs]=useState<LogSource[]>([]);
  const [subsets,setSubsets]=useState<Subset[]>([]);
  const [chosenId,setChosenId]=useState('');
  const [sessionView,setSessionView]=useState(false);
  const [correctedSources,setCorrectedSources]=useState<string[]>([]);
  const [relatedSource,setRelatedSource]=useState('');
  const [samples,setSamples]=useState(0);
  const fileInput=useRef<HTMLInputElement>(null);
  const content=useRef<HTMLDivElement>(null);
  const project=useProject(active=>{
    setSessionView(false);
    if(active)navigate('/workspace');
  });
  const projectShown=!!project.active&&!sessionView;
  const datasetId=chosenId||datasets[0]?.id||publicDatasets[0]?.id||logs[0]?.id||'';

  useEffect(()=>{
    const update=()=>{
      const target=redirect(location);
      if(target){
        if(isRemoved(location))setFromRemoved(true);
        history.replaceState(null,'',redirectedUrl(target,location.search));
      }
      setPage(pageAt(location));
      setRecords(null);
    };
    update();
    window.addEventListener('popstate',update);
    window.addEventListener('hashchange',update);
    return ()=>{window.removeEventListener('popstate',update);window.removeEventListener('hashchange',update);};
  },[]);
  useEffect(()=>{document.title=t(page?pages[page]:'Page not found')+' · GeoLab';},[page,t]);
  useEffect(()=>{content.current?.parentElement?.scrollTo(0,0);},[page,records,chosenId,projectShown]);

  function navigate(path:Page){
    if(pageAt(location)!==path)history.pushState(null,'',path);
    setPage(path);setRecords(null);setFromRemoved(false);
  }
  function followImport(event:MouseEvent<HTMLAnchorElement>){
    if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    navigate('/import');
  }
  /** An open project stays available and is left only with consent. */
  const confirmLeaveProject=()=>!projectShown||window.confirm(t('Open the session workspace? You can return to the current project.'));
  function showDataset(id:string){
    setChosenId(id);setSessionView(true);navigate('/workspace');
  }
  function open(action:ObjectAction){
    if(action.type==='dataset'){if(confirmLeaveProject())showDataset(action.id);}
    else if(action.type==='records'){navigate('/workspace');setRecords(action);}
    else if(action.type==='project'){setSessionView(false);navigate('/workspace');}
    else navigate(action.page);
  }
  function removeDataset(id:string){
    if((correctedSources.includes(id)||subsets.some(subset=>subset.sourceId===id))&&
      !window.confirm(t('Removing this source discards its corrections and subsets. Continue?')))return false;
    setDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    setPublicDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    setLogs(previous=>previous.filter(source=>source.id!==id));
    setSubsets(previous=>previous.filter(subset=>subset.sourceId!==id));
    setRecords(previous=>previous?.id===id?null:previous);
    return true;
  }
  function confirmImport(dataset:TableSource,destination:'registry'|'workspace'){
    if(destination==='workspace'&&!confirmLeaveProject())return false;
    setDatasets(previous=>previous.some(existing=>existing.id===dataset.id)?previous.map(existing=>existing.id===dataset.id&&!correctedSources.includes(dataset.id)?{...existing,units:dataset.units}:existing):[...previous,dataset]);
    if(destination==='workspace')showDataset(dataset.id);
    return true;
  }

  function addLogs(source:Omit<LogSource,'id'|'name'>){
    if(!confirmLeaveProject())return;
    const id='log:'+crypto.randomUUID();
    setLogs(previous=>[...previous,{...source,id,name:uniqueName(source.logs.well||source.fileName,previous.map(item=>item.name))}]);
    showDataset(id);
  }

  const table=datasets.find(dataset=>dataset.id===datasetId),release=publicDatasets.find(dataset=>dataset.id===datasetId);
  const others=datasets.length+publicDatasets.length-1;
  const omitted=project.active?[
    project.omitted.crossplot&&t('Crossplot scales, selection controls and distributions'),
    project.omitted.table&&t('Additional table settings'),
    !!logs.length&&t('Well logs and their tracks'),
  ]:[
    t('Charts, tables and selection categories of this session. The project starts with a new crossplot.'),
    !!subsets.length&&t('Subsets'),
    correctedSources.includes(datasetId)&&t('Corrections. The project contains original values.'),
    relatedSource===datasetId&&!!datasetId&&t('Relationships between tables'),
    others>0&&t('Other datasets of this session'),
    !!logs.length&&t('Well logs and their tracks'),
  ];
  const opened=page==='/workspace'?records?recordsNode(records.id,records.section):projectShown?projectNode:datasetNode(datasetId)
    :page&&page!=='/import'?pageNode(page):null;
  const source=project.active?.source,unsaved=project.unsaved;
  const objects=useMemo(()=>({datasets,publicDatasets,logs,project:source&&{source,unsaved}}),[datasets,publicDatasets,logs,source,unsaved]);
  const recordSource=records&&publicDatasets.find(dataset=>dataset.id===records.id);
  const workspace=page==='/workspace'&&!recordSource;

  return <StudioShell place={page+' '+opened} attention={project.error||project.pending}
    commands={<ProjectCommands project={project} save={()=>project.save({table,release})} savable={!!project.active||!!table||!!release}
      unsavable={logs.some(item=>item.id===datasetId)?'A project file cannot hold well logs yet. Open a table to save it.':undefined}
      omitted={omitted.filter(item=>typeof item==='string')} importing={page==='/import'} openImport={followImport} fileInput={fileInput}/>}
    tree={<ObjectTree state={objects} current={opened} open={open} remove={removeDataset} closeProject={project.close} busy={!!project.busy}/>}>
    <div ref={content} className="work-area">
    {page===null&&<Callout intent="warning" title={t("Page not found")}>{t("Choose an object in the panel.")}</Callout>}
    {recordSource&&records&&<RecordBrowser key={opened} source={recordSource} section={records.section}/>}
    <div className="module-page workspace-page" hidden={!workspace||!projectShown}><ProjectWorkspace project={project}/></div>
    <div className="module-page workspace-page" hidden={!workspace||projectShown}>
      <WorkspacePage logs={logs} subsets={subsets} setSubsets={setSubsets} datasets={datasets} publicDatasets={publicDatasets}
        visible={workspace&&!projectShown} id={datasetId} onCorrectedSources={setCorrectedSources} onRelatedSource={setRelatedSource}
        openImport={()=>navigate('/import')} openProject={project.ready?()=>fileInput.current?.click():undefined}
        openSample={()=>{setSamples(count=>count+1);navigate('/import');}}/>
    </div>
    <div className="module-page" hidden={page!=='/capillary'}><CapillaryLab datasets={publicDatasets} openImport={followImport}/></div>
    <div className="module-page" hidden={page!=='/hydrostatic'}><HydrostaticCalculator/></div>
    <div className="module-page" hidden={page!=='/import'}>
      {fromRemoved&&<Callout intent="primary" title={t('This page was removed')}>{t('Studio no longer has a database browser or data management. Load published datasets below.')}</Callout>}
      <LocalImport logs={logs} addLogs={addLogs} datasets={datasets} publicDatasets={publicDatasets} samples={samples}
        confirmImport={confirmImport}
        lockedIds={correctedSources} updateUnits={(id,units)=>setDatasets(previous=>previous.map(dataset=>dataset.id===id?{...dataset,units}:dataset))}
        remove={removeDataset} openAnalysis={id=>open({type:'dataset',id})}/>
      <section className="panel"><h2>{t("Import public data")}</h2>
        <PublishedCatalog datasets={publicDatasets} add={dataset=>setPublicDatasets(previous=>
          previous.some(existing=>existing.id===dataset.id)?previous:[...previous,dataset])}/>
      </section>
      <SourceCatalog visible={page==='/import'}/>
    </div>
    </div>
  </StudioShell>;
}
createRoot(document.getElementById('root')!).render(<LanguageProvider><App/></LanguageProvider>);
