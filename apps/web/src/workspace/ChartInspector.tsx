import {useTranslation} from "../i18n";
import {createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {Button} from '@blueprintjs/core';

const sections=['Data','Axes','Layers','Appearance','Links'] as const;
type Section=typeof sections[number];
type ChartSettingsHost = {id: string; title: string; element: HTMLDivElement; sections:readonly Section[]};
const noSections:readonly Section[]=[];
const limitWidth=(width:number)=>Math.min(480,Math.max(220,Math.round(width)));

type Settings={
 scope:string;hosts:readonly ChartSettingsHost[];register:(host:ChartSettingsHost)=>()=>void;
 open:ReadonlySet<string>;setOpen:(id:string,open:boolean)=>void;
 width:number;setWidth:(width:number)=>void;
};
const SettingsContext=createContext<Settings|null>(null);

/** Keeps which charts have their settings open. The width is common to the charts of one work area. */
export function ChartSettingsProvider({children}:{children:ReactNode}){
 const scope=useId();
 const [hosts,setHosts]=useState<readonly ChartSettingsHost[]>([]);
 const [open,setOpenIds]=useState<ReadonlySet<string>>(()=>new Set());
 const [width,changeWidth]=useState(280);
 const register=useCallback((host:ChartSettingsHost)=>{
  setHosts(previous=>[...previous.filter(item=>item.id!==host.id),host]);
  return ()=>setHosts(previous=>previous.filter(item=>item!==host));
 },[]);
 const setOpen=useCallback((id:string,next:boolean)=>setOpenIds(previous=>{
  const ids=new Set(previous);
  if(next)ids.add(id);else ids.delete(id);
  return ids;
 }),[]);
 const value=useMemo(()=>({scope,hosts,register,open,setOpen,width,setWidth:(next:number)=>changeWidth(limitWidth(next))}),[scope,hosts,register,open,setOpen,width]);
 return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

/** Gives a chart an element for its settings. The chart draws them there, and its tab shows the element. */
export function useChartSettingsHost(id: string, title: string, isChart: boolean, available:readonly Section[]=noSections) {
 const register = useContext(SettingsContext)?.register;
 const [element] = useState(() => document.createElement('div'));
 useLayoutEffect(() => {
  if (isChart) return register?.({id, title, element,sections:available});
 }, [register, id, title, element, isChart,available]);
 return element;
}

const buttonId=(settings:Settings,id:string)=>settings.scope+'button'+id;
const blockId=(settings:Settings,id:string)=>settings.scope+'settings'+id;

export function ChartSettingsButton({id}:{id:string}){
 const t=useTranslation();
 const settings=useContext(SettingsContext);
 if(!settings)return null;
 const open=settings.open.has(id);
 return <Button small className="chart-settings-button" icon="cog" id={buttonId(settings,id)} active={open} aria-expanded={open}
  aria-controls={blockId(settings,id)} onClick={()=>settings.setOpen(id,!open)}>{t('Chart settings')}</Button>;
}

/** The settings of one chart, next to it in the same tab. */
export function ChartSettingsBlock({id}:{id:string}){
 const t=useTranslation();
 const settings=useContext(SettingsContext)!;
 const host=settings.hosts.find(item=>item.id===id);
 const open=settings.open.has(id);
 const block=useRef<HTMLElement>(null),body=useRef<HTMLDivElement>(null);
 const [section,setSection]=useState<Section|'All'>('All');
 const current=section!=='All'&&host?.sections.includes(section)?section:'All';
 const drag=useRef<{x:number;width:number}|null>(null);
 const {width,setWidth}=settings;
 const element=host?.element;
 useLayoutEffect(()=>{
  if(!element)return;
  body.current?.appendChild(element);
  return ()=>element.remove();
 },[element]);
 const close=()=>{
  settings.setOpen(id,false);
  document.getElementById(buttonId(settings,id))?.focus();
 };
 const latestClose=useRef(close);
 latestClose.current=close;
 // The controls belong to the chart, so their React events do not pass through this block.
 useEffect(()=>{
  const node=block.current;
  if(!node||!open)return;
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||event.defaultPrevented)return;
   event.preventDefault();event.stopPropagation();latestClose.current();
  };
  node.addEventListener('keydown',escape);
  return ()=>node.removeEventListener('keydown',escape);
 },[open]);
 return <aside ref={block} id={blockId(settings,id)} className="chart-settings" aria-label={t('Chart settings')} hidden={!open} style={{'--settings-width':width+'px'} as CSSProperties}>
  <div className="chart-settings-resize" role="separator" tabIndex={0} aria-label={t('Resize chart settings')} aria-orientation="vertical" aria-valuemin={220} aria-valuemax={480} aria-valuenow={width}
   onPointerDown={event=>{if(event.button!==0)return;drag.current={x:event.clientX,width};event.currentTarget.setPointerCapture(event.pointerId);}}
   onPointerMove={event=>{if(drag.current)setWidth(drag.current.width+drag.current.x-event.clientX);}} onLostPointerCapture={()=>{drag.current=null;}}
   onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();setWidth(width+(event.key==='ArrowLeft'?20:-20));}}}/>
  <div className="chart-settings-heading"><strong>{t('Chart settings')}</strong>
   <Button small minimal icon="cross" aria-label={t('Close chart settings')} title={t('Close chart settings')} onClick={close}/></div>
  {!!host?.sections.length&&<div className="chart-settings-tabs" role="tablist" aria-label={t('Settings sections')}>
   {(['All',...host.sections] as const).map((tab,index,list)=><Button key={tab} role="tab" small minimal
    aria-selected={current===tab} tabIndex={current===tab?0:-1}
    onClick={()=>setSection(tab)} onKeyDown={event=>{
     if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
     event.preventDefault();
     const next=(index+(event.key==='ArrowRight'?1:list.length-1))%list.length;
     setSection(list[next]);(event.currentTarget.parentElement?.children[next] as HTMLElement|undefined)?.focus();
    }}>{t(tab)}</Button>)}
  </div>}
  <div className="chart-settings-content" data-inspector-tab={current} ref={body}/>
 </aside>;
}
