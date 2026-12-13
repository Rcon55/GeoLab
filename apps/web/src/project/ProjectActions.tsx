import {useCallback, useEffect, useRef, useState} from 'react';
import {Button, Callout} from '@blueprintjs/core';
import type {TableSource} from '../explorerData';
import type {PublicSource} from '../publicData';
import {useTranslation} from '../i18n';
import {readWorkspace} from './contract';
import type {LocalProjectSource, ProjectPanel, ProjectWorkspace} from './contract';
import {StudioProject} from './database';
import {queryPanel} from './ProjectPanel';
import type {PanelResult} from './ProjectPanel';
import {projectReleaseView, resolveProjectRelease} from './publicProject';
import {prepareProjectRuntime} from '../adapters/project/storage';
import ProjectDock from './ProjectDock';
import ProjectMappings from './ProjectMappings';
import './project.css';

type ActiveProject = {
  file: StudioProject;
  data: StudioProject;
  source: LocalProjectSource;
  workspace: ProjectWorkspace;
  initial?: {panel: ProjectPanel; source: LocalProjectSource; result: PanelResult};
};
type SavePicker = (options: {
  suggestedName: string;
  types: {description: string; accept: Record<string, string[]>}[];
}) => Promise<FileSystemFileHandle>;

function readError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'AbortError') return '';
    if (error.name === 'QuotaExceededError') return 'There is not enough browser storage for this project.';
  }
  return error instanceof Error ? error.message : String(error);
}

export default function ProjectActions({enabled, table, release, activation}: {
  enabled: boolean; table?: TableSource; release?: PublicSource; activation: (active: boolean) => void;
}) {
  const t = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const operation = useRef<AbortController | null>(null);
  const [runtime, setRuntime] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [active, setActive] = useState<ActiveProject>();
  const [pending, setPending] = useState<StudioProject>();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function loadEngine() {
    setRuntime('loading');
    void prepareProjectRuntime().then(() => setRuntime('ready'), () => setRuntime('error'));
  }

  useEffect(() => {if (enabled && runtime === 'idle') loadEngine();}, [enabled, runtime]);
  useEffect(() => {if (active) heading.current?.focus();}, [active?.file]);

  const file = active?.file;
  const change = useCallback((update: (value: ProjectWorkspace) => ProjectWorkspace) => setActive(value =>
    value && value.file === file ? {...value, workspace: update(value.workspace)} : value), [file]);

  async function releaseStorage(value: ActiveProject) {
    const storages = new Set([value.data.storage, value.file.storage]);
    await Promise.allSettled([...storages].map(storage => storage.dispose()));
  }

  async function commit(file: StudioProject, data = file) {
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
    try {
      await action(controller.signal);
    } catch (error) {
      setError(readError(error));
    } finally {
      operation.current = null;
      setBusy('');
    }
  }

  function open(file: File) {
    void perform('Opening project…', async signal => {
      if (pending) {
        setPending(undefined);
        await pending.storage.dispose();
      }
      const candidate = await StudioProject.open(file, signal);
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

  function create() {
    void perform('Creating project…', async () => {
      const ref = release && {kind:'public' as const, datasetId:release.release.dataset_id, version:release.release.version};
      const candidate = await StudioProject.create(table, ref);
      let data = candidate;
      try {
        if (!table && release) data = await projectReleaseView(release);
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
    void perform('Opening project…', async () => {
      let data: StudioProject | undefined;
      try {
        data = await projectReleaseView(await resolveProjectRelease(ref));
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
    void perform('Exporting project…', async signal => {
      const picker = (window as Window & {showSaveFilePicker?: SavePicker}).showSaveFilePicker;
      if (!picker) throw new Error('Streaming export is unavailable in this browser. Open Studio in desktop Chromium.');
      const destination = await picker.call(window, {
        suggestedName: 'project.geolab.duckdb',
        types: [{description: t('GeoLab project file'), accept: {'application/octet-stream': ['.duckdb']}}],
      });
      await value.file.save(value.workspace);
      await value.file.storage.export(destination, signal);
      setMessage('Project exported.');
    });
  }

  return <div className="project-area">
    <div className="dock-controls project-toolbar">
      <Button icon="folder-open" disabled={runtime !== 'ready' || !!busy} onClick={() => input.current?.click()}>
        {t('Open project')}
      </Button>
      <input ref={input} hidden type="file" accept=".duckdb" data-testid="project-file-input" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file && runtime === 'ready') open(file);
      }}/>
      {!active && (table || release) && <Button disabled={runtime !== 'ready' || !!busy} onClick={create}>
        {t('Create project from dataset')}
      </Button>}
      {active && <>
        <Button icon="export" disabled={!!busy} onClick={() => exportProject(active)}>{t('Export project')}</Button>
        <Button disabled={!!busy} onClick={() => void perform('Closing project…', async () => {
          setActive(undefined);
          activation(false);
          await releaseStorage(active);
        })}>{t('Close project')}</Button>
      </>}
      {busy && <Button onClick={() => operation.current?.abort()}>{t('Cancel')}</Button>}
    </div>
    {runtime === 'error' && <Callout intent="danger">
      {t('Could not load the local project engine.')} <Button onClick={loadEngine}>{t('Retry')}</Button>
    </Callout>}
    {error && <Callout role="alert" intent="danger">{t(error)}</Callout>}
    <div role="status">{t(busy || message)}</div>
    {pending?.source.kind === 'public' && <Callout intent="primary">
      {t('This project references a public release.')} {pending.source.datasetId} · {pending.source.version}
      <Button disabled={!!busy} onClick={() => loadPinned(pending)}>{t('Load pinned release')}</Button>
    </Callout>}
    {active && <>
      <h3 ref={heading} tabIndex={-1}>{active.source.name}</h3>
      {active.file.source.kind === 'local' && <ProjectMappings key={active.source.id} source={active.source} disabled={!!busy}
        apply={mapping => void perform('Updating analytical fields…', async () => {
          await mapping(active.file);
          if (active.file.source.kind === 'local') setActive(value => value && {...value, source: active.file.source as LocalProjectSource});
        })}/>}
      <ProjectDock key={active.file.storage.key} project={active.data} source={active.source}
        workspace={active.workspace} change={change} suspended={!!busy} initial={active.initial}/>
    </>}
  </div>;
}
