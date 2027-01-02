import {useState} from 'react';
import {Button, Callout} from '@blueprintjs/core';
import {quantities as known} from '../explorerData';
import {v1UnitEntries} from '../../../../src/geolab/project_io/source.ts';
import {useTranslation} from '../i18n';
import {canonicalMapping, observationFields} from './contract';
import type {LocalProjectSource, ObservationMapping} from './contract';
import type {StudioProject} from './database';

/** A version 1 project names only the quantities of its own format. */
const quantities = known.filter(({key}) => v1UnitEntries(key).length);

const roleLabels = {
  experiment: 'Experiment ID', series: 'Series ID', method: 'Method', branch: 'Branch',
  step: 'Acquisition step', conditions: 'Condition set ID', replicate: 'Replicate ID',
};

export default function ProjectMappings({source, disabled, apply}: {
  source: LocalProjectSource; disabled: boolean; apply: (work: (project: StudioProject) => Promise<void>) => void;
}) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const mapped = source.columns.filter(column => column.mapping).length;
  const [index, setIndex] = useState(0);
  const [quantity, setQuantity] = useState(source.columns[0].mapping?.quantity ?? '');
  const [unit, setUnit] = useState(source.columns[0].mapping?.inputUnit ?? '');
  const [identity, setIdentity] = useState<Partial<ObservationMapping>>(source.observationMapping ?? {});
  const units = quantities.find(item => item.key === quantity)?.units ?? [];
  const options = source.columns.map((field, index) => <option key={index} value={index}>{field.name}</option>);

  return <>
    {mapped < Math.min(2, source.columns.length) && <Callout intent="primary">
      {t('Charts need a quantity and unit for each axis. The source values are saved in the project and shown in tables.')}{' '}
      <Button small disabled={open} onClick={() => setOpen(true)}>{t('Set quantities and units')}</Button>
    </Callout>}
    <details className="project-mappings" open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>{t('Analytical field mappings')}</summary>
    <form className="explorer-controls" onSubmit={event => {
      event.preventDefault();
      apply(project => project.setMapping(index, quantity ? canonicalMapping(quantity, unit) : null));
    }}>
      <label>{t('Source field')}<select aria-label={t('Source field')} value={index} onChange={event => {
        const field = Number(event.target.value);
        setIndex(field);
        setQuantity(source.columns[field].mapping?.quantity ?? '');
        setUnit(source.columns[field].mapping?.inputUnit ?? '');
      }}>{options}</select></label>
      <label>{t('Quantity')}<select aria-label={t('Quantity')} value={quantity} onChange={event => {
        setQuantity(event.target.value);
        setUnit('');
      }}>
        <option value="">{t('Unmapped')}</option>
        <option value="unitless">{t('Unitless number')}</option>
        {quantities.map(item => <option value={item.key} key={item.key}>{t(item.label)}</option>)}
      </select></label>
      <label>{t('Source unit')}<select aria-label={t('Source unit')} value={unit} onChange={event => setUnit(event.target.value)} disabled={units.length === 0}>
        <option value="">{t('Choose unit')}</option>
        {units.map(([name]) => <option value={name} key={name}>{name}</option>)}
      </select></label>
      <Button type="submit" disabled={disabled || (units.length > 0 && !unit)}>{t('Apply field mapping')}</Button>
    </form>
    <form className="explorer-controls" onSubmit={event => {
      event.preventDefault();
      apply(project => project.setObservations(identity as ObservationMapping));
    }}>
      {observationFields.map(role => <label key={role}>{t(roleLabels[role])}<select value={identity[role] ?? ''}
        onChange={event => setIdentity(previous => ({
          ...previous, [role]: event.target.value === '' ? undefined : Number(event.target.value),
        }))}>
        <option value="">{t('Choose field')}</option>{options}
      </select></label>)}
      <Button type="submit" disabled={disabled || observationFields.some(role => identity[role] === undefined)}>
        {t('Apply observation mapping')}
      </Button>
    </form>
  </details>
  </>;
}
