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

export default function ChartInspector({hosts, collapsed, onToggle}: {
 hosts: ChartSettingsHost[];
 collapsed: boolean;
 onToggle: () => void;
}) {
 const t=useTranslation();
 const [selectedId, setSelectedId] = useState('');
 const selected = hosts.find(host => host.id === selectedId) ?? hosts[0];
 const bodyId = useId();
 return <aside className="dock-inspector" aria-label={t("Chart settings")}>
  <div className="dock-inspector-heading">
   {!collapsed && <strong>{t("Chart settings")}</strong>}
   <Button small minimal icon={collapsed ? 'panel-stats' : 'chevron-right'}
    aria-label={collapsed ? t("Restore chart settings") : t("Minimize chart settings")}
    title={collapsed ? t("Restore chart settings") : t("Minimize chart settings")}
    aria-expanded={!collapsed} aria-controls={bodyId} onClick={onToggle}/>
  </div>
  <div id={bodyId} className="dock-inspector-content" hidden={collapsed}>
   {selected ? <label className="dock-inspector-select">{t("Chart")}<HTMLSelect aria-label={t("Chart to configure")}
    value={selected.id} onChange={event => setSelectedId(event.target.value)}
    options={hosts.map(host => ({value: host.id, label: host.title}))}/></label>
    : <p className="note">{t("Add a chart to configure it here.")}</p>}
   {hosts.map(host => <SettingsSlot key={host.id} host={host} visible={host.id === selected?.id}/>)}
  </div>
 </aside>;
}
