import {useCallback, useEffect, useRef, useState} from 'react';
import type {TableSource} from '../explorerData';
import type {PublicSource} from '../publicData';
import {useTranslation} from '../i18n';
import {readWorkspace, withMappedAxes} from './contract';
import type {LocalProjectSource, ProjectPanel, ProjectWorkspace} from './contract';
import {StudioProject} from './database';
import {queryPanel} from './ProjectPanel';
import type {PanelResult} from './ProjectPanel';
import {projectReleaseView, resolveProjectRelease} from './publicProject';
import {chooseSaveTarget, removeExpiredDownloads} from '../adapters/browserFiles';
import {prepareProjectRuntime} from '../adapters/project/storage';
import type {ProjectStage} from '../adapters/project/storage';

export type ActiveProject = {
  file: StudioProject;
  data: StudioProject;
  source: LocalProjectSource;
  workspace: ProjectWorkspace;
  initial?: {panel: ProjectPanel; source: LocalProjectSource; result: PanelResult};
};

function readError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'AbortError') return '';
    if (error.name === 'QuotaExceededError') return 'There is not enough browser storage for this project.';
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'Browser denied access to project storage or the selected file.';
    if (error.name === 'UnknownError') return 'The browser could not use local project storage. Private windows can block it. Open Studio in a regular window.';
  }
  return error instanceof Error ? error.message : String(error);
}

/** The dataset a new project is made from: a local table or a published release. */
export type ProjectInput = {table?: TableSource; release?: PublicSource};

/** Holds the open file project and its commands. Lives above the pages, so any of them can use it. */
export function useProject({enabled, activation}: {enabled: boolean; activation: (active: boolean) => void}) {
  const t = useTranslation();
  const operation = useRef<AbortController | null>(null);
  const [runtime, setRuntime] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [sessionTables,setSessionTables]=useState<Record<string,boolean>>({});
  const onSessionSettings=useCallback((id:string,dirty:boolean)=>setSessionTables(previous=>previous[id]===dirty?previous:{...previous,[id]:dirty}),[]);
  const [active, setActive] = useState<ActiveProject>();
  const [pending, setPending] = useState<StudioProject>();
  const [busy, setBusy] = useState('');
  const [stage,setStage] = useState<ProjectStage>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const preparing = useRef(false);
  const phaseStart = useRef<{stage:ProjectStage;at:number}|undefined>(undefined);
  const storageAvailable = typeof navigator.storage?.getDirectory === 'function';

  function loadEngine() {
    if(preparing.current)return;
    preparing.current=true;
    setRuntime('loading');
    void prepareProjectRuntime().then(() => setRuntime('ready'), () => setRuntime('error')).finally(()=>{preparing.current=false;});
  }

  useEffect(() => {if (enabled && runtime === 'idle') loadEngine();}, [enabled, runtime]);
  useEffect(() => {if (storageAvailable) void removeExpiredDownloads().catch(() => {});}, [storageAvailable]);

  const file = active?.file;
  const change = useCallback((update: (value: ProjectWorkspace) => ProjectWorkspace) => setActive(value =>
    value && value.file === file ? {...value, workspace: update(value.workspace)} : value), [file]);

  async function releaseStorage(value: ActiveProject) {
    const storages = new Set([value.data.storage, value.file.storage]);
    await Promise.allSettled([...storages].map(storage => storage.dispose()));
  }

  function reportStage(next?:ProjectStage) {
    const now=performance.now();
    const previous=phaseStart.current;
    if(previous)performance.measure('geolab.project.phase.'+previous.stage,{start:previous.at,end:now});
    phaseStart.current=next?{stage:next,at:now}:undefined;
    setStage(next);
  }

  async function commit(file: StudioProject, data = file) {
    reportStage('Restoring workspace…');
    if (data.source.kind !== 'local') throw new Error('A project source could not be initialized.');
    const workspace = readWorkspace(file.workspace, data.source);
    const selected = workspace.panels.find(panel => panel.id === workspace.active);
    const initial = selected ? {panel:selected, source:data.source, result:await queryPanel(data, data.source, selected)} : undefined;
    operation.current?.signal.throwIfAborted();
    setActive({file, data, source: data.source, workspace, initial});
    activation(true);
    if (active) await releaseStorage(active);
  }

  async function perform(label: string, action: (signal: AbortSignal) => Promise<void>) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setError('');
    setMessage('');
    setBusy(label);
    reportStage();
    const start=performance.now();
    try {
      await action(controller.signal);
    } catch (error) {
      const reason=readError(error);
      if(reason)setError(reason);
      else setMessage('Project operation cancelled.');
    } finally {
      performance.measure('geolab.project.operation', {start,end:performance.now()});
      operation.current = null;
      setBusy('');
      reportStage();
    }
  }

  const hasSessionSettings=!!active?.workspace.panels.some(panel=>sessionTables[panel.id]);
  useEffect(()=>{if(!hasSessionSettings)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[hasSessionSettings]);
  function open(file: File) {
    if(!confirmDiscard())return;
    void perform('Opening project…', async signal => {
      if (pending) {
        setPending(undefined);
        await pending.storage.dispose();
      }
      const candidate = await StudioProject.open(file, signal, reportStage);
      if (candidate.source.kind === 'public') {
        setPending(candidate);
        return;
      }
      try {await commit(candidate);} catch (error) {
        await candidate.storage.dispose();
        throw error;
      }
    });
  }

  function create({table, release}: ProjectInput) {
    void perform('Creating project…', async signal => {
      const ref = release && {kind:'public' as const, datasetId:release.release.dataset_id, version:release.release.version};
      const candidate = await StudioProject.create(table, ref, {signal,progress:reportStage});
      let data = candidate;
      try {
        if (!table && release) data = await projectReleaseView(release,{signal,progress:reportStage});
        await commit(candidate, data);
      } catch (error) {
        if (candidate !== data) await data.storage.dispose();
        await candidate.storage.dispose();
        throw error;
      }
    });
  }

  function loadPinned(file: StudioProject) {
    if (file.source.kind !== 'public') return;
    const ref = file.source;
    void perform('Opening project…', async signal => {
      let data: StudioProject | undefined;
      try {
        data = await projectReleaseView(await resolveProjectRelease(ref),{signal,progress:reportStage});
        await commit(file, data);
        setPending(undefined);
      } catch (error) {
        if (data) await data.storage.dispose();
        const reason = readError(error);
        if (!reason) throw error;
        throw new Error(ref.datasetId + ' · ' + ref.version + ' — ' + t(reason));
      }
    });
  }

  function exportProject(value: ActiveProject) {
    const crossplotDirty=value.workspace.panels.some(panel=>panel.kind==='crossplot'&&sessionTables[panel.id]);
    const tableDirty=value.workspace.panels.some(panel=>panel.kind==='table'&&sessionTables[panel.id]);
    if(crossplotDirty&&!window.confirm(t('The v1 file keeps crossplot fields and pairing. Scales, selection controls and distributions are session-only. Continue?')))return;
    if(tableDirty&&!window.confirm(t('The v1 file stores the original range and page. Additional table settings are session-only. Continue?')))return;
    void perform('Exporting project…', async signal => {
      const destination = await chooseSaveTarget('project.geolab.duckdb', 'application/octet-stream',
        [{description: t('GeoLab project file'), accept: {'application/octet-stream': ['.duckdb']}}]);
      signal.throwIfAborted();
      reportStage('Writing project data…');
      await value.file.save(value.workspace);
      await value.file.storage.export(destination, signal, reportStage);
      setMessage(destination.kind === 'file' ? 'Project exported.' : 'Project file is ready. Check your browser downloads.');
    });
  }

  const confirmDiscard = () => !hasSessionSettings || window.confirm(t('Additional table settings will be discarded. Continue?'));

  function close() {
    if (!active || !confirmDiscard()) return;
    void perform('Closing project…', async () => {
      setActive(undefined);
      activation(false);
      await releaseStorage(active);
    });
  }

  function applyMapping(mapping: (project: StudioProject) => Promise<void>) {
    if (!active) return;
    void perform('Updating analytical fields…', async () => {
      await mapping(active.file);
      const source = active.file.source;
      if (source.kind === 'local') setActive(value => value && {...value, source, workspace: withMappedAxes(value.workspace, source)});
    });
  }

  return {
    active, pending, busy, stage, message, error, runtime, storageAvailable,
    ready: runtime === 'ready' && storageAvailable && !busy,
    loadEngine, open, create, loadPinned, exportProject, close, applyMapping, change, onSessionSettings,
    cancel: () => operation.current?.abort(),
  };
}
export type ProjectState = ReturnType<typeof useProject>;
