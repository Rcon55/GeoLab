import {createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState} from 'react';
import ChartInspector,{RegisterChartSettings,useChartSettingsHost,type ChartSettingsHost} from '../workspace/ChartInspector';
import {AxisLinks} from '../workspace/AxisLinks';
import type {CSSProperties} from 'react';
import {Button, Menu, MenuItem, Popover} from '@blueprintjs/core';
import {DockviewReact, themeDark, themeLight} from 'dockview-react';
import type {DockviewApi, DockviewReadyEvent, IDockviewPanelHeaderProps, IDockviewPanelProps} from 'dockview-react';
import {useTranslation} from '../i18n';
import {newPanel, panelKinds} from './contract';
import type {LocalProjectSource, PanelKind, PanelSettings, ProjectPanel as Definition, ProjectWorkspace} from './contract';
import type {StudioProject} from './database';
import {ProjectPanel} from './ProjectPanel';
import type {PanelResult} from './ProjectPanel';

const titles: Record<PanelKind, string> = {
  crossplot: 'Crossplot', histogram: 'Histogram', table: 'Table', curve: 'Curve plot',
};

type DockContextValue = {
  project: StudioProject; source: LocalProjectSource; workspace: ProjectWorkspace; suspended: boolean;
  add: (kind: PanelKind) => void; update: (id: string, settings: PanelSettings) => void;
  selected: ReadonlySet<string>; toggle: (ids: string[]) => void; select:(ids:string[])=>void;
  initial?: {panel: Definition; source: LocalProjectSource; result: PanelResult};
  sessionSettings:(id:string,dirty:boolean)=>void;
};
const ProjectContext = createContext<DockContextValue | null>(null);

const projectChartSections=['Data','Axes','Layers','Appearance','Links'] as const;
function Panel({api}: IDockviewPanelProps) {
  const t=useTranslation();
  const state = useContext(ProjectContext)!;
  const panel = state.workspace.panels.find(item => item.id === api.id);
  const target=useChartSettingsHost(api.id,panel?t(titles[panel.kind]):api.id,!!panel&&panel.kind!=='table',panel?.kind==='crossplot'?projectChartSections:undefined);
  const settings=useCallback((dirty:boolean)=>state.sessionSettings(api.id,dirty),[state.sessionSettings,api.id]);
  return panel && <ProjectPanel project={state.project} source={state.source} panel={panel}
    update={settings => state.update(panel.id, settings)} onSessionSettings={settings} selected={state.selected}
    settingsTarget={target} toggle={state.toggle} select={state.select} inactive={state.workspace.active !== panel.id} suspended={state.suspended || state.workspace.active !== panel.id}
    initialResult={state.initial?.panel === panel && state.initial.source === state.source ? state.initial.result : undefined}/>;
}
const components = {project: Panel};

function Tab({api}: IDockviewPanelHeaderProps) {
  const t = useTranslation();
  const state = useContext(ProjectContext)!;
  const panel = state.workspace.panels.find(item => item.id === api.id);
  if (!panel) return null;
  const label = t(titles[panel.kind]);
  return <div className="dock-tab" data-project-panel-id={api.id}>
    <span>{label}</span>
    <Button icon="cross" minimal small disabled={state.suspended} aria-label={t('Close ') + label}
      onPointerDown={event => event.stopPropagation()} onClick={event => {event.stopPropagation(); api.close();}}/>
  </div>;
}

function AddPanel() {
  const t = useTranslation();
  const state = useContext(ProjectContext)!;
  return <Popover placement="bottom-end" content={<Menu aria-label={t('Panel types')}>
    {panelKinds.map(kind => <MenuItem key={kind} text={t(titles[kind])}
      disabled={kind === 'curve' && !state.source.observations} onClick={() => state.add(kind)}/>)}
  </Menu>}>
    <Button icon="plus" minimal small aria-label={t('Add tab')} disabled={state.suspended || state.workspace.panels.length >= 12}/>
  </Popover>;
}

export default function ProjectDock({project, source, workspace, change, suspended, initial, onSessionSettings}: {
  project: StudioProject; source: LocalProjectSource; workspace: ProjectWorkspace;
  change: (update: (value: ProjectWorkspace) => ProjectWorkspace) => void; suspended: boolean;
  initial?: DockContextValue['initial'];
  onSessionSettings?:(id:string,dirty:boolean)=>void;
}) {
  const t = useTranslation();
  const sessionSettings=useCallback((id:string,dirty:boolean)=>onSessionSettings?.(id,dirty),[onSessionSettings]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const api = useRef<DockviewApi | null>(null);
  const layout = useRef<HTMLDivElement>(null);
  const drag = useRef<{y: number; height: number} | null>(null);
  const subscriptions = useRef<{dispose(): void}[]>([]);
  const wantedActive = useRef(workspace.active);
  const [hosts,setHosts]=useState<ChartSettingsHost[]>([]);
  const [collapsed,setCollapsed]=useState(true);
  const [width,setWidth]=useState(270);
  const register=useCallback((host:ChartSettingsHost)=>{
    setHosts(previous=>[...previous.filter(item=>item.id!==host.id),host]);
    return ()=>setHosts(previous=>previous.filter(item=>item!==host));
  },[]);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setDark(root.dataset.theme === 'dark'));
    observer.observe(root, {attributes: true, attributeFilter: ['data-theme']});
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => subscriptions.current.forEach(item => item.dispose()), []);

  const add = (kind: PanelKind) => {
    if (workspace.panels.length >= 12 || (kind === 'curve' && !source.observations)) return;
    const panel = newPanel(kind);
    if (source.columns.length === 1) panel.settings.y = 0;
    wantedActive.current = panel.id;
    change(value => ({...value, panels: [...value.panels, panel], active: panel.id}));
  };

  function syncPanels(dock: DockviewApi) {
    for (const panel of workspace.panels) {
      if (dock.getPanel(panel.id)) continue;
      const group = dock.groups[0];
      dock.addPanel({id: panel.id, component: 'project', title: t(titles[panel.kind]),
        ...(group ? {position: {referenceGroup: group.id, direction: 'within'}} : {}),
        renderer: panel.kind==='table'||panel.kind==='crossplot'?'always':'onlyWhenVisible',
      });
    }
    if (wantedActive.current) dock.getPanel(wantedActive.current)?.api.setActive();
    wantedActive.current = null;
  }

  const ready = ({api: dock}: DockviewReadyEvent) => {
    api.current = dock;
    syncPanels(dock);
    subscriptions.current.push(dock.onDidActivePanelChange(({panel}) => {
      change(value => ({...value, active: panel?.id ?? null}));
    }), dock.onDidRemovePanel(panel => {
      change(value => {
        const panels = value.panels.filter(item => item.id !== panel.id);
        const active = dock.activePanel?.id;
        return {...value, panels, active: panels.some(item => item.id === active) ? active! : panels[0]?.id ?? null};
      });
    }));
  };

  useLayoutEffect(() => {if (api.current) syncPanels(api.current);}, [workspace.panels]);
  const update = useCallback((id: string, settings: PanelSettings) => change(value => ({
    ...value, panels: value.panels.map(panel => panel.id === id ? {...panel, settings} : panel),
  })), [change]);
  const toggle = useCallback((ids: string[]) => setSelected(previous => {
    const next = new Set(previous);
    const remove = ids.every(id => next.has(id));
    for (const id of ids) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    return next;
  }), []);
  const select = useCallback((ids:string[])=>setSelected(new Set(ids)),[]);
  const resize = (height: number | null) => change(value => ({
    ...value, height: height === null ? null : Math.min(2200, Math.max(380, Math.round(height))),
  }));

  return <ProjectContext.Provider value={{project, source, workspace, suspended, add, update, selected, toggle, select, initial,sessionSettings}}>
    <div className="dock-workspace" data-testid="project-dock">
      <AxisLinks><RegisterChartSettings.Provider value={register}>
      <div className={'dock-workspace-grid'+(collapsed?' dock-inspector-collapsed':'')}
        style={{'--inspector-width':width+'px','--dock-height':workspace.height?workspace.height+'px':undefined} as CSSProperties}>
      <div ref={layout} className="dock-layout" style={{'--dock-height': workspace.height ? workspace.height + 'px' : undefined} as CSSProperties}>
        <DockviewReact components={components} defaultTabComponent={Tab} rightHeaderActionsComponent={AddPanel}
          watermarkComponent={AddPanel} onReady={ready} theme={dark ? themeDark : themeLight} disableDnd disableFloatingGroups/>
      </div>
      <ChartInspector initialFollow hosts={hosts} activeId={workspace.active??undefined} collapsed={collapsed}
        width={width} onWidth={setWidth} onToggle={()=>setCollapsed(value=>!value)}/>
      </div></RegisterChartSettings.Provider></AxisLinks>
      <div className="dock-resize-handle" role="separator" tabIndex={0} aria-orientation="horizontal"
        aria-label={t('Resize workspace vertically')} aria-valuemin={380} aria-valuemax={2200}
        aria-valuenow={workspace.height ?? layout.current?.offsetHeight ?? 540}
        onPointerDown={event => {
          if (event.button !== 0 || !layout.current) return;
          drag.current = {y: event.clientY, height: layout.current.offsetHeight};
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerMove={event => {
          const start = drag.current;
          if (start) resize(start.height + event.clientY - start.y);
        }} onLostPointerCapture={() => {drag.current = null;}} onDoubleClick={() => resize(null)}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          resize((layout.current?.offsetHeight ?? 540) + (event.key === 'ArrowDown' ? 40 : -40));
        }}/>
    </div>
  </ProjectContext.Provider>;
}
