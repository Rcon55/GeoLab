import {useId, useMemo, useState} from 'react';
import {Button, HTMLSelect} from '@blueprintjs/core';
import type {Decimal, Table} from '../data';
import type {Filter} from '../explorerData';
import {matchingRecords} from '../explorerData';
import {useLanguage} from '../i18n';
import SelectionFilters from '../SelectionFilters';
import {sortTableRows} from './tableSort';
import type {ColumnSort} from './tableSort';

export default function TablePanel({table, decimal}: {table:Table; decimal:Decimal}) {
  const {language, t} = useLanguage();
  const controlsId = useId();
  const sourceOrder = useMemo(() => table.headers.map((_, column) => column), [table.headers]);
  const [order, setOrder] = useState(sourceOrder);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(() => new Set());
  const [sort, setSort] = useState<ColumnSort | null>(null);
  const [draft, setDraft] = useState<Filter[]>([]);
  const [applied, setApplied] = useState<{rows: string[][]; count: number} | null>(null);
  const [error, setError] = useState('');
  const [section, setSection] = useState<'filters' | 'columns' | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(50);
  const collator = useMemo(() => new Intl.Collator(language, {numeric: true, sensitivity: 'base'}), [language]);
  const matching = applied?.rows ?? table.rows;
  const rows = useMemo(() => sort ? sortTableRows(matching, sort, decimal, collator) : matching, [matching, sort, decimal, collator]);
  const visible = order.filter(column => !hidden.has(column));
  const pageCount = Math.max(1, Math.ceil(rows.length / size));

  function applyFilters() {
    try {
      setApplied(draft.length ? {rows:matchingRecords(table, decimal, draft).map(record => record.row), count:draft.length} : null);
      setPage(0);
      setError('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Invalid filter.');
    }
  }

  function changeSort(column: number) {
    setSort(previous => previous?.column !== column
      ? {column, direction:'ascending'}
      : previous.direction === 'ascending' ? {column, direction:'descending'} : null);
    setPage(0);
  }

  function moveColumn(index: number, offset: -1 | 1) {
    const next = [...order];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setOrder(next);
  }

  function toggleColumn(column: number) {
    const next = new Set(hidden);
    if (next.has(column)) next.delete(column);
    else if (visible.length > 1) next.add(column);
    setHidden(next);
  }

  return <div className="workspace-table">
    <div className="dock-controls workspace-table-toolbar">
      <Button small icon="filter" aria-expanded={section === 'filters'} aria-controls={controlsId}
        onClick={() => setSection(previous => previous === 'filters' ? null : 'filters')}>
        {t('Filters')}{applied ? ' (' + applied.count + ')' : ''}
      </Button>
      <Button small icon="column-layout" aria-expanded={section === 'columns'} aria-controls={controlsId}
        onClick={() => setSection(previous => previous === 'columns' ? null : 'columns')}>{t('Columns')}</Button>
      {sort && <span className="workspace-table-sort">
        {t('Sorted by')} {table.headers[sort.column]} {sort.direction === 'ascending' ? '↑' : '↓'}
        <Button small minimal icon="cross" aria-label={t('Clear sorting')} title={t('Clear sorting')}
          onClick={() => {setSort(null); setPage(0);}}/>
      </span>}
      <span className="workspace-table-spacer"/>
      <span className="note" aria-live="polite">{rows.length} / {table.rows.length} {t('rows')}</span>
    </div>

    <div id={controlsId} hidden={section === null} className="workspace-table-settings">
      {section === 'filters' && <>
        <SelectionFilters source={{table,decimal}} filters={draft} update={filters => {setDraft(filters); setError('');}}/>
        {error && <p role="alert">{t(error)}</p>}
        <div className="dock-controls">
          <Button small intent="primary" onClick={applyFilters}>{t('Apply filters')}</Button>
          <Button small disabled={!draft.length && !applied}
            onClick={() => {setDraft([]); setApplied(null); setPage(0); setError('');}}>{t('Clear filters')}</Button>
        </div>
      </>}
      {section === 'columns' && <div className="workspace-table-columns">
        <div className="dock-controls">
          <span className="note">{visible.length} / {order.length} {t('visible columns')}</span>
          <Button small minimal onClick={() => {setOrder(sourceOrder); setHidden(new Set());}}>{t('Reset columns')}</Button>
        </div>
        <ul aria-label={t('Column order')}>
          {order.map((column, index) => <li key={column}>
            <label className="check"><input type="checkbox" checked={!hidden.has(column)}
              disabled={visible.length === 1 && visible[0] === column} onChange={() => toggleColumn(column)}/>{table.headers[column]}</label>
            <Button small minimal icon="chevron-up" aria-label={t('Move column up: ')+table.headers[column]} disabled={index === 0}
              onClick={() => moveColumn(index,-1)}/>
            <Button small minimal icon="chevron-down" aria-label={t('Move column down: ')+table.headers[column]} disabled={index === order.length-1}
              onClick={() => moveColumn(index,1)}/>
          </li>)}
        </ul>
      </div>}
    </div>

    {rows.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label={t('Table rows')}>
      <table>
        <thead><tr>{visible.map(column => <th key={column} scope="col" aria-sort={sort?.column === column ? sort.direction : undefined}>
          <button type="button" onClick={() => changeSort(column)}>
            {table.headers[column]}{sort?.column === column && <span aria-hidden="true">{sort.direction === 'ascending' ? ' ↑' : ' ↓'}</span>}
          </button>
        </th>)}</tr></thead>
        <tbody>{rows.slice(page*size,(page+1)*size).map((row,index) => <tr key={index}>
          {visible.map(column => <td key={column} title={row[column]}>{row[column] || '—'}</td>)}
        </tr>)}</tbody>
      </table>
    </div> : <p className="note" role="status">{t('No rows match the applied filters.')}</p>}

    <div className="dock-controls workspace-table-pages">
      <Button small icon="chevron-left" disabled={page === 0} onClick={() => setPage(page-1)}>{t('Previous')}</Button>
      <span>{t('Page ')}{page+1} / {pageCount}</span>
      <Button small rightIcon="chevron-right" disabled={page+1 >= pageCount} onClick={() => setPage(page+1)}>{t('Next')}</Button>
      <label>{t('Rows per page')}<HTMLSelect aria-label={t('Rows per page')} options={[20,50,100]} value={size}
        onChange={event => {setSize(Number(event.target.value)); setPage(0);}}/></label>
    </div>
  </div>;
}
