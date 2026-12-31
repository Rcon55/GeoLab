import {useCallback, useEffect, useRef, useState} from 'react';
import type {RefObject} from 'react';
import {useTranslation} from '../i18n';
import {loadPublicDataset} from '../publicData';
import type {PublicSource} from '../publicData';
import {readWorkspace, withMappedAxes} from './contract';
import type {LocalProjectSource, ProjectPanel, ProjectWorkspace} from './contract';
import {StudioProject} from './database';
import {queryPanel} from './ProjectPanel';
import type {PanelResult} from './ProjectPanel';
import {projectReleaseView, readPinnedRelease, resolveProjectRelease} from './publicProject';
import {emptySession, readSession, releasesOf, writeSession} from './snapshot';
import type {SessionContent, SessionSnapshot} from './snapshot';
import type {SessionRelease} from '../../../../src/geolab/project_io/session';
import {chooseSaveTarget, fileTarget, removeExpiredDownloads} from '../adapters/browserFiles';
import type {SaveTarget} from '../adapters/browserFiles';
import {BrowserProjectFile} from '../adapters/project/database';
import {readSessionFile, writeSessionFile} from '../adapters/project/session';
import {prepareProjectRuntime} from '../adapters/project/storage';
import type {ProjectStage} from '../adapters/project/storage';

/** The previous project window with a version 1 file. */
export type ActiveProject = {
  file: StudioProject;
  data: StudioProject;
  source: LocalProjectSource;
  workspace: ProjectWorkspace;
  initial?: {panel: ProjectPanel; source: LocalProjectSource; result: PanelResult};
  /** Content of the last written or opened file. */
  saved: string;
};
/** What the open session gives to the project commands. */
export type SessionHost = {
  unsaved: boolean;
  /** The session as it is now. `saved` marks this state, and later changes stay unsaved. */
  capture: () => {session: SessionSnapshot; saved: () => void};
  /** A version 1 project was opened or closed. */
  activate: (active: boolean) => void;
};
type ProjectFile = {name: string; handle?: FileSystemFileHandle; modified?: number};
/** A project that names published releases waits for the user to load them. */
type WaitingProject = {content: SessionContent; name: string; releases: SessionRelease[]; loaded: ReadonlyMap<string, PublicSource>; failed: ReadonlyMap<string, string>};

const extension = '.geolab.duckdb';
const projectName = (file: string) => file.replace(/(\.geolab)?\.duckdb$/i, '') || file;
const cancelled = () => new DOMException('Cancelled', 'AbortError');

/** What a version 1 file stores. The active tab is left out: switching tabs is not a change worth saving. */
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

/** Opens and saves projects. Lives above the session, so replacing the session keeps its messages. */
export function useProject(host: RefObject<SessionHost | null>, replace: (session: SessionSnapshot) => void) {
  const t = useTranslation();
  const operation = useRef<AbortController | null>(null);
  const [runtime, setRuntime] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [sessionTables,setSessionTables]=useState<Record<string,boolean>>({});
  const onSessionSettings=useCallback((id:string,dirty:boolean)=>setSessionTables(previous=>previous[id]===dirty?previous:{...previous,[id]:dirty}),[]);
  const [active, setActive] = useState<ActiveProject>();
  const [pending, setPending] = useState<StudioProject>();
  /** File of the session. Absent until the first save. */
  const [target, setTarget] = useState<ProjectFile>();
  const [waiting, setWaiting] = useState<WaitingProject>();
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

  const unsaved = !!active && active.saved !== content(active);
  const hasSessionSettings=!!active?.workspace.panels.some(panel=>sessionTables[panel.id]);
  const activeUnsaved = unsaved || hasSessionSettings;
  useEffect(()=>{if(!activeUnsaved)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[activeUnsaved]);
  const confirmDiscard = () => !activeUnsaved || window.confirm(t('The project has changes that are not saved. They will be lost. Continue?'));
  const confirmReplace = () => !host.current?.unsaved && !activeUnsaved || window.confirm(t('The project has changes that are not saved. They will be lost. Continue?'));

  async function commit(file: StudioProject, data = file) {
    reportStage('Restoring workspace…');
    if (data.source.kind !== 'local') throw new Error('A project source could not be initialized.');
    const workspace = readWorkspace(file.workspace, data.source);
    const selected = workspace.panels.find(panel => panel.id === workspace.active);
    const initial = selected ? {panel:selected, source:data.source, result:await queryPanel(data, data.source, selected)} : undefined;
    operation.current?.signal.throwIfAborted();
    const next = {file, data, source: data.source, workspace, initial};
    setActive({...next, saved: content(next)});
    host.current?.activate(true);
    if (active) await releaseStorage(active);
  }

  /** Nothing of the open work changes before the whole project is ready. */
  async function commitSession(content: SessionContent, name: string, releases: ReadonlyMap<string, PublicSource>, signal: AbortSignal) {
    reportStage('Restoring workspace…');
    const session = readSession(content, releases);
    signal.throwIfAborted();
    if (!confirmReplace()) throw cancelled();
    setWaiting(undefined);
    setTarget({name});
    await leave();
    replace(session);
  }
  async function leave() {
    setActive(undefined);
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

  function open(file: File) {
    void perform('Opening project…', async signal => {
      setWaiting(undefined);
      if (pending) {
        setPending(undefined);
        await pending.storage.dispose();
      }
      const {storage, version} = await BrowserProjectFile.stage(file, {signal, progress: reportStage});
      if (version === 1) return openFile(await StudioProject.open(storage, signal, reportStage));
      let content: SessionContent;
      try {content = await readSessionFile(storage, signal);} finally {await storage.dispose();}
      const name = projectName(file.name), releases = releasesOf(content);
      if (!releases.length) return commitSession(content, name, new Map(), signal);
      // A damaged file is refused before anything is asked or loaded.
      readSession(content, new Map());
      setWaiting({content, name, releases, loaded: new Map(), failed: new Map()});
    });
  }

  async function openFile(candidate: StudioProject) {
    try {
      if (!confirmDiscard()) throw cancelled();
      if (candidate.source.kind === 'public') setPending(candidate);
      else await commit(candidate);
    } catch (error) {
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

  /** Loads the published datasets of the waiting project. It opens when every one is there. */
  function loadReleases() {
    if (!waiting) return;
    void perform('Opening project…', async signal => {
      reportStage('Loading published datasets…');
      const loaded = new Map(waiting.loaded), failed = new Map<string, string>();
      for (const source of host.current?.capture().session.publicDatasets ?? []) loaded.set(source.id, source);
      for (const release of waiting.releases) {
        if (loaded.has(release.id)) continue;
        try {loaded.set(release.id, await loadPublicDataset(await readPinnedRelease(release)));}
        catch (error) {failed.set(release.id, readError(error));}
        signal.throwIfAborted();
      }
      if (failed.size) setWaiting({...waiting, loaded, failed});
      else await commitSession(waiting.content, waiting.name, loaded, signal);
    });
  }
  /** Releases that did not load stay named in the project. */
  function openWithout() {
    if (waiting) void perform('Opening project…', signal => commitSession(waiting.content, waiting.name, waiting.loaded, signal));
  }

  const choose = (name: string) => chooseSaveTarget(name + extension, 'application/octet-stream',
    [{description: t('GeoLab project file'), accept: {'application/octet-stream': ['.duckdb']}}]);
  const report = (destination: SaveTarget) => setMessage(destination.kind === 'file' ? 'Project saved.' : 'Project file is ready. Check your browser downloads.');

  /** Writes the open version 1 project. */
  function saveActive() {
    if (!active) return;
    void perform('Saving project…', async signal => {
      const destination = await choose('project');
      signal.throwIfAborted();
      reportStage('Writing project data…');
      await active.file.save(active.workspace);
      await active.file.storage.export(destination, signal, reportStage);
      setActive(value => value?.file === active.file ? {...value, saved: content(active)} : value);
      report(destination);
    });
  }

  /** The file of the last save. Undefined when it is gone and has to be chosen again. */
  async function knownFile() {
    const handle = target?.handle as FileSystemFileHandle & {requestPermission?: (options: {mode: 'readwrite'}) => Promise<PermissionState>} | undefined;
    if (!handle) return;
    let current: File;
    try {current = await handle.getFile();}
    catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return;
      throw error;
    }
    if (current.lastModified !== target!.modified &&
        !window.confirm(t('The project file was changed by another program. Replace it with this project?'))) throw cancelled();
    if (await handle.requestPermission?.({mode: 'readwrite'}) === 'denied') throw new DOMException('', 'NotAllowedError');
    return fileTarget(handle);
  }

  /** Writes the session to its file, or asks for a new one. */
  function saveSession(as = false) {
    void perform('Saving project…', async signal => {
      // Browsers show the save dialog only right after a click, so it comes before the longer work.
      const destination = !as && await knownFile() || await choose(target?.name ?? t('project'));
      signal.throwIfAborted();
      const {session, saved} = host.current!.capture();
      const storage = await writeSessionFile(writeSession(session), {signal, progress: reportStage});
      try {await storage.export(destination, signal, reportStage, false);}
      finally {await storage.dispose();}
      const {handle} = destination;
      setTarget(handle ? {name: projectName(handle.name), handle, modified: (await handle.getFile()).lastModified} : {name: target?.name ?? t('project')});
      saved();
      report(destination);
    });
  }

  function createNew() {
    if (!confirmReplace()) return;
    void perform('Closing project…', async () => {
      setTarget(undefined);
      setWaiting(undefined);
      await leave();
      replace(emptySession);
    });
  }

  const sessionOnly = (kind: ProjectPanel['kind']) => !!active?.workspace.panels.some(panel => panel.kind === kind && sessionTables[panel.id]);

  function close() {
    if (!active || !confirmDiscard()) return;
    void perform('Closing project…', async () => {
      setActive(undefined);
      host.current?.activate(false);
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
    active, pending, busy, stage, message, error, runtime, storageAvailable, waiting, unsaved,
    /** Name of the session file. */
    name: target?.name, writable: !!target?.handle,
    ready: runtime === 'ready' && storageAvailable && !busy,
    /** Panel settings of the open version 1 project that its file does not keep. */
    omitted: {crossplot: sessionOnly('crossplot'), table: sessionOnly('table')},
    loadEngine, open, loadPinned, loadReleases, openWithout, dismiss: () => setWaiting(undefined), saveActive, saveSession, createNew, close, applyMapping, change, onSessionSettings,
    cancel: () => operation.current?.abort(),
  };
}
export type ProjectState = ReturnType<typeof useProject>;
