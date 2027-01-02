import {createContext,useCallback,useContext,useMemo,useRef,useState} from 'react';
import type {Dispatch,SetStateAction} from 'react';
import type {Subset} from '../subsets';
import {cleanOwn,dropCategory,dropOwn,dropSource,dropSubset,nextColor,ownOf,setOwn,setScreen} from './viewSets';
import type {OwnSet,ViewSet,ViewSets} from './viewSets';
import {baseSource,changeChart,changeScreen,chartsOf,chartsOfLayering,chartsOn,copyChart,createChart,createScreen,dropCharts,dropDataset,findChart,findScreen,isChartTab,keepOnScreens,readPickingSource,removeChart,removeScreen,
  restoreChart,screensWith,settleScreens} from './screens';
import type {ChartKind,ChartObject,Charts,Screen,Screens} from './screens';
import {addBeside,addTab,emptyLayout,keepTabs,removeTab,restoreTab,tabsOf} from './layout';
import type {Layout} from './layout';
import type {SessionSnapshot} from '../project/snapshot';
import type {StoredResult} from '../models/useModels';
import {applyChain,chainMembers,chainSteps,copyChain,joinChain,relinkResult,relinked,suggestChain} from '../models/chainModel';
import type {ChainOrigin} from '../models/chainModel';
import type {LogSource} from '../logs/logSource';
import type {KeptSettings} from './chartSettings';
import {settingsChanged} from './chartSettings';
import {useInterpretation} from '../picking/useInterpretation';
import type {Layering} from '../picking/layering';
import type {DepthMatch} from '../picking/matching';
import type {Strata} from '../picking/stratigraphy';

export type Category={id:string;name:string;color:string};
export const categoryColors=['#7c3aed','#be185d','#047857','#c2410c','#0369a1','#a16207'];
export const MAX_TABS=12;
/** Conditions of a subset in a tab. A new one is a draft until it is created. */
export type SubsetTab={subsetId:string;draft?:Subset;/** Chart that asked for the subset. */panel?:string};
type RemovedChart={type:'chart';chart:ChartObject;index:number;own?:OwnSet;/** Arrangement of the screens that showed it. */layouts:readonly {screen:string;layout:Layout}[];
  /** Charts of a model leave together with it, in this order. */charts?:readonly RemovedChart[]};
/** What one deletion can give back. */
export type Removed=
  |RemovedChart
  |{type:'screen';screen:Screen;index:number;set?:ViewSet}
  |{type:'layering';layering:Layering;index:number;/** Charts of its readings leave together with it, in this order. */charts:readonly RemovedChart[]}
  |{type:'match';match:DepthMatch}
  |{type:'strata';strata:Strata};
/** What a screen keeps while it is not in memory. Changed in place. */
export type ScreenMemory={selected?:string[]|null;height?:number|null;axisLinks?:ReadonlyMap<string,string>};
type ScreenCommands={
  select:(rows:readonly string[])=>void;
  openSubset:(subset:Subset|null,sourceId:string)=>void;
  relation:(command:'edit'|'curves'|'remove',sourceId:string)=>void;
};
type Waiting={screen:string;run:(commands:Partial<ScreenCommands>)=>boolean};

/** Identifiers of the models of a new chain. */
const newMembers=()=>{const id=()=>'chart-'+crypto.randomUUID();return {shale:id(),porosity:id(),saturation:id()};};

/** Subsets, categories and their checkboxes. They belong to the session, not to one screen. */
export function useDataSession(initial:Pick<SessionSnapshot,'subsets'|'categories'|'assigned'|'views'|'charts'|'screens'|'cores'|'memory'|'missing'|'results'|'interpretation'>){
  const picking=useInterpretation(initial.interpretation),{takeLayering,returnLayering,dropLayerings,takeMatch,returnMatch,takeStrata,returnStrata}=picking;
  const [subsets,setSubsets]=useState(initial.subsets);
  const [categories,setCategories]=useState(initial.categories);
  // One category for a row. Stable identities let one category hold rows of several datasets.
  const [assigned,setAssigned]=useState(initial.assigned);
  const [views,setViews]=useState(initial.views);
  // Several changes can follow each other before the next render, so each one starts from the latest value.
  const latestCharts=useRef(initial.charts);
  const [charts,setCharts]=useState(initial.charts);
  const latestScreens=useRef(initial.screens);
  const [screens,setScreens]=useState(initial.screens);
  const [subsetTabs,setSubsetTabs]=useState<Readonly<Record<string,SubsetTab>>>(()=>Object.fromEntries(initial.screens.items.flatMap(screen=>tabsOf(screen.layout))
    .filter(tab=>!isChartTab(tab)).map(tab=>[tab,{subsetId:tab.slice('subset-'.length)}])));
  /** Tabs whose conditions are changed and not applied. */
  const drafts=useRef(new Set<string>()).current;
  /** Screen that refused one more tab. */
  const [full,setFull]=useState('');
  // Dataset with the core of each track chart. The link acts whether or not the chart follows the screen.
  const [cores,setCores]=useState(initial.cores);
  const [removed,setRemoved]=useState<Removed>();
  /** Finished calculations of models. A result of a deleted model waits for undo. */
  const [results,setResults]=useState(initial.results);
  const saveResult=useCallback((model:string,result:StoredResult)=>{setResults(previous=>new Map(previous).set(model,result));settingsChanged();},[]);
  /** Published datasets that the project names and this session has not loaded. */
  const [missing,setMissing]=useState(initial.missing);
  const memory=useRef(new Map(initial.memory)).current;
  const changeCharts=useCallback((next:Charts)=>{latestCharts.current=next;setCharts(next);},[]);
  const changeScreens=useCallback((next:Screens)=>{latestScreens.current=settleScreens(next);setScreens(latestScreens.current);},[]);

  const saveSubset=useCallback((subset:Subset,/** Otherwise a new subset gets the next color. */color?:string)=>setSubsets(previous=>previous.some(item=>item.id===subset.id)
    ?previous.map(item=>item.id===subset.id?{...item,...subset,color:item.color}:item)
    :[...previous,{...subset,color:color??nextColor(previous.map(item=>item.color))}]),[]);
  const removeSubset=useCallback((id:string)=>{setSubsets(previous=>previous.filter(item=>item.id!==id));setViews(previous=>dropSubset(previous,id));
    // Its conditions close together with it.
    changeScreens(keepOnScreens(latestScreens.current,tab=>tab!=='subset-'+id));
    setRemoved(previous=>clean(previous,[id]));},[changeScreens]);
  const saveCategory=useCallback((category:Category)=>setCategories(previous=>previous.some(item=>item.id===category.id)
    ?previous.map(item=>item.id===category.id?category:item):[...previous,category]),[]);
  const removeCategory=useCallback((id:string)=>{
    setCategories(previous=>previous.filter(item=>item.id!==id));
    setAssigned(previous=>new Map([...previous].filter(([,category])=>category!==id)));
    setViews(previous=>dropCategory(previous,id));
  },[]);
  const assign=useCallback((rows:Iterable<string>,category:string|null)=>setAssigned(previous=>{
    const next=new Map(previous);
    for(const row of rows){if(category)next.set(row,category);else next.delete(row);}
    return next;
  }),[]);
  const removeSource=useCallback((sourceId:string,name:string,rows:ReadonlySet<string>,ids:readonly string[])=>{
    setSubsets(previous=>previous.filter(item=>item.sourceId!==sourceId));
    setAssigned(previous=>previous.size?new Map([...previous].filter(([row])=>!rows.has(row))):previous);
    const leaving=latestCharts.current.items.filter(chart=>baseSource(latestCharts.current,chart.sourceId)===sourceId).map(chart=>chart.id);
    setViews(previous=>dropSource(dropOwn(previous,leaving),sourceId,ids));
    changeCharts(dropCharts(latestCharts.current,sourceId));
    changeScreens(dropDataset(keepOnScreens(latestScreens.current,tab=>!leaving.includes(tab)&&!ids.includes(tab.slice('subset-'.length))),sourceId,name));
    dropLayerings(sourceId);
    setRemoved(previous=>previous?.type==='layering'?previous.layering.logId===sourceId?undefined:previous:previous?.type==='match'?previous.match.logId===sourceId?undefined:previous:previous?.type==='strata'?previous.strata.logId===sourceId?undefined:previous:previous?.type==='chart'?previous.chart.sourceId===sourceId||readPickingSource(previous.chart.sourceId)?.logId===sourceId||leaving.some(id=>previous.chart.sourceId.startsWith('model:'+id+':'))?undefined:clean(previous,ids,sourceId):
      previous&&(previous.screen.dataset===sourceId?undefined:clean(previous,ids,sourceId)));
  },[changeCharts,changeScreens,dropLayerings]);

  const listeners=useRef(new Map<string,Partial<ScreenCommands>>());
  const waiting=useRef<Waiting|undefined>(undefined);
  const register=useCallback((screen:string,commands:Partial<ScreenCommands>)=>{
    listeners.current.set(screen,{...listeners.current.get(screen),...commands});
    const next=waiting.current;
    if(next?.screen===screen&&next.run(listeners.current.get(screen)!))waiting.current=undefined;
    return ()=>{
      const current={...listeners.current.get(screen)};
      for(const name of Object.keys(commands) as (keyof ScreenCommands)[])if(current[name]===commands[name])delete current[name];
      listeners.current.set(screen,current);
    };
  },[]);
  /** Runs at once, or as soon as a screen that is only being opened is ready. */
  const command=useCallback(<K extends keyof ScreenCommands>(screen:string,name:K,...args:Parameters<ScreenCommands[K]>)=>{
    const run=(commands:Partial<ScreenCommands>)=>{
      const action=commands[name] as ((...args:Parameters<ScreenCommands[K]>)=>void)|undefined;
      action?.(...args);
      return !!action;
    };
    waiting.current=run(listeners.current.get(screen)??{})?undefined:{screen,run};
  },[]);

  const addChart=useCallback((kind:ChartKind,sourceId:string,start:Partial<Pick<ChartObject,'name'|'settings'|'calculator'|'joint'|'model'|'shale'|'porosity'|'saturation'|'permeability'|'permeabilityLog'|'nmrPermeability'|'relativePermeability'>>={})=>{
    const id='chart-'+crypto.randomUUID();
    changeCharts(createChart(latestCharts.current,{id,kind,sourceId,...start}));
    return id;
  },[changeCharts]);
  const updateChart=useCallback((id:string,patch:Parameters<typeof changeChart>[2])=>changeCharts(changeChart(latestCharts.current,id,patch)),[changeCharts]);
  /** Changes several objects in one step. */
  const editCharts=useCallback((edit:(charts:Charts)=>Charts)=>changeCharts(edit(latestCharts.current)),[changeCharts]);
  /** Three connected models and the chain that holds them. */
  const addChain=useCallback((source:LogSource)=>{
    const id='chart-'+crypto.randomUUID(),chain=newMembers(),{shale,porosity,saturation}=chain,parts=suggestChain(source,chain),own={sourceId:source.id};
    changeCharts(createChart(createChart(createChart(createChart(latestCharts.current,{id,kind:'chain',...own,chain}),{id:shale,kind:'shale',...own,shale:parts.shale}),
      {id:porosity,kind:'porosity',...own,porosity:parts.porosity}),{id:saturation,kind:'saturation',...own,saturation:parts.saturation}));
    return id;
  },[changeCharts]);
  const applyChainTo=useCallback((id:string,source:LogSource,origin:ChainOrigin)=>{
    const ids={id:'chart-'+crypto.randomUUID(),...newMembers()};
    changeCharts(applyChain(latestCharts.current,id,ids,source,origin));
    return ids.id;
  },[changeCharts]);
  /** Makes a chain of connected models. They keep their pages and charts. */
  const joinModels=useCallback((saturation:string,input:Parameters<typeof joinChain>[3],source:LogSource)=>{
    const id='chart-'+crypto.randomUUID();
    changeCharts(joinChain(latestCharts.current,saturation,{id,shale:newMembers().shale},input,source));
    return id;
  },[changeCharts]);
  /** Copies the settings and the own set. */
  const duplicateChart=useCallback((id:string,rename:(name:string)=>string)=>{
    const copy='chart-'+crypto.randomUUID(),chart=findChart(latestCharts.current,id);
    if(!chart)return undefined;
    if(chart.chain){
      const ids={id:copy,...newMembers()},{chain}=chart,swap=relinked(chain,ids);
      changeCharts(copyChain(latestCharts.current,id,ids,rename));
      // The copy keeps its results when the original changes.
      setResults(previous=>new Map([...previous,...chainSteps.flatMap((step):[string,StoredResult][]=>{const own=previous.get(chain[step]);return own&&'input' in own?[[ids[step],relinkResult(own,swap)]]:[];})]));
    }else changeCharts(copyChart(latestCharts.current,id,{id:copy,name:chart.name&&rename(chart.name)}));
    setViews(previous=>{
      const own=ownOf(previous,{screen:'',panel:id});
      return setOwn(previous,{screen:'',panel:copy},own&&{...own,series:own.series.map(item=>({...item,id:crypto.randomUUID()}))});
    });
    return copy;
  },[changeCharts]);

  /** The only way a screen changes its tabs. The chart in front remembers where it was seen last. */
  const setLayout=useCallback((screen:string,layout:Layout)=>{
    changeScreens(changeScreen(latestScreens.current,screen,{layout}));
    const chart=findChart(latestCharts.current,layout.active);
    if(chart&&chart.screen!==screen)updateChart(chart.id,{screen});
  },[changeScreens,updateChart]);
  const addScreen=useCallback((screen:Omit<Parameters<typeof createScreen>[1],'id'>)=>{
    const id='screen-'+crypto.randomUUID(),{current}=latestScreens;
    // Only one object at a time is open outside the named screens.
    const former=screen.alone&&current.items.find(item=>item.alone);
    changeScreens(createScreen(former?removeScreen(current,former.id):current,{...screen,id}));
    if(former){setViews(previous=>setScreen(previous,former.id,undefined));memory.delete(former.id);}
    return id;
  },[changeScreens,memory]);
  /** The screen that import opens for a dataset. */
  const datasetScreen=useCallback((dataset:string)=>latestScreens.current.items.find(screen=>screen.dataset===dataset)?.id??addScreen({dataset}),[addScreen]);
  /** A full screen says so when one more tab is asked for. */
  const hasRoom=useCallback((screen:string)=>{
    const free=tabsOf(findScreen(latestScreens.current,screen)?.layout).length<MAX_TABS;
    setFull(free?'':screen);
    return free;
  },[]);
  /** Adds a tab, or brings it forward. False when the screen is full. */
  const openTab=useCallback((screen:string,tab:string,beside?:string,right=false)=>{
    const layout=findScreen(latestScreens.current,screen)?.layout??emptyLayout;
    if(!tabsOf(layout).includes(tab)&&!hasRoom(screen))return false;
    setLayout(screen,right&&beside!==undefined?addBeside(layout,tab,beside):addTab(layout,tab,beside));
    return true;
  },[hasRoom,setLayout]);
  const openSubsetTab=useCallback((screen:string,tab:SubsetTab)=>{
    const id='subset-'+tab.subsetId;
    if(openTab(screen,id))setSubsetTabs(previous=>previous[id]?previous:{...previous,[id]:tab});
  },[openTab]);
  const closeTab=useCallback((screen:string,tab:string)=>{
    const layout=findScreen(latestScreens.current,screen)?.layout;
    setFull('');
    if(layout)setLayout(screen,removeTab(layout,tab));
    if(isChartTab(tab))return;
    drafts.delete(tab);
    if(!screensWith(latestScreens.current,tab).length)setSubsetTabs(({[tab]:_,...rest})=>rest);
  },[setLayout,drafts]);
  const renameScreen=useCallback((id:string,name:string)=>changeScreens(changeScreen(latestScreens.current,id,{name})),[changeScreens]);
  /** The copy shows the same charts with its own checkboxes and arrangement. */
  const duplicateScreen=useCallback((id:string,name:string)=>{
    const screen=findScreen(latestScreens.current,id);
    if(!screen)return undefined;
    const copy='screen-'+crypto.randomUUID();
    changeScreens(createScreen(latestScreens.current,{id:copy,name,layout:keepTabs(screen.layout??emptyLayout,isChartTab)},latestScreens.current.items.indexOf(screen)+1));
    setViews(previous=>setScreen(previous,copy,previous.screens[id]));
    return copy;
  },[changeScreens]);

  const takeChart=useCallback((chart:ChartObject):RemovedChart=>{
    const {id}=chart,record:RemovedChart={type:'chart',chart,index:latestCharts.current.items.indexOf(chart),own:ownOf(views,{screen:'',panel:id}),
      layouts:screensWith(latestScreens.current,id).map(screen=>({screen:screen.id,layout:screen.layout!}))};
    setViews(previous=>dropOwn(previous,[id]));
    changeScreens(keepOnScreens(latestScreens.current,tab=>tab!==id));
    changeCharts(removeChart(latestCharts.current,id));
    return record;
  },[changeCharts,changeScreens,views]);
  const deleteChart=useCallback((id:string)=>{
    const chart=findChart(latestCharts.current,id);
    if(!chart)return;
    // A chain leaves with its models, the last one first.
    const charts=[...chainMembers(chart).reverse(),id].flatMap(model=>[...chartsOf(latestCharts.current,model).map(takeChart),...model===id?[]:[findChart(latestCharts.current,model)].flatMap(item=>item?[takeChart(item)]:[])]);
    setRemoved({...takeChart(chart),...charts.length>0&&{charts}});
  },[takeChart]);
  const takeApart=useCallback((id:string)=>{const chart=findChart(latestCharts.current,id);if(chart?.chain)takeChart(chart);},[takeChart]);
  /** Charts and data stay. */
  const deleteScreen=useCallback((id:string)=>{
    const {current}=latestScreens,screen=findScreen(current,id);
    if(!screen)return;
    setRemoved({type:'screen',screen:{...screen,layout:keepTabs(screen.layout??emptyLayout,isChartTab)},index:current.items.indexOf(screen),set:views.screens[id]});
    for(const tab of tabsOf(screen.layout))if(!isChartTab(tab))closeTab(id,tab);
    setViews(previous=>setScreen(previous,id,undefined));
    changeScreens(removeScreen(latestScreens.current,id));
  },[changeScreens,closeTab,views]);
  /** Returns the screen to show, if a screen came back. */
  const undoDelete=useCallback(()=>{
    if(!removed)return undefined;
    setRemoved(undefined);
    if(removed.type==='layering')returnLayering(removed.layering,removed.index);
    if(removed.type==='match'){returnMatch(removed.match);return undefined;}
    if(removed.type==='strata'){returnStrata(removed.strata);return undefined;}
    if(removed.type==='screen'){
      const {screen,index,set}=removed,{current}=latestScreens;
      const layout=keepTabs(screen.layout!,tab=>!!findChart(latestCharts.current,tab));
      changeScreens({...current,items:[...current.items.slice(0,index),{...screen,layout},...current.items.slice(index)]});
      setViews(previous=>setScreen(previous,screen.id,set));
      return screen.id;
    }
    // The last one that left returns first.
    for(const {chart,index,own,layouts} of [...removed.type==='chart'?[removed]:[],...[...removed.charts??[]].reverse()]){
      changeCharts(restoreChart(latestCharts.current,chart,index));
      setViews(previous=>setOwn(previous,{screen:'',panel:chart.id},own));
      for(const {screen,layout} of layouts){
        const now=findScreen(latestScreens.current,screen)?.layout;
        if(now&&tabsOf(now).length<MAX_TABS)changeScreens(changeScreen(latestScreens.current,screen,{layout:restoreTab(now,layout,chart.id)}));
      }
    }
    return undefined;
  },[changeCharts,changeScreens,removed,returnLayering,returnMatch,returnStrata]);
  const deleteLayering=useCallback((id:string)=>{const taken=takeLayering(id);if(taken)setRemoved({type:'layering',...taken,charts:chartsOfLayering(latestCharts.current,id).map(takeChart)});},[takeLayering,takeChart]);
  const deleteMatch=useCallback((logId:string)=>{const match=takeMatch(logId);if(match)setRemoved({type:'match',match});},[takeMatch]);
  const deleteStrata=useCallback((logId:string)=>{const strata=takeStrata(logId);if(strata)setRemoved({type:'strata',strata});},[takeStrata]);
  const forgetRemoved=useCallback(()=>setRemoved(undefined),[]);
  const chooseCore=useCallback((chart:string,sourceId:string|null)=>setCores(({[chart]:_,...rest})=>sourceId?{...rest,[chart]:sourceId}:rest),[]);
  const remember=useCallback((screen:string)=>{
    if(!memory.has(screen))memory.set(screen,{});
    return memory.get(screen)!;
  },[memory]);

  return useMemo(()=>({...picking,deleteLayering,deleteMatch,deleteStrata,subsets,saveSubset,removeSubset,categories,saveCategory,removeCategory,assigned,assign,views,setViews:setViews as Dispatch<SetStateAction<ViewSets>>,
    removeSource,register,command,charts,addChart,updateChart,editCharts,addChain,applyChainTo,joinModels,takeApart,duplicateChart,deleteChart,screens,addScreen,datasetScreen,renameScreen,duplicateScreen,deleteScreen,setLayout,hasRoom,openTab,closeTab,
    subsetTabs,openSubsetTab,drafts,full,cores,chooseCore,missing,setMissing,memory,remember,removed,undoDelete,forgetRemoved,results,saveResult}),
    [picking,deleteLayering,deleteMatch,deleteStrata,subsets,saveSubset,removeSubset,categories,saveCategory,removeCategory,assigned,assign,views,removeSource,register,command,
      charts,addChart,updateChart,editCharts,addChain,applyChainTo,joinModels,takeApart,duplicateChart,deleteChart,screens,addScreen,datasetScreen,renameScreen,duplicateScreen,deleteScreen,setLayout,hasRoom,openTab,closeTab,
      subsetTabs,openSubsetTab,drafts,full,cores,chooseCore,missing,memory,remember,removed,undoDelete,forgetRemoved,results,saveResult]);
}
/** A deletion that is kept for undo, without a removed dataset or subset. */
function clean(removed:Removed|undefined,ids:readonly string[],sourceId?:string):Removed|undefined{
  if(removed?.type==='chart')return removed.own?{...removed,own:cleanOwn(removed.own,ids,sourceId)}:removed;
  return removed?.type==='screen'&&removed.set?{...removed,set:{...removed.set,subsets:removed.set.subsets.filter(id=>!ids.includes(id))}}:removed;
}
export type DataSession=ReturnType<typeof useDataSession>;
export const DataSessionContext=createContext<DataSession|null>(null);
export const useSession=()=>useContext(DataSessionContext)!;
