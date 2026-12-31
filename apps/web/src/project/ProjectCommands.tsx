import {useId, useState} from 'react';
import type {MouseEvent, RefObject} from 'react';
import {Button, Callout, Dialog, DialogBody, DialogFooter, Icon} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import type {ProjectState} from './useProject';
import './project.css';

/** Import, open and save, with the progress and errors of the project. Available next to every object. */
export default function ProjectCommands({project, save, savable, unsavable, omitted, importing, openImport, fileInput: input}: {
  project: ProjectState;
  save: () => void;
  /** A project or a dataset is there to be written. */
  savable: boolean;
  /** Why the open object cannot be written, when it has a reason of its own. */
  unsavable?: string;
  /** Session state that the file will not contain. An empty list needs no confirmation. */
  omitted: readonly string[];
  importing: boolean;
  openImport: (event: MouseEvent<HTMLAnchorElement>) => void;
  fileInput: RefObject<HTMLInputElement | null>;
}) {
  const t = useTranslation();
  const reasonId = useId();
  const [reviewing, setReviewing] = useState(false);
  const {pending, busy, stage, message, error, runtime, storageAvailable, ready} = project;
  const unavailable = !storageAvailable ? 'Browser project storage is unavailable.'
    : runtime === 'error' ? 'Could not load the local project engine.'
    : runtime !== 'ready' ? 'Loading local project engine resources…'
    : busy || undefined;
  const saveReason = unavailable ?? (savable ? undefined : unsavable ?? 'Import data or open a project to save it.');
  const loading = runtime === 'loading' && !busy;

  return <div className="project-area">
    <div className="project-toolbar">
      <a className={'bp6-button' + (importing ? ' bp6-active' : '')} href="/import" aria-label={t('Import')} title={t('Import')}
        aria-current={importing ? 'page' : undefined} onClick={openImport}><Icon icon="import"/><span>{t('Import')}</span></a>
      <Button icon="folder-open" disabled={!ready} aria-label={t('Open project')} title={t(unavailable ?? 'Open project')}
        onClick={() => input.current?.click()}><span>{t('Open')}</span></Button>
      <Button icon="floppy-disk" disabled={!ready || !savable} aria-label={t('Save project')} title={t(saveReason ?? 'Save project')}
        aria-describedby={saveReason && reasonId} onClick={() => omitted.length ? setReviewing(true) : save()}><span>{t('Save')}</span></Button>
      <span hidden id={reasonId}>{saveReason && t(saveReason)}</span>
      <input ref={input} hidden type="file" accept=".duckdb" data-testid="project-file-input" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file && ready) project.open(file);
      }}/>
    </div>
    {!storageAvailable && <Callout compact intent="warning">{t('Browser project storage is unavailable.')} {t('Session analysis remains available.')}</Callout>}
    {runtime === 'error' && <Callout compact role="alert" intent="danger">
      {t('Could not load the local project engine.')} <Button small onClick={project.loadEngine}>{t('Retry')}</Button>
    </Callout>}
    {error && <Callout compact role="alert" intent="danger">{t(error)}</Callout>}
    <div role="status">{busy ? [t(busy), stage && t(stage)].filter(Boolean).join(' · ')
      : t(message || (loading ? 'Loading local project engine resources…' : ''))}</div>
    {busy && <Button small onClick={project.cancel}>{t('Cancel')}</Button>}
    {pending?.source.kind === 'public' && <Callout compact intent="primary">
      {t('This project references a public release.')} {pending.source.datasetId} · {pending.source.version}{' '}
      <Button small disabled={!!busy} onClick={() => project.loadPinned(pending)}>{t('Load pinned release')}</Button>
    </Callout>}
    <Dialog isOpen={reviewing} onClose={() => setReviewing(false)} title={t('Save project')} icon="floppy-disk">
      <DialogBody>
        <p>{t('The project file will not contain:')}</p>
        <ul>{omitted.map(item => <li key={item}>{item}</li>)}</ul>
        <p className="note">{t('This stays in the current browser session.')}</p>
      </DialogBody>
      <DialogFooter actions={<>
        <Button onClick={() => setReviewing(false)}>{t('Cancel')}</Button>
        <Button intent="primary" onClick={() => {setReviewing(false); save();}}>{t('Choose a file and save')}</Button>
      </>}/>
    </Dialog>
  </div>;
}
