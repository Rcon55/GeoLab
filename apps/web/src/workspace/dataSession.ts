import {createContext,useCallback,useContext,useMemo,useRef,useState} from 'react';
import type {Dispatch,SetStateAction} from 'react';
import type {Subset} from '../subsets';
import {dropCategory,dropSource,dropSubset,nextColor,noViews} from './viewSets';
import type {ViewSets} from './viewSets';

export type Category={id:string;name:string;color:string};
export const categoryColors=['#c2410c','#7c3aed','#047857','#0369a1','#be185d','#a16207'];
/** The tab in front. A tab without a chart, such as subset conditions, has no panel. */
export type ActiveTab={panel?:string;sourceId:string;title:string;number:number;/** Datasets whose rows this screen shows. */sources:readonly string[]};
type ScreenCommands={
  select:(rows:readonly string[])=>void;
  openSubset:(subset:Subset|null,sourceId:string)=>void;
  panels:()=>{panel:string;sourceId:string}[];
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

  const saveSubset=useCallback((subset:Subset)=>setSubsets(previous=>previous.some(item=>item.id===subset.id)
    ?previous.map(item=>item.id===subset.id?{...item,...subset,color:item.color}:item)
    :[...previous,{...subset,color:nextColor(previous.map(item=>item.color))}]),[]);
  const removeSubset=useCallback((id:string)=>{setSubsets(previous=>previous.filter(item=>item.id!==id));setViews(previous=>dropSubset(previous,id));},[]);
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
    setViews(previous=>dropSource(previous,sourceId,ids));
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
  const command=useCallback(<K extends 'select'|'openSubset'|'relation'>(screen:string,name:K,...args:Parameters<ScreenCommands[K]>)=>{
    const run=(commands:Partial<ScreenCommands>)=>{
      const action=commands[name] as ((...args:Parameters<ScreenCommands[K]>)=>void)|undefined;
      action?.(...args);
      return !!action;
    };
    waiting.current=run(screens.current.get(screen)??{})?undefined:{screen,run};
  },[]);
  const openPanels=useCallback(()=>[...screens.current].flatMap(([screen,commands])=>commands.panels?.().map(panel=>({...panel,screen}))??[]),[]);

  return useMemo(()=>({subsets,saveSubset,removeSubset,categories,saveCategory,removeCategory,assigned,assign,views,setViews:setViews as Dispatch<SetStateAction<ViewSets>>,
    removeSource,active,setActive,register,command,openPanels}),
    [subsets,saveSubset,removeSubset,categories,saveCategory,removeCategory,assigned,assign,views,removeSource,active,setActive,register,command,openPanels]);
}
export type DataSession=ReturnType<typeof useDataSession>;
export const DataSessionContext=createContext<DataSession|null>(null);
export const useSession=()=>useContext(DataSessionContext)!;
