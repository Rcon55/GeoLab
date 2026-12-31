import {createContext,useCallback,useContext,useMemo,useRef,useState} from 'react';
import type {Dispatch,SetStateAction} from 'react';
import type {Subset} from '../subsets';
import {cleanOwn,dropCategory,dropSource,dropSubset,nextColor,noViews,ownOf,setOwn} from './viewSets';
import type {OwnSet,ViewSets} from './viewSets';
import {changeChart,copyChart,createChart,dropCharts,findChart,noCharts,removeChart,restoreChart} from './screens';
import type {ChartKind,ChartObject,Charts} from './screens';

export type Category={id:string;name:string;color:string};
export const categoryColors=['#7c3aed','#be185d','#047857','#c2410c','#0369a1','#a16207'];
/** The tab in front. A tab without a chart, such as subset conditions, has no panel. */
export type ActiveTab={panel?:string;sourceId:string;/** Datasets whose rows this screen shows. */sources:readonly string[]};
/** Where a closed tab stood. */
export type TabPlace={group:string;index:number;right:boolean;active:boolean};
export type RemovedChart={chart:ChartObject;index:number;own?:OwnSet;/** Absent when no tab showed the chart. */place?:TabPlace};
type ScreenCommands={
  select:(rows:readonly string[])=>void;
  openSubset:(subset:Subset|null,sourceId:string)=>void;
  openChart:(chart:ChartObject,place?:TabPlace)=>void;
  closeChart:(id:string)=>TabPlace|undefined;
  /** Shows the table of a dataset, or the depth tracks of a log. */
  openData:()=>void;
  relation:(command:'edit'|'curves'|'remove')=>void;
};
type Waiting={screen:string;run:(commands:Partial<ScreenCommands>)=>boolean};

/** Subsets, categories and their checkboxes. They belong to the session, not to one screen. */
export function useDataSession(){
  const [subsets,setSubsets]=useState<Subset[]>([]);
  const [categories,setCategories]=useState<Category[]>([]);
  // One category for a row. Stable identities let one category hold rows of several datasets.
  const [assigned,setAssigned]=useState<ReadonlyMap<string,string>>(()=>new Map());
  const [views,setViews]=useState<ViewSets>(noViews);
  const [active,setActiveTabs]=useState<Readonly<Record<string,ActiveTab>>>({});

  // Tabs are created at once, so they need the new chart before the next render.
  const latestCharts=useRef(noCharts);
  const [charts,setCharts]=useState<Charts>(noCharts);
  const [removed,setRemoved]=useState<RemovedChart>();
  const changeCharts=useCallback((next:Charts)=>{latestCharts.current=next;setCharts(next);},[]);

  const saveSubset=useCallback((subset:Subset)=>setSubsets(previous=>previous.some(item=>item.id===subset.id)
    ?previous.map(item=>item.id===subset.id?{...item,...subset,color:item.color}:item)
    :[...previous,{...subset,color:nextColor(previous.map(item=>item.color))}]),[]);
  const removeSubset=useCallback((id:string)=>{setSubsets(previous=>previous.filter(item=>item.id!==id));setViews(previous=>dropSubset(previous,id));
    setRemoved(previous=>previous?.own?{...previous,own:cleanOwn(previous.own,[id])}:previous);},[]);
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
  const removeSource=useCallback((sourceId:string,rows:ReadonlySet<string>,ids:readonly string[])=>{
    setSubsets(previous=>previous.filter(item=>item.sourceId!==sourceId));
    setAssigned(previous=>previous.size?new Map([...previous].filter(([row])=>!rows.has(row))):previous);
    const leaving=latestCharts.current.items.filter(chart=>chart.screen===sourceId&&chart.sourceId!==sourceId);
    setViews(previous=>dropSource(leaving.reduce((views,{id,sourceId:home})=>
      setOwn(views,{screen:home,panel:id},ownOf(views,{screen:sourceId,panel:id})),previous),sourceId,ids));
    changeCharts(dropCharts(latestCharts.current,sourceId));
    setRemoved(previous=>{
      if(!previous||previous.chart.sourceId===sourceId)return undefined;
      const {chart,own}=previous,left=chart.screen===sourceId;
      return {...previous,own:own&&cleanOwn(own,ids,sourceId),...left?{chart:{...chart,screen:chart.sourceId},place:undefined}:{}};
    });
    setActiveTabs(({[sourceId]:_,...rest})=>rest);
  },[]);

  const setActive=useCallback((screen:string,tab:ActiveTab)=>setActiveTabs(previous=>({...previous,[screen]:tab})),[]);
  const screens=useRef(new Map<string,Partial<ScreenCommands>>());
  const waiting=useRef<Waiting|undefined>(undefined);
  const register=useCallback((screen:string,commands:Partial<ScreenCommands>)=>{
    screens.current.set(screen,{...screens.current.get(screen),...commands});
    const next=waiting.current;
    if(next?.screen===screen&&next.run(screens.current.get(screen)!))waiting.current=undefined;
    return ()=>{
      const current={...screens.current.get(screen)};
      for(const name of Object.keys(commands) as (keyof ScreenCommands)[])if(current[name]===commands[name])delete current[name];
      screens.current.set(screen,current);
    };
  },[]);
  /** Runs at once, or as soon as a screen that is only being opened is ready. */
  const command=useCallback(<K extends 'select'|'openSubset'|'relation'|'openChart'|'openData'>(screen:string,name:K,...args:Parameters<ScreenCommands[K]>)=>{
    const run=(commands:Partial<ScreenCommands>)=>{
      const action=commands[name] as ((...args:Parameters<ScreenCommands[K]>)=>void)|undefined;
      action?.(...args);
      return !!action;
    };
    waiting.current=run(screens.current.get(screen)??{})?undefined:{screen,run};
  },[]);

  const addChart=useCallback((kind:ChartKind,sourceId:string,screen:string)=>{
    const id='chart-'+crypto.randomUUID();
    changeCharts(createChart(latestCharts.current,{id,kind,sourceId,screen}));
    return findChart(latestCharts.current,id)!;
  },[changeCharts]);
  /** Knows charts that were created after the last render. */
  const hasChart=useCallback((id:string)=>!!findChart(latestCharts.current,id),[]);
  const updateChart=useCallback((id:string,patch:Parameters<typeof changeChart>[2])=>changeCharts(changeChart(latestCharts.current,id,patch)),[changeCharts]);
  /** Copies the settings and the own set. */
  const duplicateChart=useCallback((id:string,name:string)=>{
    const copy='chart-'+crypto.randomUUID(),screen=findChart(latestCharts.current,id)?.screen;
    if(screen===undefined)return undefined;
    changeCharts(copyChart(latestCharts.current,id,{id:copy,name}));
    setViews(previous=>{
      const own=ownOf(previous,{screen,panel:id});
      return setOwn(previous,{screen,panel:copy},own&&{...own,series:own.series.map(item=>({...item,id:crypto.randomUUID()}))});
    });
    return findChart(latestCharts.current,copy);
  },[changeCharts]);
  const deleteChart=useCallback((id:string)=>{
    const chart=findChart(latestCharts.current,id);
    if(!chart)return;
    const target={screen:chart.screen,panel:id};
    setRemoved({chart,index:latestCharts.current.items.indexOf(chart),own:ownOf(views,target),place:screens.current.get(chart.screen)?.closeChart?.(id)});
    setViews(previous=>setOwn(previous,target,undefined));
    changeCharts(removeChart(latestCharts.current,id));
  },[changeCharts,views]);
  const undoDelete=useCallback(()=>{
    if(!removed)return;
    const {chart,index,own,place}=removed;
    changeCharts(restoreChart(latestCharts.current,chart,index));
    setViews(previous=>setOwn(previous,{screen:chart.screen,panel:chart.id},own));
    if(place)screens.current.get(chart.screen)?.openChart?.(chart,place);
    setRemoved(undefined);
  },[changeCharts,removed]);
  const forgetRemoved=useCallback(()=>setRemoved(undefined),[]);
  /** Moves a chart to the screen of its own dataset, for example when the relationship that showed it is gone. */
  const moveChart=useCallback((id:string,screen:string)=>{
    const chart=findChart(latestCharts.current,id);
    if(!chart||chart.screen===screen)return;
    screens.current.get(chart.screen)?.closeChart?.(id);
    const from={screen:chart.screen,panel:id};
    setViews(previous=>setOwn(setOwn(previous,{screen,panel:id},ownOf(previous,from)),from,undefined));
    updateChart(id,{screen});
  },[updateChart]);

  return useMemo(()=>({subsets,saveSubset,removeSubset,categories,saveCategory,removeCategory,assigned,assign,views,setViews:setViews as Dispatch<SetStateAction<ViewSets>>,
    removeSource,active,setActive,register,command,charts,addChart,hasChart,updateChart,duplicateChart,deleteChart,removed,undoDelete,forgetRemoved,moveChart}),
    [subsets,saveSubset,removeSubset,categories,saveCategory,removeCategory,assigned,assign,views,removeSource,active,setActive,register,command,
      charts,addChart,hasChart,updateChart,duplicateChart,deleteChart,removed,undoDelete,forgetRemoved,moveChart]);
}
export type DataSession=ReturnType<typeof useDataSession>;
export const DataSessionContext=createContext<DataSession|null>(null);
export const useSession=()=>useContext(DataSessionContext)!;
