import {useEffect, useRef} from 'react';
import {Button, Callout} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import type {ProjectInput, ProjectState} from './useProject';
import ProjectDock from './ProjectDock';
import ProjectMappings from './ProjectMappings';
import './project.css';

export default function ProjectActions({project, input: source, confirmCreate}: {
  project: ProjectState; input: ProjectInput; confirmCreate?: () => boolean;
}) {
  const t = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const {active, pending, busy, stage, message, error, runtime, storageAvailable, ready} = project;
  useEffect(() => {if (active) heading.current?.focus();}, [active?.file]);

  return <div className="project-area">
    <div className="dock-controls project-toolbar">
      <Button icon="folder-open" disabled={!ready} onClick={() => input.current?.click()}>
        {t('Open project')}
      </Button>
      <input ref={input} hidden type="file" accept=".duckdb" data-testid="project-file-input" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) project.open(file);
      }}/>
      {!active && (source.table || source.release) && <Button disabled={!ready} onClick={() => {if (!confirmCreate || confirmCreate()) project.create(source);}}>
        {t('Create project from dataset')}
      </Button>}
      {active && <>
        <Button icon="export" disabled={!!busy} onClick={() => project.exportProject(active)}>{t('Export project')}</Button>
        <Button disabled={!!busy} onClick={project.close}>{t('Close project')}</Button>
      </>}
      {busy && <Button onClick={() => project.cancel()}>{t('Cancel')}</Button>}
    </div>
    {!storageAvailable&&<Callout intent="warning">{t('Browser project storage is unavailable.')} {t('Session analysis remains available.')}</Callout>}
    {runtime === 'error' && <Callout role="alert" intent="danger">
      {t('Could not load the local project engine.')} <Button onClick={project.loadEngine}>{t('Retry')}</Button>
    </Callout>}
    {error && <Callout role="alert" intent="danger">{t(error)}</Callout>}
    <div role="status">{busy ? [t(busy),stage&&t(stage)].filter(Boolean).join(' · ') : t(message || (runtime==='loading'?'Loading local project engine resources…':runtime==='ready'?'Local project engine resources ready.':''))}</div>
    {pending?.source.kind === 'public' && <Callout intent="primary">
      {t('This project references a public release.')} {pending.source.datasetId} · {pending.source.version}
      <Button disabled={!!busy} onClick={() => project.loadPinned(pending)}>{t('Load pinned release')}</Button>
    </Callout>}
    {active && <>
      <h3 ref={heading} tabIndex={-1}>{active.source.name}</h3>
      {active.file.source.kind === 'local' && <ProjectMappings key={active.source.id} source={active.source} disabled={!!busy}
        apply={project.applyMapping}/>}
      <ProjectDock key={active.file.storage.key} project={active.data} source={active.source}
        workspace={active.workspace} change={project.change} suspended={!!busy} initial={active.initial} onSessionSettings={project.onSessionSettings}/>
    </>}
  </div>;
}
