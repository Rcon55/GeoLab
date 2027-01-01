import {useId, useState} from 'react';
import type {MouseEvent, RefObject} from 'react';
import {Button, Callout, Dialog, DialogBody, DialogFooter, Icon, Menu, MenuDivider, MenuItem, Popover} from '@blueprintjs/core';
import {fillMessage, useLanguage} from '../i18n';
import type {ProjectState} from './useProject';
import './project.css';

/** Import, open and save, with the progress and errors of the project. Available next to every object. */
export default function ProjectCommands({project, save, savable, name, unsaved, session, omitted, unread, importing, openImport, fileInput: input}: {
  project: ProjectState;
  /** `as` asks for another file. */
  save: (as?: boolean) => void;
  /** A project or a dataset is there to be written. */
  savable: boolean;
  /** Absent until the first save. */
  name?: string;
  unsaved: boolean;
  /** False for the previous window of a version 1 file. */
  session: boolean;
  /** State that the file will not contain. An empty list needs no confirmation. */
  omitted: readonly string[];
  /** Objects of the opened file that this Studio does not know. */
  unread: number;
  importing: boolean;
  openImport: (event: MouseEvent<HTMLAnchorElement>) => void;
  fileInput: RefObject<HTMLInputElement | null>;
}) {
  const {t, language} = useLanguage();
  const reasonId = useId();
  const [reviewing, setReviewing] = useState<{as: boolean}>();
  const {pending, busy, stage, message, error, runtime, storageAvailable, ready, waiting, offers, recoveryOff} = project;
  const saveOrReview = (as: boolean) => omitted.length ? setReviewing({as}) : save(as);
  const unavailable = !storageAvailable ? 'Browser project storage is unavailable.'
    : runtime === 'error' ? 'Could not load the local project engine.'
    : runtime !== 'ready' ? 'Loading local project engine resources…'
    : busy || undefined;
  const saveReason = unavailable ?? (savable ? undefined : 'Import data or open a project to save it.');
  const loading = runtime === 'loading' && !busy;

  return <div className="project-area">
    <div className="project-toolbar">
      <a className={'bp6-button' + (importing ? ' bp6-active' : '')} href="/import" aria-label={t('Import')} title={t('Import')}
        aria-current={importing ? 'page' : undefined} onClick={openImport}><Icon icon="import"/><span>{t('Import')}</span></a>
      <Button icon="folder-open" disabled={!ready} aria-label={t('Open project')} title={t(unavailable ?? 'Open project')}
        onClick={() => input.current?.click()}><span>{t('Open')}</span></Button>
      <Button icon="floppy-disk" disabled={!ready || !savable} aria-label={t('Save project')} title={t(saveReason ?? 'Save project')}
        aria-describedby={saveReason && reasonId} onClick={() => saveOrReview(false)}><span>{t('Save')}</span></Button>
      <span hidden id={reasonId}>{saveReason && t(saveReason)}</span>
      <input ref={input} hidden type="file" accept=".duckdb" data-testid="project-file-input" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file && ready) project.open(file);
      }}/>
    </div>
    {(savable || name) && <div className="project-name">
      <span title={name ?? t('New project')}>{name ?? t('New project')}</span>
      {unsaved && <small className="object-unsaved">{t('Not saved')}</small>}
      <Popover placement="bottom-end" content={<Menu aria-label={t('Project actions')}>
        {session && <MenuItem icon="floppy-disk" text={t('Save as…')} disabled={!ready || !savable} onClick={() => saveOrReview(true)}/>}
        {session && <MenuDivider/>}
        <MenuItem icon="document" text={t('New project')} disabled={!!busy} onClick={project.createNew}/>
      </Menu>}><Button minimal small icon="more" aria-label={t('Project actions')} title={t('Project actions')}/></Popover>
    </div>}
    {!storageAvailable && <Callout compact intent="warning">{t('Browser project storage is unavailable.')} {t('Session analysis remains available.')}</Callout>}
    {unread > 0 && <Callout compact intent="warning" data-testid="unread-objects">{fillMessage(t('Objects of a newer Studio in this file: {count}. They are not shown, and saving the project will lose them. Save it under another name to keep the original.'), {count: unread})}</Callout>}
    {recoveryOff && <p className="note">{t('Unsaved work cannot be restored after a failure: browser storage is unavailable or full.')}</p>}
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
    {offers.map(({id, name, time}) => id !== waiting?.recovery && <Callout key={id} compact intent="warning" className="project-recovery" title={t('Unsaved work')}>
      <p>{name || t('New project')} · <time dateTime={new Date(time).toISOString()}>{new Date(time).toLocaleString(language, {dateStyle: 'medium', timeStyle: 'short'})}</time></p>
      <div className="project-toolbar">
        <Button small intent="primary" disabled={!!busy} onClick={() => project.restore(id)}>{t('Restore')}</Button>
        <Button small disabled={!!busy} onClick={() => project.forget(id)}>{t('Delete')}</Button>
      </div>
      <p className="note">{t('The copy is kept in this browser for 14 days and is not sent anywhere.')}</p>
    </Callout>)}
    {waiting && <Callout compact intent="primary" className="project-releases" title={waiting.name}>
      <p>{t('The project uses published datasets. Nothing is downloaded until you ask.')}</p>
      <ul>{waiting.releases.map(({id, datasetId, version}) => <li key={id}>{datasetId} · {version}
        {waiting.failed.has(id) && <span role="alert"> — {t(waiting.failed.get(id) || 'The pinned public release is unavailable.')}</span>}</li>)}</ul>
      <div className="project-toolbar">
        <Button small intent="primary" disabled={!!busy} onClick={project.loadReleases}>{t(waiting.failed.size ? 'Try again' : 'Load and open')}</Button>
        <Button small disabled={!!busy} onClick={project.openWithout}>{t('Open without them')}</Button>
        <Button small minimal disabled={!!busy} onClick={project.dismiss}>{t('Cancel')}</Button>
      </div>
      <p className="note">{t('Charts of a dataset that is not loaded stay in the project.')}</p>
    </Callout>}
    <Dialog isOpen={!!reviewing} onClose={() => setReviewing(undefined)} title={t('Save project')} icon="floppy-disk">
      <DialogBody>
        <p>{t('The project file will not contain:')}</p>
        <ul>{omitted.map(item => <li key={item}>{item}</li>)}</ul>
      </DialogBody>
      <DialogFooter actions={<>
        <Button onClick={() => setReviewing(undefined)}>{t('Cancel')}</Button>
        <Button intent="primary" onClick={() => {setReviewing(undefined); save(reviewing?.as);}}>{t('Choose a file and save')}</Button>
      </>}/>
    </Dialog>
  </div>;
}
