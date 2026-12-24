import {useTranslation} from "../i18n";
import {createContext, useContext, useId, useLayoutEffect, useRef, useState} from 'react';
import {Button, HTMLSelect} from '@blueprintjs/core';

export type ChartSettingsHost = {id: string; title: string; element: HTMLDivElement};
export const RegisterChartSettings = createContext<((host: ChartSettingsHost) => () => void) | null>(null);

export function useChartSettingsHost(id: string, title: string, isChart: boolean) {
 const register = useContext(RegisterChartSettings);
 const [element] = useState(() => document.createElement('div'));
 useLayoutEffect(() => {
  if (isChart) return register?.({id, title, element});
 }, [register, id, title, element, isChart]);
 return element;
}

function SettingsSlot({host, visible}: {host: ChartSettingsHost; visible: boolean}) {
 const ref = useRef<HTMLDivElement>(null);
 useLayoutEffect(() => {
  ref.current?.appendChild(host.element);
  return () => host.element.remove();
 }, [host.element]);
 return <div ref={ref} hidden={!visible}/>;
}

export default function ChartInspector({hosts, collapsed, onToggle, activeId, width, onWidth}: {
 hosts: ChartSettingsHost[];
 collapsed: boolean;
 onToggle: () => void;
 activeId?:string;
 width?:number;
 onWidth?:(width:number)=>void;
}) {
 const t=useTranslation();
 const [selectedId, setSelectedId] = useState('');
 const [followActive,setFollowActive]=useState(false);
 const active=hosts.find(host=>host.id===activeId);
 const pinned=hosts.find(host=>host.id===selectedId);
 const selected=(followActive?active:pinned)??hosts[0];
 const drag=useRef<{x:number;width:number}|null>(null);
 const resize=(next:number)=>onWidth?.(Math.min(480,Math.max(220,next)));
 const bodyId = useId();
 return <aside className="dock-inspector" aria-label={t("Chart settings")}>
  {!collapsed&&width!==undefined&&<div className="dock-inspector-resize" role="separator" tabIndex={0} aria-label={t('Resize chart settings')} aria-orientation="vertical" aria-valuemin={220} aria-valuemax={480} aria-valuenow={width}
   onPointerDown={event=>{if(event.button!==0)return;drag.current={x:event.clientX,width};event.currentTarget.setPointerCapture(event.pointerId);}}
   onPointerMove={event=>{if(drag.current)resize(drag.current.width+drag.current.x-event.clientX);}} onLostPointerCapture={()=>{drag.current=null;}}
   onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();resize(width+(event.key==='ArrowLeft'?20:-20));}}}/>}
  <div className="dock-inspector-heading">
   {!collapsed && <strong>{t("Chart settings")}</strong>}
   {!collapsed&&selected&&<Button small minimal aria-pressed={!followActive} onClick={()=>{if(followActive)setSelectedId(selected.id);setFollowActive(!followActive);}}>{t(followActive?'Pin chart settings':'Follow active chart')}</Button>}
   <Button small minimal icon={collapsed ? 'panel-stats' : 'chevron-right'}
    aria-label={collapsed ? t("Restore chart settings") : t("Minimize chart settings")}
    title={collapsed ? t("Restore chart settings") : t("Minimize chart settings")}
    aria-expanded={!collapsed} aria-controls={bodyId} onClick={onToggle}/>
  </div>
  <div id={bodyId} className="dock-inspector-content" hidden={collapsed}>
   {selected ? <label className="dock-inspector-select">{t("Chart")}<HTMLSelect aria-label={t("Chart to configure")}
    value={selected.id} onChange={event => {setSelectedId(event.target.value);setFollowActive(false);}}
    options={hosts.map(host => ({value: host.id, label: host.title}))}/></label>
    : <p className="note">{t("Add a chart to configure it here.")}</p>}
   {hosts.map(host => <SettingsSlot key={host.id} host={host} visible={host.id === selected?.id}/>)}
  </div>
 </aside>;
}
