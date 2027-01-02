import {LanguageProvider,fillMessage,useTranslation} from "./i18n";
import {useEffect,useMemo,useRef,useState} from 'react';
import type {MouseEvent,RefObject} from 'react';
import {createRoot} from 'react-dom/client';
import {Button,Callout} from '@blueprintjs/core';
import '@blueprintjs/core/lib/css/blueprint.css';
import '@blueprintjs/icons/lib/css/blueprint-icons.css';
import './style.css';
import './studio.css';
import {StudioShell} from './StudioShell';
import {isRemoved,pageAt,pages,redirect,redirectedUrl} from './routes';
import type {Page} from './routes';
import ObjectTree from './objects/ObjectTree';
import {chartNode,pageNode,projectNode,recordsNode,screenNode} from './objects/nodes';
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
import LogExportDialog from './logs/LogExportDialog';
import TableExportDialog from './workspace/TableExportDialog';
import {DataSessionContext,useDataSession} from './workspace/dataSession';
import {baseSource,chartName,chartsOf,chartsOfLayering,chartsOn,dependentModels,findChart,findScreen,isModel,modelsOfLayering,pickingSourceId,screenName,screensWith,setOwner} from './workspace/screens';
import type {CreateModel} from './models/catalog';
import {chainLacks,chainMembers} from './models/chainModel';
import {ModelsContext,useModels} from './models/useModels';
import {LogModelFollowers} from './models/useLogCalculation';
import {methodCurves,porosityCurves,suggestPorosity} from './models/porosityModel';
import {hasNmr,suggestNmr} from './models/nmrModel';
import {jointLacks,suggestJoint} from './models/jointModel';
import type {ChartObject} from './workspace/screens';
import {emptyCalculator} from './calculator/calculatorModel';
import {suggestPermeabilityLog} from './models/permeabilityLogModel';
import {readyPorosity,resistivityCurves,suggestSaturation} from './models/saturationModel';
import {suggestRelative} from './models/relativeModel';
import {suggestPermeability} from './models/permeabilityModel';
import {gammaRayCurves,suggestShale} from './models/shaleModel';
import {defaultSettings,suggestRoles} from './models/leverettModel';
import {emptyLayout,tabsOf} from './workspace/layout';
import {MAX_SERIES,detach,isDetached,toggleCategory,toggleSubset,viewOf,panelSeries} from './workspace/viewSets';
import {useProject} from './project/useProject';
import type {ProjectState,SessionHost} from './project/useProject';
import ProjectCommands from './project/ProjectCommands';
import ProjectWorkspace from './project/ProjectWorkspace';
import WorkspacePage from './workspace/WorkspacePage';
import {scalarPair,useSessionTables} from './workspace/sessionTables';
import {onSettingsChange} from './workspace/chartSettings';
import {describeChanges,emptySession,usedQuantities,usedUnits} from './project/snapshot';
import type {SessionSnapshot} from './project/snapshot';
import {canShow} from './workspace/DockWorkspace';
import {initialRocks,layeringName} from './picking/layering';
import {listOf} from './dictionary/set';
import {keepsMatch} from './picking/matching';
import {initialUnits,keepsStrata} from './picking/stratigraphy';
import {usePickedSources} from './picking/usePickedSources';
import CapillaryLab from './CapillaryLab';
import HydrostaticCalculator from './HydrostaticCalculator';
import ModelCatalog from './models/ModelCatalog';
import DictionaryPage from './dictionary/DictionaryPage';
import {SessionQuantities,useActiveSet,useDictionary} from './dictionary/quantities';
import {dictionaryStore} from './dictionary/store';

/** Opening a project replaces the whole session at once, so the session never holds a half of it. */
function App(){
  const [opened,setOpened]=useState({key:0,session:emptySession,unsaved:false});
  const host=useRef<SessionHost>(null);
  const project=useProject(host,(session,unsaved=false)=>{
    if(pageAt(location)!=='/workspace')history.pushState(null,'','/workspace');
    setOpened(({key})=>({key:key+1,session,unsaved}));
  });
  return <Session key={opened.key} initial={opened.session} restored={opened.unsaved} project={project} host={host}/>;
}

function Session({initial,restored,project,host}:{initial:SessionSnapshot;/** The work was never saved to a file. */restored:boolean;project:ProjectState;host:RefObject<SessionHost|null>}) {
  const t=useTranslation();
  const [page,setPage]=useState<Page|null>(()=>pageAt(location));
  /** A model was asked for before there were data for it. */
  const [modelWaits,setModelWaits]=useState<CreateModel>();
  const [fromRemoved,setFromRemoved]=useState(()=>isRemoved(location));
  const [records,setRecords]=useState<{id:string;section:RecordSection}|null>(null);
  const [datasets,setDatasets]=useState(initial.datasets);
  const [publicDatasets,setPublicDatasets]=useState(initial.publicDatasets);
  const session=useDataSession(initial);
  const {subsets,categories,assigned,views,charts,missing}=session;
  const [logs,setLogs]=useState(initial.logs);
  const [quantities,setQuantities]=useState(initial.quantities),activeSet=useActiveSet()?.set;
  useEffect(()=>{void dictionaryStore.load();},[]);
  // Only what calculations declare matters here, not every change of a chart.
  const declared=JSON.stringify(charts.items.flatMap(({calculator})=>calculator?[calculator.results.map(({quantity,unit})=>[quantity,unit]),calculator.inputs.map(({unit})=>unit)]:[]));
  const usedIds=useMemo(()=>usedQuantities({datasets,logs,charts}),[datasets,logs,declared]),ownUnits=useMemo(()=>usedUnits({datasets,logs,charts}),[datasets,logs,declared]);
  // The session takes its own copy of what it uses, so another set does not rename open data.
  const lacking=activeSet?.quantities.filter(({id})=>usedIds.has(id)&&!quantities.some(item=>item.id===id))??[];
  if(lacking.length)setQuantities(previous=>[...previous,...lacking]);
  const ownQuantities=useMemo(()=>quantities.filter(({id})=>usedIds.has(id)),[quantities,usedIds]);
  // A new project takes the lists of the active set until it has data. Later changes of the set stay in the set.
  const startLists=useRef({rocks:initialRocks,units:initialUnits}),listsTaken=useRef(initial!==emptySession),dictionaryReady=useDictionary().ready;
  const {interpretation,startLists:putLists}=session,empty=!datasets.length&&!publicDatasets.length&&!logs.length&&!missing.length;
  const setRocks=listOf(activeSet,'rocks'),setUnits=listOf(activeSet,'horizons');
  useEffect(()=>{
    const {rocks,units}=startLists.current;
    if(!dictionaryReady||initial!==emptySession||!empty&&listsTaken.current)return;
    listsTaken.current=true;
    if(interpretation.rocks!==rocks||interpretation.units!==units||interpretation.layerings.length||interpretation.strata.length||setRocks===rocks&&setUnits===units)return;
    startLists.current={rocks:setRocks,units:setUnits};
    putLists(startLists.current);
  },[dictionaryReady,empty,initial,interpretation,putLists,setRocks,setUnits]);
  const [spectrumFor,setSpectrumFor]=useState('');
  const [exportFor,setExportFor]=useState('');
  const [chosenId,setChosenId]=useState(initial.active??'');
  const [sessionView,setSessionView]=useState(false);
  const tables=useSessionTables(datasets,publicDatasets,initial);
  const models=usePickedSources(session,useModels(session,tables,logs));
  const {corrected:correctedSources,relation,histories,mapped,units}=tables;
  const [samples,setSamples]=useState(0);
  const fileInput=useRef<HTMLInputElement>(null);
  const content=useRef<HTMLDivElement>(null);
  const projectShown=!!project.active&&!sessionView;
  const sourceName=(id:string)=>[...datasets,...publicDatasets,...logs,...missing].find(source=>source.id===id)?.name;
  const screen=findScreen(session.screens,chosenId)??(chosenId?undefined:session.screens.items[0]);
  const front=findChart(charts,screen?.layout?.active);
  /** Datasets of the charts on the screen, with the core that tracks show. */
  const present=[...new Set(chartsOn(screen).flatMap(id=>[baseSource(charts,findChart(charts,id)?.sourceId),session.cores[id]]).filter(id=>id!==undefined))];
  const current:SessionSnapshot={datasets,publicDatasets,logs,missing,histories,relation,mapped,units,subsets,categories,assigned,charts,screens:session.screens,views,cores:session.cores,memory:session.memory,results:session.results,quantities:ownQuantities,interpretation:session.interpretation,active:screen?.id};
  // Rows are compared by the table that holds them, and settings of charts report their own changes.
  const text=useMemo(()=>describeChanges(current,startLists.current),[datasets,publicDatasets,logs,missing,histories,relation,mapped,units,subsets,categories,charts,session.screens,views,session.cores,session.interpretation,ownQuantities]);
  /** Objects of the opened file that saving would lose. */
  const [unread,setUnread]=useState(initial.unread??0);
  const [saved,setSaved]=useState({text,assigned}),[adjusted,setAdjusted]=useState(restored),adjustments=useRef(0);
  const {keepCopy,dropCopy}=project,copying=useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The copy follows a change by two seconds and takes everything that changed meanwhile. */
  const copyLater=()=>{copying.current??=setTimeout(()=>{copying.current=undefined;keepCopy();},2000);};
  useEffect(()=>()=>clearTimeout(copying.current),[]);
  useEffect(()=>onSettingsChange(()=>{adjustments.current++;setAdjusted(true);copyLater();}),[]);
  const unsavedSession=adjusted||text!==saved.text||assigned!==saved.assigned;
  host.current={unsaved:unsavedSession,
    capture(){
      const count=adjustments.current;
      return {session:current,saved(){setUnread(0);setSaved({text,assigned});if(count===adjustments.current)setAdjusted(false);}};
    },
    activate(active){setSessionView(false);if(active)navigate('/workspace');}};
  // Another screen is not a change, but restored work opens where the person was.
  useEffect(()=>{if(unsavedSession)copyLater();else dropCopy();},[unsavedSession,text,assigned,screen?.id]);
  useEffect(()=>{
    if(!unsavedSession)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[unsavedSession]);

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
  function showScreen(id:string){
    setChosenId(id);setSessionView(true);navigate('/workspace');
  }
  const showDataset=(id:string)=>showScreen(session.datasetScreen(id));
  function open(action:ObjectAction){
    if(action.type==='records'){navigate('/workspace');setRecords(action);}
    else if(action.type==='project'){setSessionView(false);navigate('/workspace');}
    else if(action.type==='page')navigate(action.page);
    else if(action.type==='category'){if(choosing)session.command(screen!.id,'select',[...assigned].flatMap(([row,id])=>id===action.id?[row]:[]));}
    // An open project stays available and is left only with consent.
    else if(!confirmLeaveProject())return;
    else if(action.type==='dataset')openData(action.id);
    else if(action.type==='spectrum'||action.type==='image')openData(action.logId);
    else if(action.type==='screen')showScreen(action.id);
    else if(action.type==='placed'){showScreen(action.screen);session.openTab(action.screen,action.id);}
    else if(action.type==='chart')openChart(action.id);
    else if(action.type==='layering'){const chart=openData(action.logId);if(chart)session.updateChart(chart,{layering:action.id});}
    else if(action.type==='match'||action.type==='strata')openData(action.id);
    else openSubset(action.id,action.sourceId);
  }
  /** Opens the charts of a dataset. False when the user prefers to stay in the project. */
  function openScreen(id:string){
    if(!confirmLeaveProject())return false;
    showDataset(id);
    return true;
  }
  /** Conditions open where the data of the subset is on the screen. */
  function openSubset(id:string|null,sourceId:string){
    const subset=subsets.find(item=>item.id===id)??null,target=choosing&&present.includes(sourceId)?screen!.id:session.datasetScreen(sourceId);
    showScreen(target);
    session.command(target,'openSubset',subset,sourceId);
  }
  /** The screen in front comes first, then the one where the chart was seen last. */
  function openChart(id:string){
    const places=screensWith(session.screens,id).map(item=>item.id),last=findChart(charts,id)?.screen;
    const target=screen&&places.includes(screen.id)?screen.id:last!==undefined&&places.includes(last)?last:places[0]??(findScreen(session.screens,last)?last:undefined);
    // A chart without a screen takes the whole work area.
    const shown=target??session.addScreen({alone:true});
    showScreen(shown);session.openTab(shown,id);
  }
  /** Shows the table of a dataset, or the depth tracks of a log. Returns the chart. */
  function openData(id:string){
    const log=logs.some(source=>source.id===id),kind=log?'tracks':'table';
    const own=charts.items.filter(chart=>chart.kind===kind&&chart.sourceId===id),here=own.filter(chart=>chartsOn(screen).includes(chart.id));
    const home=session.screens.items.find(item=>item.dataset===id)?.id;
    const shown=here.find(chart=>chart.id===screen?.layout?.active)??here.at(-1)??own.filter(chart=>chart.screen===home).at(-1)??own.at(-1);
    if(shown){openChart(shown.id);return shown.id;}
    const data=publicDatasets.find(source=>source.id===id)?.data;
    // Curves have no table of pairs, so such a dataset opens its screen.
    if(data&&!canShow('table',{table:scalarPair(data)?.table??null,scientific:data})){showDataset(id);return undefined;}
    const target=home??session.addScreen({alone:true});
    showScreen(target);
    if(!session.hasRoom(target))return undefined;
    const chart=session.addChart(kind,id);
    session.openTab(target,chart);
    return chart;
  }
  /** A table that exists comes forward. A new one stands beside the tracks of its well. */
  function openTable(sourceId:string,name:string,logId:string){
    if(!confirmLeaveProject())return;
    const shown=charts.items.filter(chart=>chart.kind==='table'&&chart.sourceId===sourceId).at(-1);
    if(shown){openChart(shown.id);return;}
    const tracks=openData(logId),target=tracks&&(screen&&chartsOn(screen).includes(tracks)?screen.id:screensWith(session.screens,tracks)[0]?.id);
    if(target&&session.hasRoom(target))session.openTab(target,session.addChart('table',sourceId,{name:t('Table')+' · '+name}),tracks,true);
  }
  function removeSubset(id:string){
    const used=charts.items.filter(({id:panel,screen,sourceId,settings})=>
      panelSeries(views,{screen:screen??'',panel},(settings.get('link') as CoreLink|undefined)?.sourceId??sourceId,subsets).some(item=>item.subsetId===id)).length;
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
    if(action.type==='export'){setExportFor(action.id);return true;}
    if(action.type==='table-of-log'){openTable(action.id,sourceName(action.id)??'',action.id);return true;}
    if(action.type==='table-of-layering'){const layering=session.interpretation.layerings.find(item=>item.id===action.id);if(layering)openTable(pickingSourceId(layering),layeringName(layering,t),layering.logId);return true;}
    if(action.type==='remove-screen')return removeScreen(action.id);
    if(action.type==='take-chart')session.closeTab(action.screen,action.id);
    else if(action.type==='new-spectrum'){if(openScreen(action.id))setSpectrumFor(action.id);}
    else if(action.type==='remove-chart'){
      const leaving=[action.id,...chainMembers(findChart(charts,action.id)??{})],built=leaving.reduce((sum,id)=>sum+chartsOf(charts,id).length,0);
      const dependent=[...new Set(leaving.flatMap(id=>dependentModels(charts,id)))].filter(chart=>!leaving.includes(chart.id));
      if(leaving.length>1){
        const warning=[fillMessage(t('The chain leaves with its models: {names}.'),{names:leaving.slice(1).map(id=>chartName(findChart(charts,id)!,t)).join(', ')}),built&&fillMessage(t('Charts and tables of these models leave too: {count}.'),{count:built}),
          dependent.length&&fillMessage(t('Models outside the chain that take their results become outdated: {names}.'),{names:dependent.map(chart=>chartName(chart,t)).join(', ')}),t('Delete?')].filter(Boolean).join('\n\n');
        if(!window.confirm(warning))return false;
        session.deleteChart(action.id);
        return true;
      }
      const formulas=dependent.filter(chart=>chart.kind==='calculator');
      if(formulas.length){
        const names=(items:readonly ChartObject[])=>items.map(chart=>chartName(chart,t)).join(', '),others=dependent.filter(chart=>!formulas.includes(chart));
        const warning=[fillMessage(t('These calculations take the result of this one: {names}. Their lines stay empty until another source is chosen.'),{names:names(formulas)}),
          others.length&&fillMessage(t('Models that take its result keep the last one and become outdated: {names}.'),{names:names(others)}),built&&fillMessage(t('Charts and tables of the model: {count}. They are deleted together with it.'),{count:built}),t('Delete?')].filter(Boolean).join('\n\n');
        if(!window.confirm(warning))return false;
        session.deleteChart(action.id);
        return true;
      }
      if(dependent.length&&!window.confirm(fillMessage(t('These models take the result of this one: {names}. They keep their last result, marked as outdated, and need another input. Delete?'),{names:dependent.map(chart=>chartName(chart,t)).join(', ')})
        +(built?'\n\n'+fillMessage(t('Charts and tables of the model: {count}. They are deleted together with it.'),{count:built}):'')))return false;
      if(!dependent.length&&built&&!window.confirm(fillMessage(t('Charts and tables of the model: {count}. Delete the model together with them?'),{count:built})))return false;
      session.deleteChart(action.id);
    }
    else if(action.type==='take-apart')session.takeApart(action.id);
    else if(action.type==='undo'){const back=session.undoDelete();if(back&&!projectShown)showScreen(back);}
    else if(action.type==='forget')session.forgetRemoved();
    else if(action.type==='rename-chart')session.updateChart(action.id,{name:action.name});
    else if(action.type==='remove-layering'){
      const built=chartsOfLayering(charts,action.id).length;
      const reading=modelsOfLayering(charts,action.id),names=(own:boolean)=>reading.filter(chart=>(chart.kind==='calculator')===own).map(chart=>chartName(chart,t)).join(', '),readers=names(false),formulas=names(true);
      const warning=[built&&fillMessage(t('Charts and tables of its readings: {count}. Delete the beds together with them?'),{count:built}),readers&&fillMessage(t('Models that read these beds keep their last result and become outdated: {names}.'),{names:readers}),formulas&&fillMessage(t('Calculations that read these beds stay without these values until another division is chosen: {names}.'),{names:formulas})].filter(Boolean).join('\n\n');
      if(warning&&!window.confirm(warning))return false;
      session.deleteLayering(action.id);
    }
    else if(action.type==='remove-match')session.deleteMatch(action.id);
    else if(action.type==='remove-strata')session.deleteStrata(action.id);
    else if(action.type==='rename-layering')session.renameLayering(action.id,action.name);
    else if(action.type==='copy-layering'){
      const name=session.interpretation.layerings.find(item=>item.id===action.id)?.name;
      session.copyLayering(action.id,name?fillMessage(t('{name} (copy)'),{name}):'');
    }
    else if(action.type==='rename-screen')session.renameScreen(action.id,action.name);
    else if(action.type==='copy-chart'){
      const copy=confirmLeaveProject()&&session.duplicateChart(action.id,name=>fillMessage(t('{name} (copy)'),{name}));
      if(copy){
        // The copy stands beside the original.
        const places=screensWith(session.screens,action.id).map(item=>item.id),last=findChart(charts,action.id)?.screen;
        const target=screen&&places.includes(screen.id)?screen.id:places[0]??(findScreen(session.screens,last)?last!:session.addScreen({alone:true}));
        showScreen(target);session.openTab(target,copy,action.id);
      }
    }else if(action.type==='new-screen'){if(confirmLeaveProject())showScreen(session.addScreen({layout:emptyLayout}));}
    else if(action.type==='copy-screen'){
      const original=findScreen(session.screens,action.id);
      const copy=original&&confirmLeaveProject()&&session.duplicateScreen(action.id,fillMessage(t('{name} (copy)'),{name:screenName(original,t,sourceName)}));
      if(copy)showScreen(copy);
    }else if(action.type==='place-chart'){
      if(!confirmLeaveProject())return false;
      const target=action.screen||session.addScreen({layout:emptyLayout});
      showScreen(target);session.openTab(target,action.id);
    }else if(action.type==='new-subset'){if(confirmLeaveProject())openSubset(null,action.sourceId);}
    else if(action.type==='relation'){if(openScreen(action.id))session.command('relations','relation',action.command,action.id);}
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
  /** A new model takes the data in front and keeps a set of its own. */
  function addModel(asked:CreateModel){
    const {kind}=asked,onLogs=kind!=='leverett'&&kind!=='permeability'&&kind!=='relativePermeability',lacking=(log:LogSource)=>kind==='calculator'?0:kind==='chain'?chainLacks(log):kind==='joint'?jointLacks(log):asked.kind==='porosity'?methodCurves[asked.method].filter(curve=>!porosityCurves(log,curve).length).length:kind==='permeabilityLog'?Number(!charts.items.some(chart=>chart.kind==='porosity'&&chart.sourceId===log.id)&&!readyPorosity(log).length):asked.kind==='nmrPermeability'?Number(!hasNmr(log,asked.equation)):Number(!(kind==='saturation'?resistivityCurves:gammaRayCurves)(log).length);
    const sources=(onLogs?[...logs].sort((a,b)=>lacking(a)-lacking(b)):[...datasets,...publicDatasets]).map(source=>source.id),base=[baseSource(charts,front?.sourceId),...present,...sources].find(id=>id!==undefined&&sources.includes(id));
    if(base===undefined&&kind!=='relativePermeability'){setModelWaits(asked);navigate('/import');return;}
    if(!confirmLeaveProject())return;
    setModelWaits(undefined);
    const data=base===undefined?undefined:models.dataOf(base),log=logs.find(item=>item.id===base);
    const made=(wanted:string)=>charts.items.filter(chart=>chart.kind===wanted&&chart.sourceId===base&&(chart.shale??chart.porosity)?.beds===undefined).map(chart=>chart.id),shales=made('shale');
    const target=session.addScreen({alone:true}),id=kind==='chain'?session.addChain(log!):session.addChart(kind,/* Typed parameters need no data. */base??'',asked.kind==='porosity'?{porosity:suggestPorosity(asked.method,log!,shales)}:kind==='saturation'?{saturation:suggestSaturation(log!,made('porosity'),shales)}:kind==='calculator'?{calculator:emptyCalculator}:kind==='joint'?{joint:suggestJoint(log!)}:kind==='shale'?{shale:log&&suggestShale(log)}:kind==='permeabilityLog'?{permeabilityLog:suggestPermeabilityLog(charts.items.filter(chart=>chart.kind==='permeability').map(chart=>chart.id),made('porosity'))}:asked.kind==='nmrPermeability'?{nmrPermeability:suggestNmr(log!,asked.equation)}:asked.kind==='permeability'?{permeability:data&&suggestPermeability(data.source,asked.equation)}:asked.kind==='relativePermeability'?{relativePermeability:suggestRelative(data?.source,asked.equation)}:{model:{...defaultSettings,roles:data?suggestRoles(data):defaultSettings.roles}});
    session.setViews(previous=>detach(previous,{screen:target,panel:id}));
    showScreen(target);session.openTab(target,id);
  }
  /** Charts and data stay, so only conditions that are not applied need consent. */
  function removeScreen(id:string){
    const {items}=session.screens,index=items.findIndex(item=>item.id===id);
    if(tabsOf(items[index]?.layout).some(tab=>session.drafts.has(tab))&&!window.confirm(t('The changed conditions are not applied. Delete the screen?')))return false;
    session.deleteScreen(id);
    if(screen?.id===id)setChosenId((items[index+1]??items[index-1])?.id??'');
    return true;
  }
  function removeDataset(id:string){
    const built=charts.items.filter(chart=>baseSource(charts,chart.sourceId)===id).length,limited=subsets.filter(subset=>subset.sourceId===id).length;
    const divided=session.interpretation.layerings.filter(item=>item.logId===id).length;
    const lost=[built&&t('charts and tables')+': '+built,limited&&t('subsets')+': '+limited,correctedSources.includes(id)&&t('corrections'),divided&&t('divisions into beds')+': '+divided,session.interpretation.matches.some(item=>item.logId===id&&keepsMatch(item))&&t('the depth match'),session.interpretation.strata.some(item=>item.logId===id&&keepsStrata(item))&&t('the stratigraphy')].filter(Boolean);
    const name=sourceName(id)??'';
    if(lost.length&&!window.confirm(fillMessage(t('Remove “{name}”? It takes with it {lost}.'),{name,lost:lost.join(', ')})))return false;
    const local=datasets.find(dataset=>dataset.id===id),published=publicDatasets.find(dataset=>dataset.id===id);
    session.removeSource(id,name,new Set(local?(local.identity??sourceIdentity(id,local.table)).rows:published?.data.samples.map(sampleIdentity)),
      subsets.filter(subset=>subset.sourceId===id).map(subset=>subset.id));
    setDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    setPublicDatasets(previous=>previous.filter(dataset=>dataset.id!==id));
    session.setMissing(previous=>previous.filter(source=>source.id!==id));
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
    if(!confirmLeaveProject())return false;
    const id='log:'+crypto.randomUUID();
    setLogs(previous=>[...previous,{...source,id,name:uniqueName(source.logs.well||source.fileName,previous.map(item=>item.name))}]);
    showDataset(id);
    return true;
  }

  /** An image joins the chosen well or opens as a well of its own. */
  function addImage(image:Omit<ImageSource,'id'>,logId:string){
    const own={...image,id:'image:'+crypto.randomUUID()};
    if(!logs.some(source=>source.id===logId)){addLogs(imageWell(own));return;}
    if(!confirmLeaveProject())return;
    setLogs(previous=>previous.map(source=>source.id===logId?{...source,images:[...source.images,own]}:source));
    openData(logId);
  }

  const spectrumLogs=logs.find(source=>source.id===spectrumFor);
  const exportLogs=logs.find(source=>source.id===exportFor),exportBeds=exportFor?session.interpretation.layerings.find(item=>item.id===exportFor):undefined;
  const exportTable=exportFor&&!exportLogs?models.sourceOf(exportBeds?pickingSourceId(exportBeds):exportFor)?.local:undefined;
  // A version 1 file keeps only a part of its window. A session leaves out only files of images.
  const omitted=projectShown?[project.omitted.crossplot&&t('Crossplot scales, selection controls and distributions'),project.omitted.table&&t('Additional table settings')]
    :[!project.writable&&logs.some(source=>source.images.length)&&t('Files of borehole images. Studio will ask for them again.'),unread>0&&t('Objects that this version of Studio does not know')+': '+unread];
  const filled=[datasets,publicDatasets,logs,missing,session.screens.items].some(items=>items.length);
  // `place` is the page. The tree marks the active chart in it.
  const place=page==='/workspace'?records?recordsNode(records.id,records.section):projectShown?projectNode:screen&&!screen.alone?screenNode(screen.id):null
    :page&&page!=='/import'?pageNode(page):null;
  const working=page==='/workspace'&&!records&&!projectShown;
  const opened=working&&front?chartNode(front.id):place;
  const source=project.active?.source,unsaved=project.unsaved;
  const waiting=charts.items.filter(chart=>isModel(chart)&&!models.hasResult(chart.id)).map(chart=>chart.id).join();
  const objects=useMemo(()=>({datasets,publicDatasets,logs,missing,project:source&&{source,unsaved},subsets,categories,assigned,charts:charts.items,screens:session.screens.items,uncalculated:new Set(waiting.split(',')),layerings:session.interpretation.layerings,matches:session.interpretation.matches.filter(keepsMatch),strata:session.interpretation.strata.filter(keepsStrata)}),
    [datasets,publicDatasets,logs,missing,source,unsaved,subsets,categories,assigned,charts,session.screens,waiting,session.interpretation]);
  const recordSource=records&&publicDatasets.find(dataset=>dataset.id===records.id);
  const workspace=page==='/workspace'&&!recordSource;
  // Checkboxes belong to the active tab of the open screen.
  const choosing=workspace&&!projectShown&&!!screen;
  const target={screen:screen?.id??'',panel:setOwner(front)};
  const detached=isDetached(views,target),view=viewOf(views,target);
  // Rows of a track chart are the core on it.
  const sources=detached&&front?[front.kind==='tracks'?session.cores[front.id]:baseSource(charts,front.sourceId)]:present;
  const checkboxes:Checkboxes={
    owner:!choosing?undefined:detached&&front?{title:chartName(findChart(charts,setOwner(front))??front,t)}:{},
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

  return <SessionQuantities.Provider value={ownQuantities}><DataSessionContext.Provider value={session}><ModelsContext.Provider value={models}><LogModelFollowers/><StudioShell place={page+' '+place} attention={project.error||project.pending||project.waiting||project.offers.length>0}
    commands={<ProjectCommands project={project} save={projectShown?project.saveActive:project.saveSession} savable={projectShown||filled}
      name={projectShown?project.active!.source.name:project.name} unsaved={projectShown?unsaved:unsavedSession} session={!projectShown}
      unread={projectShown?0:unread} omitted={omitted.filter(item=>typeof item==='string')} importing={page==='/import'} openImport={followImport} fileInput={fileInput}/>}
    tree={<ObjectTree state={objects} current={opened} screen={working&&screen?screenNode(screen.id):null} open={open} command={command} checkboxes={checkboxes}
      linkable={datasets.length>1} linked={relation?.leftId??''} removed={session.removed&&(session.removed.type==='chart'?chartName(session.removed.chart,t):session.removed.type==='layering'?layeringName(session.removed.layering,t):session.removed.type==='match'?t('Depth match'):session.removed.type==='strata'?t('Stratigraphy'):screenName(session.removed.screen,t,sourceName))} closeProject={project.close} busy={!!project.busy}/>}>
    {spectrumLogs&&<SpectrumDialog source={spectrumLogs} close={()=>setSpectrumFor('')}
      add={spectrum=>{setLogs(previous=>previous.map(source=>source.id===spectrumLogs.id?{...source,spectra:[...source.spectra,spectrum]}:source));openData(spectrumLogs.id);setSpectrumFor('');}}/>}
    {exportLogs&&<LogExportDialog source={exportLogs} close={()=>setExportFor('')}/>}
    {exportTable&&<TableExportDialog source={exportTable} close={()=>setExportFor('')}/>}
    <div ref={content} className="work-area">
    {page===null&&<Callout intent="warning" title={t("Page not found")}>{t("Choose an object in the panel.")}</Callout>}
    {recordSource&&records&&<RecordBrowser key={place} source={recordSource} section={records.section}/>}
    <div className="module-page workspace-page" hidden={!workspace||!projectShown}><ProjectWorkspace project={project}/></div>
    <div className="module-page workspace-page" hidden={!workspace||projectShown}>
      <WorkspacePage tables={tables} logs={logs} datasets={datasets} publicDatasets={publicDatasets}
        visible={workspace&&!projectShown} id={screen?.id??(chosenId||undefined)}
        openImport={()=>navigate('/import')} openProject={project.ready?()=>fileInput.current?.click():undefined}
        openSample={()=>{setSamples(count=>count+1);navigate('/import');}}/>
    </div>
    <div className="module-page" hidden={page!=='/capillary'}><CapillaryLab datasets={publicDatasets} openImport={followImport}/></div>
    <div className="module-page" hidden={page!=='/models'}><ModelCatalog choose={({action})=>{if(action.type==='page')navigate(action.page);else addModel(action);}}/></div>
    <div className="module-page" hidden={page!=='/dictionary'}><DictionaryPage logs={logs} used={ownQuantities} usedUnits={ownUnits} rename={quantity=>setQuantities(previous=>previous.map(item=>item.id===quantity.id?quantity:item))}/></div>
    <div className="module-page" hidden={page!=='/hydrostatic'}><HydrostaticCalculator/></div>
    <div className="module-page" hidden={page!=='/import'}>
      {fromRemoved&&<Callout intent="primary" title={t('This page was removed')}>{t('Studio no longer has a database browser or data management. Load published datasets below.')}</Callout>}
      {modelWaits&&<Callout intent="primary" className="model-waits" title={t(modelWaits.kind==='calculator'?'The calculation needs well logs':modelWaits.kind==='chain'?'The chain needs well logs':modelWaits.kind==='joint'?'Joint interpretation needs well logs':modelWaits.kind==='saturation'?'Water saturation needs a resistivity curve':modelWaits.kind==='porosity'?'Porosity needs well logs':modelWaits.kind==='permeabilityLog'?'Permeability along the log needs well logs':modelWaits.kind==='nmrPermeability'?'Permeability by NMR needs an NMR log':modelWaits.kind==='shale'?'Shale volume needs a gamma ray curve':modelWaits.kind==='permeability'?'Permeability needs core data':'The J-function needs data')}>
        <p>{t(modelWaits.kind==='calculator'?'Import a LAS file below.':modelWaits.kind==='joint'?'Import a LAS file with at least two of gamma ray, density, neutron and sonic below, and check their quantities.':modelWaits.kind==='chain'?'Import a LAS file with gamma ray, density or sonic, and resistivity below, and check their quantities.':modelWaits.kind==='porosity'||modelWaits.kind==='saturation'||modelWaits.kind==='permeabilityLog'?'Import a LAS file with the curves of this model below and check their quantities.':modelWaits.kind==='nmrPermeability'?'Import a LAS file with NMR curves below. Build a spectrum from its columns, or declare the curves that the model needs.':modelWaits.kind==='shale'?'Import a LAS file with a gamma ray curve in gAPI below.':modelWaits.kind==='permeability'?'Import a table with the sample name, porosity and permeability, and set their units. Or add a published dataset with core below.':'Import a table with the sample name, porosity, permeability, capillary pressure and saturation, and set their units. Or add a published dataset with capillary curves below.')}</p>
        <Button small intent="primary" disabled={modelWaits.kind!=='leverett'&&modelWaits.kind!=='permeability'?!logs.length:!datasets.length&&!publicDatasets.length} onClick={()=>addModel(modelWaits)}>{t('Create the model')}</Button> <Button small onClick={()=>setModelWaits(undefined)}>{t('Close')}</Button></Callout>}
      <LocalImport logs={logs} addLogs={addLogs} addImage={addImage} datasets={datasets} publicDatasets={publicDatasets} samples={samples}
        confirmImport={confirmImport}
        lockedIds={correctedSources} updateUnits={(id,units)=>setDatasets(previous=>previous.map(dataset=>dataset.id===id?{...dataset,units}:dataset))}
        remove={removeDataset} openAnalysis={openScreen}/>
      <section className="panel"><h2>{t("Import public data")}</h2>
        <PublishedCatalog datasets={publicDatasets} add={dataset=>{
          setPublicDatasets(previous=>previous.some(existing=>existing.id===dataset.id)?previous:[...previous,dataset]);
          session.setMissing(previous=>previous.filter(existing=>existing.id!==dataset.id));
        }}/>
      </section>
      <SourceCatalog visible={page==='/import'}/>
    </div>
    </div>
  </StudioShell></ModelsContext.Provider></DataSessionContext.Provider></SessionQuantities.Provider>;
}
createRoot(document.getElementById('root')!).render(<LanguageProvider><App/></LanguageProvider>);
