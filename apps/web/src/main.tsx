import {LanguageProvider,fillMessage,useTranslation} from "./i18n";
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
import {chartNode,datasetNode,pageNode,projectNode,recordsNode} from './objects/nodes';
import type {ObjectAction,RecordSection} from './objects/nodes';
import type {Checkboxes,ObjectCommand} from './objects/ObjectTree';
import LocalImport from './LocalImport';
import type {TableSource} from './explorerData';
import PublishedCatalog from './PublishedCatalogPanel';
import SourceCatalog from './SourceCatalog';
import RecordBrowser from './RecordBrowser';
import type {PublicSource} from './publicData';
import {sourceIdentity} from './explorerData';
import {sampleIdentity} from './scientificIdentity';
import type {CoreLink} from './logs/coreOverlay';
import {imageWell,uniqueName} from './logs/logSource';
import type {ImageSource,LogSource} from './logs/logSource';
import SpectrumDialog from './logs/SpectrumDialog';
import {DataSessionContext,useDataSession} from './workspace/dataSession';
import {chartName,findChart} from './workspace/screens';
import {MAX_SERIES,isDetached,toggleCategory,toggleSubset,viewOf,panelSeries} from './workspace/viewSets';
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
  const session=useDataSession();
  const {subsets,categories,assigned,views,charts}=session;
  const [logs,setLogs]=useState<LogSource[]>([]);
  const [spectrumFor,setSpectrumFor]=useState('');
  const [chosenId,setChosenId]=useState('');
  const [sessionView,setSessionView]=useState(false);
  const [correctedSources,setCorrectedSources]=useState<string[]>([]);
  const [relatedSources,setRelatedSources]=useState<{left:string;right:string}|null>(null);
  const relatedSource=relatedSources?.left??'';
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
    if(action.type==='dataset'||action.type==='spectrum'||action.type==='image'){
      const id=action.type==='dataset'?action.id:action.logId;
      if(openScreen(id))session.command(id,'openData');
    }
    else if(action.type==='chart')openChart(action.id);
    else if(action.type==='records'){navigate('/workspace');setRecords(action);}
    else if(action.type==='subset'){
      const subset=subsets.find(item=>item.id===action.id);
      // A related table is a part of the open screen.
      if(subset&&(choosing&&sources.includes(action.sourceId)||openScreen(action.sourceId)))
        session.command(choosing&&sources.includes(action.sourceId)?datasetId:action.sourceId,'openSubset',subset,action.sourceId);
    }else if(action.type==='category'){if(choosing)session.command(datasetId,'select',[...assigned].flatMap(([row,id])=>id===action.id?[row]:[]));}
    else if(action.type==='project'){setSessionView(false);navigate('/workspace');}
    else navigate(action.page);
  }
  /** False when the user prefers to stay in the project. */
  function openScreen(id:string){
    if(!confirmLeaveProject())return false;
    showDataset(id);
    return true;
  }
  function openChart(id:string){
    const chart=findChart(charts,id);
    if(!chart)return;
    // A chart of a related table stands on the screen of the other table while the relationship lasts.
    const {kind,sourceId,screen}=chart,away=kind!=='tracks'&&sourceId!==screen&&!(relatedSources?.left===screen&&relatedSources.right===sourceId);
    if(!openScreen(away?sourceId:screen))return;
    if(away)session.moveChart(id,sourceId);
    session.command(away?sourceId:screen,'openChart',chart);
  }
  function removeSubset(id:string){
    const used=charts.items.filter(({id:panel,screen,sourceId,settings})=>
      panelSeries(views,{screen,panel},(settings.get('link') as CoreLink|undefined)?.sourceId??sourceId,subsets).some(item=>item.subsetId===id)).length;
    const name=subsets.find(item=>item.id===id)?.name??'';
    if(used&&!window.confirm(fillMessage(t('Charts and tables that use “{name}”: {count}. Delete the subset? Its series will be removed.'),{name,count:used})))return false;
    session.removeSubset(id);
    return true;
  }
  function removeCategory(id:string){
    const name=categories.find(item=>item.id===id)?.name??'',count=[...assigned.values()].filter(category=>category===id).length;
    if(count&&!window.confirm(fillMessage(t('Rows in the category “{name}”: {count}. Delete the category? The rows stay without it.'),{name,count})))return false;
    session.removeCategory(id);
    return true;
  }
  function command(action:ObjectCommand):boolean{
    if(action.type==='remove-dataset')return removeDataset(action.id);
    if(action.type==='remove-subset')return removeSubset(action.id);
    if(action.type==='remove-category')return removeCategory(action.id);
    if(action.type==='remove-spectrum'){setLogs(previous=>previous.map(source=>({...source,spectra:source.spectra.filter(({id})=>id!==action.id)})));return true;}
    if(action.type==='remove-image'){setLogs(previous=>previous.map(source=>({...source,images:source.images.filter(({id})=>id!==action.id)})));return true;}
    if(action.type==='new-spectrum'){if(openScreen(action.id))setSpectrumFor(action.id);}
    else if(action.type==='remove-chart')session.deleteChart(action.id);
    else if(action.type==='undo-chart')session.undoDelete();
    else if(action.type==='forget-chart')session.forgetRemoved();
    else if(action.type==='rename-chart')session.updateChart(action.id,{name:action.name});
    else if(action.type==='copy-chart'){
      const name=findChart(charts,action.id)?.name;
      const copy=confirmLeaveProject()&&session.duplicateChart(action.id,name?fillMessage(t('{name} (copy)'),{name}):'');
      if(copy){showDataset(copy.screen);session.command(copy.screen,'openChart',copy);}
    }else if(action.type==='new-subset'){if(openScreen(action.sourceId))session.command(action.sourceId,'openSubset',null,action.sourceId);}
    else if(action.type==='relation'){if(openScreen(action.id))session.command(action.id,'relation',action.command);}
    else if(action.type==='rename-subset'||action.type==='copy-subset'){
      const subset=subsets.find(item=>item.id===action.id);
      if(!subset)return false;
      session.saveSubset(action.type==='rename-subset'?{...subset,name:action.name}:{...subset,id:crypto.randomUUID(),name:fillMessage(t('{name} (copy)'),{name:subset.name}),
        filters:subset.filters.map(filter=>({...filter,id:crypto.randomUUID()}))});
    }else if(action.type==='rename-category'||action.type==='color-category'){
      const category=categories.find(item=>item.id===action.id);
      if(!category||action.type==='rename-category'&&categories.some(item=>item.id!==action.id&&item.name===action.name))return false;
      session.saveCategory(action.type==='color-category'?{...category,color:action.color}:{...category,name:action.name});
    }
    return true;
  }
  function removeDataset(id:string){
    const built=charts.items.filter(chart=>chart.sourceId===id).length,limited=subsets.filter(subset=>subset.sourceId===id).length;
    const lost=[built&&t('charts and tables')+': '+built,limited&&t('subsets')+': '+limited,correctedSources.includes(id)&&t('corrections')].filter(Boolean);
    const name=[...datasets,...publicDatasets,...logs].find(source=>source.id===id)?.name??'';
    if(lost.length&&!window.confirm(fillMessage(t('Remove “{name}”? It takes with it {lost}.'),{name,lost:lost.join(', ')})))return false;
    const local=datasets.find(dataset=>dataset.id===id),published=publicDatasets.find(dataset=>dataset.id===id);
    session.removeSource(id,new Set(local?(local.identity??sourceIdentity(id,local.table)).rows:published?.data.samples.map(sampleIdentity)),
      subsets.filter(subset=>subset.sourceId===id).map(subset=>subset.id));
    setDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    setPublicDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    setLogs(previous=>previous.filter(source=>source.id!==id));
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

  /** An image joins the chosen well or opens as a well of its own. */
  function addImage(image:Omit<ImageSource,'id'>,logId:string){
    const own={...image,id:'image:'+crypto.randomUUID()};
    if(!logs.some(source=>source.id===logId)){addLogs(imageWell(own));return;}
    if(!confirmLeaveProject())return;
    setLogs(previous=>previous.map(source=>source.id===logId?{...source,images:[...source.images,own]}:source));
    showDataset(logId);
    session.command(logId,'openData');
  }

  const table=datasets.find(dataset=>dataset.id===datasetId),release=publicDatasets.find(dataset=>dataset.id===datasetId);
  const spectrumLogs=logs.find(source=>source.id===spectrumFor);
  const others=datasets.length+publicDatasets.length-1;
  const omitted=project.active?[
    project.omitted.crossplot&&t('Crossplot scales, selection controls and distributions'),
    project.omitted.table&&t('Additional table settings'),
    !!logs.length&&t('Well logs and their tracks'),
    logs.some(source=>source.spectra.length)&&t('NMR spectra'),
    logs.some(source=>source.images.length)&&t('Borehole images'),
  ]:[
    t('Charts and tables of this session. The project starts with a new crossplot.'),
    !!subsets.length&&t('Subsets'),
    !!categories.length&&t('Categories'),
    Object.values(views.own).some(own=>own.detached)&&t('Own sets of charts'),
    correctedSources.includes(datasetId)&&t('Corrections. The project contains original values.'),
    relatedSource===datasetId&&!!datasetId&&t('Relationships between tables'),
    others>0&&t('Other datasets of this session'),
    !!logs.length&&t('Well logs and their tracks'),
    logs.some(source=>source.spectra.length)&&t('NMR spectra'),
    logs.some(source=>source.images.length)&&t('Borehole images'),
  ];
  // `place` is the page. The tree marks the active chart in it.
  const place=page==='/workspace'?records?recordsNode(records.id,records.section):projectShown?projectNode:datasetNode(datasetId)
    :page&&page!=='/import'?pageNode(page):null;
  const front=page==='/workspace'&&!records&&!projectShown?session.active[datasetId]?.panel:undefined;
  const opened=front&&findChart(charts,front)?chartNode(front):place;
  const source=project.active?.source,unsaved=project.unsaved;
  const objects=useMemo(()=>({datasets,publicDatasets,logs,project:source&&{source,unsaved},subsets,categories,assigned,charts:charts.items}),
    [datasets,publicDatasets,logs,source,unsaved,subsets,categories,assigned,charts]);
  const recordSource=records&&publicDatasets.find(dataset=>dataset.id===records.id);
  const workspace=page==='/workspace'&&!recordSource;
  // Checkboxes belong to the active tab of the open screen.
  const choosing=workspace&&!projectShown&&(!!table||!!release||logs.some(item=>item.id===datasetId));
  const nameOf=(id:string|undefined)=>{const chart=findChart(charts,id);return chart&&chartName(chart,t);};
  const tab=session.active[datasetId],target={screen:datasetId,panel:tab?.panel};
  const detached=isDetached(views,target),view=viewOf(views,target);
  const sources=detached&&tab?[tab.sourceId]:tab?.sources??[datasetId];
  const checkboxes:Checkboxes={
    owner:!choosing?undefined:detached&&tab?{title:nameOf(tab.panel)}:{},
    reason:choosing?undefined:projectShown&&page==='/workspace'?'Checkboxes do not work for a project file yet.':'Open a dataset to use the checkboxes.',
    subset:(id,sourceId)=>{
      const checked=choosing&&view.subsets.includes(id);
      const reason=!sources.includes(sourceId)?'The subset belongs to another dataset.':
        !checked&&panelSeries(views,target,sourceId,subsets).filter(item=>item.id!=='all').length>=MAX_SERIES?'Series limit reached':undefined;
      return {checked,reason};
    },
    category:id=>({checked:choosing&&!view.off.includes(id)}),
    toggle:action=>session.setViews(previous=>(action.type==='subset'?toggleSubset:toggleCategory)(previous,target,action.id)),
  };

  return <DataSessionContext.Provider value={session}><StudioShell place={page+' '+place} attention={project.error||project.pending}
    commands={<ProjectCommands project={project} save={()=>project.save({table,release})} savable={!!project.active||!!table||!!release}
      unsavable={logs.some(item=>item.id===datasetId)?'A project file cannot hold well logs yet. Open a table to save it.':undefined}
      omitted={omitted.filter(item=>typeof item==='string')} importing={page==='/import'} openImport={followImport} fileInput={fileInput}/>}
    tree={<ObjectTree state={objects} current={opened} open={open} command={command} checkboxes={checkboxes}
      linkable={datasets.length>1} linked={relatedSource} removed={session.removed&&chartName(session.removed.chart,t)} closeProject={project.close} busy={!!project.busy}/>}>
    {spectrumLogs&&<SpectrumDialog source={spectrumLogs} close={()=>setSpectrumFor('')}
      add={spectrum=>{setLogs(previous=>previous.map(source=>source.id===spectrumLogs.id?{...source,spectra:[...source.spectra,spectrum]}:source));session.command(spectrumLogs.id,'openData');setSpectrumFor('');}}/>}
    <div ref={content} className="work-area">
    {page===null&&<Callout intent="warning" title={t("Page not found")}>{t("Choose an object in the panel.")}</Callout>}
    {recordSource&&records&&<RecordBrowser key={place} source={recordSource} section={records.section}/>}
    <div className="module-page workspace-page" hidden={!workspace||!projectShown}><ProjectWorkspace project={project}/></div>
    <div className="module-page workspace-page" hidden={!workspace||projectShown}>
      <WorkspacePage logs={logs} datasets={datasets} publicDatasets={publicDatasets}
        visible={workspace&&!projectShown} id={datasetId} onCorrectedSources={setCorrectedSources} onRelatedSources={setRelatedSources}
        openImport={()=>navigate('/import')} openProject={project.ready?()=>fileInput.current?.click():undefined}
        openSample={()=>{setSamples(count=>count+1);navigate('/import');}}/>
    </div>
    <div className="module-page" hidden={page!=='/capillary'}><CapillaryLab datasets={publicDatasets} openImport={followImport}/></div>
    <div className="module-page" hidden={page!=='/hydrostatic'}><HydrostaticCalculator/></div>
    <div className="module-page" hidden={page!=='/import'}>
      {fromRemoved&&<Callout intent="primary" title={t('This page was removed')}>{t('Studio no longer has a database browser or data management. Load published datasets below.')}</Callout>}
      <LocalImport logs={logs} addLogs={addLogs} addImage={addImage} datasets={datasets} publicDatasets={publicDatasets} samples={samples}
        confirmImport={confirmImport}
        lockedIds={correctedSources} updateUnits={(id,units)=>setDatasets(previous=>previous.map(dataset=>dataset.id===id?{...dataset,units}:dataset))}
        remove={removeDataset} openAnalysis={openScreen}/>
      <section className="panel"><h2>{t("Import public data")}</h2>
        <PublishedCatalog datasets={publicDatasets} add={dataset=>setPublicDatasets(previous=>
          previous.some(existing=>existing.id===dataset.id)?previous:[...previous,dataset])}/>
      </section>
      <SourceCatalog visible={page==='/import'}/>
    </div>
    </div>
  </StudioShell></DataSessionContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<LanguageProvider><App/></LanguageProvider>);
