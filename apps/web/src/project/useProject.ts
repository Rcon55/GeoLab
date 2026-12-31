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
  /** Content of the last written or opened file. Absent until the first save succeeds. */
  saved?: string;
};

/** What a file stores. The active tab is left out: switching tabs is not a change worth saving. */
const content = ({source, workspace}: Pick<ActiveProject, 'source' | 'workspace'>) =>
  JSON.stringify([source.columns, source.observationMapping ?? null, workspace.panels, workspace.height]);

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
export function useProject(activation: (active: boolean) => void) {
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

  useEffect(loadEngine, []);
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

  async function commit(file: StudioProject, data = file, stored = true): Promise<ActiveProject> {
    reportStage('Restoring workspace…');
    if (data.source.kind !== 'local') throw new Error('A project source could not be initialized.');
    const workspace = readWorkspace(file.workspace, data.source);
    const selected = workspace.panels.find(panel => panel.id === workspace.active);
    const initial = selected ? {panel:selected, source:data.source, result:await queryPanel(data, data.source, selected)} : undefined;
    operation.current?.signal.throwIfAborted();
    const next: ActiveProject = {file, data, source: data.source, workspace, initial};
    if (stored) next.saved = content(next);
    setActive(next);
    activation(true);
    if (active) await releaseStorage(active);
    return next;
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
  const confirmDiscard = () => !hasSessionSettings || window.confirm(t('Additional table settings will be discarded. Continue?'));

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

  async function create({table, release}: ProjectInput, signal: AbortSignal) {
    const ref = release && {kind:'public' as const, datasetId:release.release.dataset_id, version:release.release.version};
    const candidate = await StudioProject.create(table, ref, {signal,progress:reportStage});
    let data = candidate;
    try {
      if (!table && release) data = await projectReleaseView(release,{signal,progress:reportStage});
      return await commit(candidate, data, false);
    } catch (error) {
      if (candidate !== data) await data.storage.dispose();
      await candidate.storage.dispose();
      throw error;
    }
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

  /** Writes the open project. Without one, creates it from the dataset once the user has chosen a file. */
  function save(input: ProjectInput) {
    void perform('Saving project…', async signal => {
      // Browsers show the save dialog only right after a click, so it comes before the longer work.
      const destination = await chooseSaveTarget('project.geolab.duckdb', 'application/octet-stream',
        [{description: t('GeoLab project file'), accept: {'application/octet-stream': ['.duckdb']}}]);
      signal.throwIfAborted();
      const project = active ?? await create(input, signal);
      reportStage('Writing project data…');
      await project.file.save(project.workspace);
      await project.file.storage.export(destination, signal, reportStage);
      setActive(value => value?.file === project.file ? {...value, saved: content(project)} : value);
      setMessage(destination.kind === 'file' ? 'Project saved.' : 'Project file is ready. Check your browser downloads.');
    });
  }

  const sessionOnly = (kind: ProjectPanel['kind']) => !!active?.workspace.panels.some(panel => panel.kind === kind && sessionTables[panel.id]);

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
    unsaved: !!active && active.saved !== content(active),
    /** Panel settings of the open project that its file does not keep. */
    omitted: {crossplot: sessionOnly('crossplot'), table: sessionOnly('table')},
    loadEngine, open, loadPinned, save, close, applyMapping, change, onSessionSettings,
    cancel: () => operation.current?.abort(),
  };
}
export type ProjectState = ReturnType<typeof useProject>;
