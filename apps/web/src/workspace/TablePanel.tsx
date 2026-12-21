import {useId, useMemo, useState} from 'react';
import {Button, HTMLSelect} from '@blueprintjs/core';
import type {Decimal, Table} from '../data';
import type {Filter} from '../explorerData';
import {matchingRecords} from '../explorerData';
import {useLanguage} from '../i18n';
import SelectionFilters from '../SelectionFilters';
import {sortTableRows} from './tableSort';
import {useWorkspaceSelection} from './WorkspaceSelection';
import type {ColumnSort} from './tableSort';

export default function TablePanel({table, decimal,rowIds,onInspect}: {table:Table; decimal:Decimal;rowIds:readonly string[];onInspect?:(index:number)=>void}) {
  const {language, t} = useLanguage();
  const selection = useWorkspaceSelection(rowIds);
  const [onlySelected, setOnlySelected] = useState(false);
  const controlsId = useId();
  const sourceOrder = useMemo(() => table.headers.map((_, column) => column), [table.headers]);
  const [order, setOrder] = useState(sourceOrder);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(() => new Set());
  const [sort, setSort] = useState<ColumnSort | null>(null);
  const [draft, setDraft] = useState<Filter[]>([]);
  const [applied, setApplied] = useState<{rows:{row:string[];index:number}[];count:number} | null>(null);
  const [error, setError] = useState('');
  const [section, setSection] = useState<'filters' | 'columns' | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(50);
  const collator = useMemo(() => new Intl.Collator(language, {numeric: true, sensitivity: 'base'}), [language]);
  const sourceRows = useMemo(() => table.rows.map((row,index) => ({row,index})), [table]);
  const matching = useMemo(() => {
    const records = applied?.rows ?? sourceRows;
    return onlySelected && selection ? records.filter(record => selection.selectedIds.has(record.index)) : records;
  }, [applied, sourceRows, onlySelected, selection?.selectedIds]);
  const rows = useMemo(() => sort ? sortTableRows(matching, sort, decimal, collator) : matching, [matching, sort, decimal, collator]);
  const visible = order.filter(column => !hidden.has(column));
  const pageCount = Math.max(1, Math.ceil(rows.length / size));

  const currentPage = Math.min(page, pageCount-1);

  function applyFilters() {
    try {
      setApplied(draft.length ? {rows:matchingRecords(table, decimal, draft), count:draft.length} : null);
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
      {selection && <label className="check"><input type="checkbox" checked={onlySelected}
        onChange={event=>{setOnlySelected(event.target.checked);setPage(0);}}/>{t('Show selected rows only')}</label>}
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
        <thead><tr>{selection&&<th scope="col" className="workspace-row-selection">{t('Selection')}</th>}{visible.map(column => <th key={column} scope="col" aria-sort={sort?.column === column ? sort.direction : undefined}>
          <button type="button" onClick={() => changeSort(column)}>
            {table.headers[column]}{sort?.column === column && <span aria-hidden="true">{sort.direction === 'ascending' ? ' ↑' : ' ↓'}</span>}
          </button>
        </th>)}</tr></thead>
        <tbody>{rows.slice(currentPage*size,(currentPage+1)*size).map(({row,index}) => {
          const selected=selection?.selectedIds.has(index)??false;
          const category=selection?.categoriesByRow.get(index);
          return <tr key={index} data-selected={selected}>
            {selection&&<td className="workspace-row-selection"><div className="workspace-row-actions">
              <input type="checkbox" aria-label={t('Select source row ')+(index+1)} checked={selected}
                onChange={()=>selection.toggleRow(index)}/>
              {category&&<span className="workspace-category-color" style={{backgroundColor:category.color}} title={category.name} aria-label={category.name}/>}
              {onInspect&&<Button small minimal icon="search" aria-label={t('Inspect source record')+' '+(index+1)} onClick={()=>onInspect(index)}/>}
            </div></td>}
            {visible.map(column => <td key={column} title={row[column]}>{row[column] || '—'}</td>)}
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="note" role="status">{onlySelected?t('No selected rows in this view.'):t('No rows match the applied filters.')}</p>}

    <div className="dock-controls workspace-table-pages">
      <Button small icon="chevron-left" disabled={currentPage === 0} onClick={() => setPage(currentPage-1)}>{t('Previous')}</Button>
      <span>{t('Page ')}{currentPage+1} / {pageCount}</span>
      <Button small rightIcon="chevron-right" disabled={currentPage+1 >= pageCount} onClick={() => setPage(currentPage+1)}>{t('Next')}</Button>
      <label>{t('Rows per page')}<HTMLSelect aria-label={t('Rows per page')} options={[20,50,100]} value={size}
        onChange={event => {setSize(Number(event.target.value)); setPage(0);}}/></label>
    </div>
  </div>;
}
