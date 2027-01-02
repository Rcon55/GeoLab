import {applyRule,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, DialogBody, DialogFooter, HTMLSelect } from '@blueprintjs/core';
import { useTranslation,useLanguage,countLabel } from '../i18n';
import { parseNumber } from '../../../../src/geolab/table_query';
import type {
  TableSchema,
  TableQuery,
  TableResult,
  Cell,
} from '../../../../src/geolab/table_query';
import type { Request, History } from '../../../../src/geolab/corrections';
import type { Filter } from '../explorerData';
import { WorkspaceUnitsContext, displayRule, headerInUnit } from './unitSystem';
import type { Table } from '../data';
import MissingFields from '../visualization/MissingFields';
import { useKept } from '../visualization/useKept';
import { missingFields, tableCodecs } from './chartSettings';
import type { KeptSettings } from './chartSettings';
import SelectionFilters from '../SelectionFilters';
import { createQuery, tableFilters } from './tableAdapter';
import { delimited, downloadText, exportPlainTable, exportTable } from './tableExport';
import CsvFields from './CsvFields';
import { csvHeader, defaultCsv, exportName } from './csvFormat';

export type CorrectionControls = {
  history: History;
  protectedFields: ReadonlySet<string>;
  apply: (requests: Request[], author: string, reason: string) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  choose: (id: string) => void;
};
type Props = {
  /** Settings of the table object. They name columns by the identities of their fields. */
  kept?: KeptSettings;
  schema: TableSchema;
  table: Table;
  read: (query: TableQuery) => TableResult | Promise<TableResult>;
  selected: ReadonlySet<string>;
  toggle: (refs: string[]) => void;
  select?: (refs: string[]) => void;
  category?: (ref: string) => { color: string; name: string } | undefined;
  inspect?: (ref: string, fields: number[], ordinal: string) => void;
  corrections?: CorrectionControls;
  historyForExport?: History;
  legacy?: TableQuery['filters'];
  initialPage?: number;
  onPage?: (page: number) => void;
  disk?: boolean;
  suspended?: boolean;
  exportable?: boolean;
  /** Names the exported file. */
  name?: string;
  onSessionSettings?: (dirty: boolean) => void;
  /** Offers the applied filters as a named subset. */
  saveFilters?: (filters: Filter[]) => void;
  stream?: (query: TableQuery, signal: AbortSignal) => AsyncIterable<TableResult['rows'][number]>;
};
type Range = { row: number; column: number; endRow: number; endColumn: number };
export default function TableView({
  kept,
  schema,
  table,
  read,
  selected,
  toggle,
  select,
  category,
  inspect,
  corrections,
  historyForExport,
  legacy,
  initialPage = 0,
  onPage,
  disk,
  suspended,
  exportable = true,
  name = '',
  onSessionSettings,
  saveFilters,
  stream,
}: Props) {
  const {t,language}=useLanguage();
  const codecs = tableCodecs(schema.fields);
  const [missing] = useState(() => missingFields(kept, ['sort', 'filters'], schema.fields));
  const [order, setOrder] = useKept(kept, 'order', () => schema.fields.map((_, i) => i), codecs.order),
    [hidden, setHidden] = useKept<number[]>(kept, 'hidden', [], codecs.hidden),
    [widths, setWidths] = useKept<Record<number, number>>(kept, 'widths', {}, codecs.widths),
    [digits, setDigits] = useKept(kept, 'digits', ''),
    [mode, setMode] = useKept(kept, 'mode', 'effective');
  const [sort, setSort] = useKept<TableQuery['sort']>(kept, 'sort', [], codecs.sort),
    [applied, setApplied] = useKept<Filter[]>(kept, 'filters', [], codecs.filters),
    [draft, setDraft] = useState<Filter[]>(applied),
    [section, setSection] = useState(''),
    [page, setPage] = useState(initialPage),
    [size, setSize] = useKept(kept, 'size', 50),
    [onlySelected, setOnlySelected] = useKept(kept, 'onlySelected', false);
  const [result, setResult] = useState<TableResult>(),
    [error, setError] = useState(''),
    [range, setRange] = useState<Range>(),
    [rangeNotice, setRangeNotice] = useState(false),
    [manual, setManual] = useState<string>(),
    [includeHeaders, setIncludeHeaders] = useState(false),
    [safeCopy, setSafeCopy] = useState(false),
    [editing, setEditing] = useState(false),
    [editValue, setEditValue] = useState(''),
    [author, setAuthor] = useState(''),
    [reason, setReason] = useState(''),
    [historyOpen, setHistoryOpen] = useState(false),
    [exportOpen, setExportOpen] = useState(false),
    [exportAll, setExportAll] = useState(false),
    [exportFields, setExportFields] = useState(false),
    [exportMode, setExportMode] = useState('effective'),
    [exportPlain, setExportPlain] = useState(true),
    [csv, setCsv] = useState(() => defaultCsv(language)),
    [exporting, setExporting] = useState(false);
  const controller = useRef<AbortController | null>(null),
    anchor = useRef<number | null>(null),
    drag = useRef<Point | undefined>(undefined),
    grid = useRef<HTMLTableElement>(null);
  const completed = useRef<{ signature: string; adapter: Props['read'] } | undefined>(undefined);
  const requestSequence = useRef(0);
  const sessionDirty =
    order.some((v, i) => v !== i) ||
    hidden.length > 0 ||
    Object.keys(widths).length > 0 ||
    digits !== '' ||
    mode !== 'effective' ||
    sort.length > 0 ||
    applied.length > 0 ||
    size !== 50 ||
    onlySelected;
  useEffect(() => {
    onSessionSettings?.(sessionDirty);
  }, [sessionDirty, onSessionSettings]);
  const visible = useMemo(() => order.filter((i) => !hidden.includes(i)), [order, hidden]);
  const selectedFilter = onlySelected ? selected : undefined;
  const query = useMemo(
    () => ({
      ...createQuery(
        schema,
        [...(legacy ?? []), ...tableFilters(schema, applied)],
        sort,
        page * size,
        size,
      ),
      rowRefs: selectedFilter ? [...selectedFilter] : undefined,
    }),
    [schema, legacy, applied, sort, page, size, selectedFilter],
  );
  useEffect(() => {
    if (suspended) return;
    const signature = JSON.stringify(query);
    if (completed.current?.signature === signature && completed.current.adapter === read) return;
    let alive = true;
    const request = ++requestSequence.current;
    if (range) setRangeNotice(true);
    setRange(undefined);
    setError('');
    const accept = (r: TableResult) => {
      if (!alive || request !== requestSequence.current) return;
      completed.current = { signature, adapter: read };
      if (query.offset >= r.matched && page > 0) {
        const next = Math.max(0, Math.ceil(r.matched / size) - 1);
        setPage(next);
        onPage?.(next);
      }
      setResult(r);
    };
    try {
      const output = read(query);
      if (output instanceof Promise)
        void output.then(accept, (e) => {
          if (alive && request === requestSequence.current) setError(String(e.message ?? e));
        });
      else accept(output);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
    return () => {
      alive = false;
    };
  }, [query, read, suspended]);
  useEffect(() => {
    if (initialPage !== page && disk) setPage(initialPage);
  }, [initialPage]);
  const rows = result?.rows ?? [],
    shown = rows,
    pages = Math.max(1, Math.ceil((result?.matched ?? 0) / size));
  const movePage = (n: number) => {
    anchor.current = null;
    setPage(n);
    if (!sessionDirty) onPage?.(n);
    if (range) setRangeNotice(true);
    setRange(undefined);
  };
  const apply = () => {
    try {
      const request = ++requestSequence.current;
      const q = {
        ...createQuery(schema, [...(legacy ?? []), ...tableFilters(schema, draft)], sort, 0, size),
        rowRefs: selectedFilter ? [...selectedFilter] : undefined,
      };
      const output = read(q);
      const done = (r: TableResult) => {
        if (request !== requestSequence.current) return;
        completed.current = { signature: JSON.stringify(q), adapter: read };
        setApplied(draft);
        movePage(0);
        setResult(r);
        setError('');
      };
      if (output instanceof Promise)
        void output.then(done, (e) => setError(String(e.message ?? e)));
      else done(output);
    } catch (e) {
      setError(String((e as Error).message ?? e));
    }
  };
  const system = useContext(WorkspaceUnitsContext);
  // Effective values follow the unit system of the workspace. Copies match the screen, exports stay exact.
  const converted = useMemo(
    () =>
      new Map(
        schema.fields.flatMap((field) => {
          const factor = displayRule(system, field.quantity, field.unit);
          return factor ? [[field.ref, factor] as const] : [];
        }),
      ),
    [schema, system],
  );
  const header = (i: number) => {
    const { ref, name, unit, analysisUnit } = schema.fields[i],
      target = mode === 'effective' ? converted.get(ref)?.unit : undefined;
    if (target) return headerInUnit(name, unit, target);
    return mode === 'normalized' && analysisUnit ? name + ' [' + analysisUnit + ']' : name;
  };
  const display = useCallback(
    (cell: Cell) => {
      if (mode === 'both')
        return `${cell.raw || '—'} ${cell.unit ?? ''} → ${cell.value ?? '—'} ${cell.analysisUnit ?? ''} (${t(cell.status)})`;
      const conversion = mode === 'effective' ? converted.get(cell.field) : undefined;
      const number = conversion ? parseNumber(cell.effective, schema.decimal) : null;
      if (conversion && number !== null) {
        const value = applyRule(number, conversion.rule);
        return (
          digits === '' ? String(Number(value.toPrecision(12))) : value.toFixed(Number(digits))
        ).replace('.', schema.decimal);
      }
      const raw =
        mode === 'original'
          ? cell.raw
          : mode === 'normalized'
            ? cell.value === null
              ? ''
              : String(cell.value)
            : cell.effective;
      if (
        digits !== '' &&
        raw.trim() &&
        mode !== 'original' &&
        schema.fields.find((f) => f.ref === cell.field)?.quantity
      ) {
        const n = parseNumber(raw, mode === 'normalized' ? '.' : schema.decimal);
        if (n !== null)
          return n
            .toFixed(Number(digits))
            .replace('.', mode === 'normalized' ? '.' : schema.decimal);
      }
      return raw;
    },
    [mode, digits, schema, converted, t],
  );
  const bounds = useMemo(
    () =>
      range
        ? {
            r0: Math.min(range.row, range.endRow),
            r1: Math.max(range.row, range.endRow),
            c0: Math.min(range.column, range.endColumn),
            c1: Math.max(range.column, range.endColumn),
          }
        : undefined,
    [range],
  );
  const chosen = () =>
    bounds
      ? shown
          .slice(bounds.r0, bounds.r1 + 1)
          .flatMap((row) =>
            visible
              .slice(bounds.c0, bounds.c1 + 1)
              .map((i) => ({ row: row.ref, field: schema.fields[i].ref, cell: row.cells[i] })),
          )
      : [];
  const copy = async () => {
    if (!bounds) return;
    const cells = shown
      .slice(bounds.r0, bounds.r1 + 1)
      .map((row) => visible.slice(bounds.c0, bounds.c1 + 1).map((i) => display(row.cells[i])));
    if (includeHeaders)
      cells.unshift(visible.slice(bounds.c0, bounds.c1 + 1).map(header));
    const text = cells
      .map((row) =>
        delimited(
          safeCopy
            ? row.map((v) => (/^[=+@-]/.test(v) && !/^[-+]?[0-9,.]+$/.test(v) ? "'" + v : v))
            : row,
          '\t',
        ),
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setManual(text);
    }
  };
  const focusCell = (row: number, column: number, extend: boolean) => {
    setRangeNotice(false);
    const next = { row, column, endRow: row, endColumn: column };
    setRange((old) => (extend && old ? { ...old, endRow: row, endColumn: column } : next));
    grid.current?.querySelector<HTMLElement>(`[data-cell="${row}:${column}"]`)?.focus();
  };
  const selectRow = (index: number, extend: boolean, add: boolean) => {
    if (extend && anchor.current !== null && select) {
      const refs = shown
        .slice(Math.min(index, anchor.current), Math.max(index, anchor.current) + 1)
        .map((r) => r.ref);
      select(add ? [...new Set([...selected, ...refs])] : refs);
    } else if (add || !select) toggle([shown[index].ref]);
    else select([shown[index].ref]);
    anchor.current = index;
  };
  const rowActions = useRef<RowActions>({
    toggle: () => {},
    select: () => {},
    inspect: () => {},
    press: () => {},
    enter: () => {},
  });
  rowActions.current = {
    toggle: (row) => toggle([row.ref]),
    select: selectRow,
    inspect: (row, fields) =>
      inspect?.(row.ref, fields ?? schema.fields.map((_, i) => i), row.ordinal),
    press: (r, c, extend, at) => {
      drag.current = at;
      focusCell(r, c, extend);
    },
    enter: (r, c, at) => {
      // A layout shift can move another cell under a still pointer; only a real move extends.
      if (drag.current && (drag.current.x !== at.x || drag.current.y !== at.y))
        setRange((old) => (old ? { ...old, endRow: r, endColumn: c } : old));
    },
  };
  const correctionTargets = chosen();
  const canEdit =
    !!corrections &&
    correctionTargets.length > 0 &&
    correctionTargets.every(
      (c) =>
        !corrections.protectedFields.has(c.field) &&
        !!schema.fields.find((f) => f.ref === c.field)?.quantity,
    );
  async function saveTable() {
    setExportOpen(false);
    setExporting(true);
    const abort = new AbortController();
    controller.current = abort;
    const q = {
      ...query,
      filters: exportAll ? [] : query.filters,
      rowRefs: exportAll ? undefined : query.rowRefs,
      fields: exportFields
        ? schema.fields.map((f) => f.ref)
        : visible.map((i) => schema.fields[i].ref),
    };
    if (exportPlain) {
      try {
        await exportPlainTable(
          exportName(name, 'csv'),
          q,
          q.fields.map((ref) => {
            const field = schema.fields.find((item) => item.ref === ref)!;
            return exportMode === 'normalized' && field.analysisUnit
              ? headerInUnit(field.name, field.unit, field.analysisUnit)
              : csvHeader(field.name, field.unit, field.quantity);
          }),
          async (q) => await read(q),
          // Text and columns without a unit have no normalized value and keep what the source says.
          (c) =>
            exportMode === 'normalized' && c.analysisUnit
              ? { text: String(c.value ?? ''), decimal: '.' }
              : { text: exportMode === 'original' ? c.raw : c.effective, decimal: schema.decimal },
          csv,
          abort.signal,
          stream,
        );
      } catch (e) {
        // Closing the save dialog is not a failure.
        if (!(e instanceof DOMException && e.name === 'AbortError'))
          setError(String((e as Error).message ?? e));
      } finally {
        setExporting(false);
        controller.current = null;
      }
      return;
    }
    const headers = q.fields.flatMap((ref, index) => {
      const name = `${index + 1}_${schema.fields.find((field) => field.ref === ref)!.name}`;
      return [
        name,
        name + '__original',
        name + '__normalized',
        name + '__status',
        name + '__measurement',
      ];
    });
    const history = historyForExport ?? corrections?.history;
    const exportedRows = new Set<string>();
    try {
      await exportTable(
        'geolab-table.csv',
        q,
        headers,
        async (q) => await read(q),
        (c) => [
          exportMode === 'original'
            ? c.raw
            : exportMode === 'normalized'
              ? String(c.value ?? '')
              : c.effective,
          c.raw,
          String(c.value ?? ''),
          c.status,
          c.measurement,
        ],
        abort.signal,
        stream,
        history || q.rowRefs ? (row) => exportedRows.add(row.ref) : undefined,
      );
      const relevantOperations = history?.operations.map((operation) => {
        const patches = operation.patches.filter(
          (patch) => exportedRows.has(patch.row) && q.fields.includes(patch.field),
        );
        return patches.length || operation.reset
          ? { ...operation, patches }
          : { ...operation, patches: [], author: '', reason: '' };
      });
      downloadText(
        'geolab-table-manifest.json',
        JSON.stringify(
          {
            version: 1,
            query: { ...q, rowRefs: q.rowRefs ? [...exportedRows] : undefined },
            fields: schema.fields.filter((f) => q.fields.includes(f.ref)),
            decimal: schema.decimal,
            normalizedDecimal: '.',
            columns: ['RowRef', ...headers],
            valueMode: exportMode,
            history: history
              ? { current: schema.revision, operations: relevantOperations, redo: [] }
              : undefined,
          },
          null,
          2,
        ),
        'application/json',
      );
    } catch (e) {
      setError(String((e as Error).message ?? e));
    } finally {
      setExporting(false);
      controller.current = null;
    }
  }
  return (
    <div className="workspace-table">
      <MissingFields names={missing} />
      <div className="dock-controls workspace-table-toolbar">
        <Button
          small
          icon="filter"
          onClick={() => setSection(section === 'filters' ? '' : 'filters')}
        >
          {t('Filters')}
          {applied.length ? ' (' + applied.length + ')' : ''}
        </Button>
        <Button
          small
          icon="column-layout"
          onClick={() => setSection(section === 'columns' ? '' : 'columns')}
        >
          {t('Columns')}
        </Button>
        {sort.length > 0 && (
          <>
            <span>
              {t('Sorted by')}{' '}
              {sort.map((s) => schema.fields.find((f) => f.ref === s.field)?.name).join(', ')}
            </span>
            <Button
              small
              minimal
              aria-label={t('Clear sorting')}
              icon="cross"
              onClick={() => {
                setSort([]);
                movePage(0);
              }}
            />
          </>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={onlySelected}
            onChange={(e) => {
              setOnlySelected(e.target.checked);
              movePage(0);
              setRange(undefined);
            }}
          />
          {t('Show selected rows only')}
        </label>
        <label>
          {t('Values')}
          <HTMLSelect value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="effective">{t('Effective values')}</option>
            <option value="original">{t('Original values')}</option>
            <option value="normalized">{t('Normalized values')}</option>
            <option value="both">{t('Original and normalized')}</option>
          </HTMLSelect>
        </label>
        <label>
          {t('Decimals')}
          <HTMLSelect value={digits} onChange={(e) => setDigits(e.target.value)}>
            <option value="">{t('Exact')}</option>
            {[0, 1, 2, 3, 4, 6, 10].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </HTMLSelect>
        </label>
        <Button small disabled={!range} onClick={() => void copy()}>
          {t('Copy range')}
        </Button>
        <label className="check">
          <input
            type="checkbox"
            checked={includeHeaders}
            onChange={(e) => setIncludeHeaders(e.target.checked)}
          />
          {t('Include copy headers')}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={safeCopy}
            onChange={(e) => setSafeCopy(e.target.checked)}
          />
          {t('Spreadsheet-safe copy')}
        </label>
        <Button small disabled={!exportable || exporting} onClick={() => setExportOpen(true)}>
          {t('Export table')}
        </Button>
        {exporting && (
          <Button small onClick={() => controller.current?.abort()}>
            {t('Cancel')}
          </Button>
        )}
        <span className="workspace-table-spacer" />
        <span className="note" aria-live="polite">
          {result?.matched ?? 0} / {result?.total ?? 0} {t('rows')}
        </span>
      </div>
      {!corrections && <p className="note">{t('Read-only measurements')}</p>}
      {corrections && (
        <div className="dock-controls">
          <span>
            {t('Revision')}:{' '}
            <span title={schema.revision}>
              {schema.revision === 'original' ? t('Original values') : schema.revision.slice(0, 8)}
            </span>
          </span>
          <Button
            small
            disabled={!canEdit}
            onClick={() => {
              setEditValue(correctionTargets[0].cell.effective);
              setEditing(true);
            }}
          >
            {t('Correct cells')}
          </Button>
          <Button
            small
            disabled={corrections.history.current === 'original'}
            onClick={() => {
              try {
                corrections.undo();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            {t('Undo')}
          </Button>
          <Button
            small
            disabled={!corrections.history.redo.length}
            onClick={() => {
              try {
                corrections.redo();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            {t('Redo')}
          </Button>
          <Button
            small
            disabled={corrections.history.current === 'original'}
            onClick={() => {
              if (window.confirm(t('Reset corrections for this source?'))) corrections.reset();
            }}
          >
            {t('Reset corrections')}
          </Button>
          <Button small onClick={() => setHistoryOpen(true)}>
            {t('History')}
          </Button>
        </div>
      )}
      {section === 'filters' && (
        <>
          <SelectionFilters
            source={{
              table,
              decimal: schema.decimal,
              manualCategories: disk,
              domains: schema.fields.map((f) => f.analysisUnit),
            }}
            filters={draft}
            update={setDraft}
          />
          <Button small onClick={apply}>
            {t('Apply filters')}
          </Button>
          <Button
            small
            onClick={() => {
              setDraft([]);
              setApplied([]);
              movePage(0);
            }}
          >
            {t('Clear filters')}
          </Button>
          {saveFilters && (
            <Button small disabled={!applied.length} onClick={() => saveFilters(applied)}>
              {t('Save filters as subset')}
            </Button>
          )}
        </>
      )}
      {section === 'columns' && (
        <div className="workspace-table-columns">
          <Button
            small
            onClick={() => {
              setOrder(schema.fields.map((_, i) => i));
              setHidden([]);
              setWidths({});
              setRange(undefined);
            }}
          >
            {t('Reset columns')}
          </Button>
          <ul aria-label={t('Column order')}>
            {order.map((i, n) => (
              <li key={i}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!hidden.includes(i)}
                    disabled={visible.length === 1 && !hidden.includes(i)}
                    onChange={() => {
                      setHidden((old) =>
                        old.includes(i) ? old.filter((x) => x !== i) : [...old, i],
                      );
                      setRange(undefined);
                    }}
                  />
                  {schema.fields[i].name}
                </label>
                <label>
                  {t('Width')}
                  <input
                    type="number"
                    min="60"
                    max="600"
                    value={widths[i] ?? 120}
                    onChange={(e) =>
                      setWidths((old) => ({
                        ...old,
                        [i]: Math.max(60, Math.min(600, Number(e.target.value) || 120)),
                      }))
                    }
                  />
                </label>
                {([-1, 1] as const).map((d) => (
                  <Button
                    small
                    minimal
                    key={d}
                    icon={d < 0 ? 'chevron-up' : 'chevron-down'}
                    aria-label={
                      t(d < 0 ? 'Move column up: ' : 'Move column down: ') + schema.fields[i].name
                    }
                    disabled={n + d < 0 || n + d >= order.length}
                    onClick={() => {
                      const next = [...order];
                      [next[n], next[n + d]] = [next[n + d], next[n]];
                      setOrder(next);
                      setRange(undefined);
                    }}
                  />
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p role="alert">{t(error)}</p>}
      {rangeNotice && (
        <p className="note" role="status">
          {t('Cell range cleared because the view changed.')}
        </p>
      )}
      {shown.length ? (
        <div
          className="table-scroll project-data-table"
          role="region"
          aria-label={t('Table rows')}
          tabIndex={0}
        >
          <table
            ref={grid}
            onPointerUp={() => {
              drag.current = undefined;
            }}
            onPointerLeave={() => {
              drag.current = undefined;
            }}
            onKeyDown={(e) => {
              if ((e.target as HTMLElement).tagName !== 'TD') return;
              const key = e.key;
              if (key === 'Escape') {
                setRange(undefined);
                return;
              }
              if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'c') {
                e.preventDefault();
                void copy();
                return;
              }
              if (
                corrections &&
                (e.ctrlKey || e.metaKey) &&
                ['z', 'y'].includes(key.toLowerCase())
              ) {
                e.preventDefault();
                if (key.toLowerCase() === 'y' || e.shiftKey) corrections.redo();
                else corrections.undo();
                return;
              }
              if (!range) return;
              let r = range.endRow,
                c = range.endColumn;
              if (key === 'ArrowUp') r--;
              else if (key === 'ArrowDown') r++;
              else if (key === 'ArrowLeft') c--;
              else if (key === 'ArrowRight') c++;
              else return;
              e.preventDefault();
              focusCell(
                Math.max(0, Math.min(shown.length - 1, r)),
                Math.max(0, Math.min(visible.length - 1, c)),
                e.shiftKey,
              );
            }}
          >
            <thead>
              <tr>
                <th className="workspace-row-selection">{t('Selection')}</th>
                {visible.map((i) => {
                  const ref = schema.fields[i].ref,
                    s = sort.find((s) => s.field === ref);
                  return (
                    <th
                      key={i}
                      style={widths[i] ? { minWidth: widths[i], width: widths[i] } : undefined}
                      aria-sort={s?.direction}
                    >
                      <button
                        onClick={(e) => {
                          const next =
                            s?.direction === 'ascending'
                              ? { field: ref, direction: 'descending' as const }
                              : s
                                ? null
                                : { field: ref, direction: 'ascending' as const };
                          setSort((old) => [
                            ...(e.shiftKey ? old.filter((s) => s.field !== ref) : []),
                            ...(next ? [next] : []),
                          ]);
                          movePage(0);
                        }}
                      >
                        {header(i)}
                        {s ? (s.direction === 'ascending' ? ' ↑' : ' ↓') : ''}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, r) => (
                <TableRow
                  key={row.ref}
                  row={row}
                  index={r}
                  visible={visible}
                  selected={selected.has(row.ref)}
                  category={category?.(row.ref)}
                  disk={disk}
                  inspectable={!!inspect}
                  bounds={bounds}
                  display={display}
                  actions={rowActions}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p role="status">
          {t(
            onlySelected ? 'No selected rows in this view.' : 'No rows match the applied filters.',
          )}
        </p>
      )}
      <div className="dock-controls workspace-table-pages">
        <Button small disabled={!page} onClick={() => movePage(page - 1)}>
          {t('Previous')}
        </Button>
        <span>
          {t('Page ')}
          {page + 1} / {pages}
        </span>
        <Button small disabled={page + 1 >= pages} onClick={() => movePage(page + 1)}>
          {t('Next')}
        </Button>
        <label>
          {t('Rows per page')}
          <HTMLSelect
            value={size}
            aria-label={t('Rows per page')}
            onChange={(e) => {
              setSize(Number(e.target.value));
              movePage(0);
            }}
            options={[20, 50, 100]}
          />
        </label>
        <span>
          {chosen().length} {countLabel(language,'selectedCells',chosen().length)}
        </span>
      </div>
      {manual !== undefined && (
        <Dialog isOpen title={t('Copy range')} onClose={() => setManual(undefined)}>
          <DialogBody>
            <textarea readOnly value={manual} rows={8} onFocus={(e) => e.target.select()} />
          </DialogBody>
          <DialogFooter
            actions={<Button onClick={() => setManual(undefined)}>{t('Close')}</Button>}
          />
        </Dialog>
      )}
      {editing && corrections && (
        <Dialog isOpen title={t('Correct cells')} onClose={() => setEditing(false)}>
          <DialogBody>
            <p>
              {correctionTargets.length} {countLabel(language,'selectedCells',correctionTargets.length)}
            </p>
            <p>
              {correctionTargets.map((c) => `${c.cell.effective} ${c.cell.unit ?? ''}`).join(' · ')}
            </p>
            <label>
              {t('New value')}
              <input value={editValue} onChange={(e) => setEditValue(e.target.value)} />
            </label>
            <label>
              {t('Author')}
              <input value={author} onChange={(e) => setAuthor(e.target.value)} />
            </label>
            <label>
              {t('Reason')}
              <input value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {error && <p role="alert">{t(error)}</p>}
          </DialogBody>
          <DialogFooter
            actions={
              <Button
                onClick={() => {
                  try {
                    corrections.apply(
                      correctionTargets.map((c) => ({
                        row: c.row,
                        field: c.field,
                        value: editValue,
                      })),
                      author,
                      reason,
                    );
                    setEditing(false);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                {t('Confirm correction')}
              </Button>
            }
          />
        </Dialog>
      )}
      {historyOpen && corrections && (
        <Dialog isOpen title={t('History')} onClose={() => setHistoryOpen(false)}>
          <DialogBody>
            <Button onClick={() => corrections.choose('original')}>{t('Original values')}</Button>
            {corrections.history.operations.map((op) => (
              <div key={op.id}>
                <Button
                  onClick={() => {
                    try {
                      corrections.choose(op.revision);
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  {op.revision}
                </Button>{' '}
                {op.author}: {op.reason}
                <p>
                  {op.patches
                    .map((p) => `${p.previousValue} → ${p.newValue} ${unitLabel(p.unit ?? '')}`)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </DialogBody>
        </Dialog>
      )}
      {exportOpen && (
        <Dialog isOpen title={t('Export table')} onClose={() => setExportOpen(false)}>
          <DialogBody>
            <div className="export-fields">
              <label>
                {t('File contents')}
                <select
                  value={exportPlain ? 'plain' : 'traced'}
                  onChange={(e) => setExportPlain(e.target.value === 'plain')}
                >
                  <option value="plain">{t('Plain table')}</option>
                  <option value="traced">{t('With origin of every value')}</option>
                </select>
              </label>
              {exportPlain && <CsvFields format={csv} setFormat={setCsv} />}
            </div>
            {!exportPlain && (
              <p className="note">
                {t('Five columns for every field and a second file that describes them.')}
              </p>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={exportAll}
                onChange={(e) => setExportAll(e.target.checked)}
              />
              {t('Full source')}
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={exportFields}
                onChange={(e) => setExportFields(e.target.checked)}
              />
              {t('All fields')}
            </label>
            <label>
              {t('Values')}
              <HTMLSelect
                value={exportMode}
                onChange={(e) => setExportMode(e.target.value)}
                options={[
                  { value: 'effective', label: t('Effective values') },
                  { value: 'original', label: t('Original values') },
                  { value: 'normalized', label: t('Normalized values') },
                ]}
              />
            </label>
            <p>{t('Export contains exact values. Review spreadsheet formula interpretation.')}</p>
          </DialogBody>
          <DialogFooter
            actions={<Button onClick={() => void saveTable()}>{t('Export table')}</Button>}
          />
        </Dialog>
      )}
    </div>
  );
}

type TableRowData = TableResult['rows'][number];
type Bounds = { r0: number; r1: number; c0: number; c1: number };
type Point = { x: number; y: number };

type RowActions = {
  toggle: (row: TableRowData) => void;
  select: (index: number, extend: boolean, add: boolean) => void;
  inspect: (row: TableRowData, fields?: number[]) => void;
  press: (row: number, column: number, extend: boolean, at: Point) => void;
  enter: (row: number, column: number, at: Point) => void;
};
const TableRow = memo(function TableRow({
  row,
  index,
  visible,
  selected,
  category,
  disk,
  inspectable,
  bounds,
  display,
  actions,
}: {
  row: TableRowData;
  index: number;
  visible: number[];
  selected: boolean;
  category?: { color: string; name: string };
  disk?: boolean;
  inspectable: boolean;
  bounds?: Bounds;
  display: (cell: Cell) => string;
  actions: { current: RowActions };
}) {
  const t = useTranslation();
  return (
    <tr data-row-id={row.ordinal} data-selected={selected}>
      <td className="workspace-row-selection">
        <div className="workspace-row-actions">
          <input
            type="checkbox"
            aria-label={
              t(disk ? 'Select row' : 'Select source row ') + (disk ? ' ' : '') + row.ordinal
            }
            checked={selected}
            onChange={() => actions.current.toggle(row)}
          />
          <button
            type="button"
            className="secondary"
            onClick={(e) => actions.current.select(index, e.shiftKey, e.ctrlKey || e.metaKey)}
          >
            {row.ordinal}
          </button>
          {category && (
            <span
              title={category.name}
              aria-label={category.name}
              className="workspace-category-color"
              style={{ backgroundColor: category.color }}
            />
          )}
          {inspectable && (
            <Button
              small
              minimal
              icon="search"
              aria-label={t('Inspect source record') + ' ' + row.ordinal}
              onClick={() => actions.current.inspect(row)}
            />
          )}
        </div>
      </td>
      {visible.map((i, c) => {
        const cell = row.cells[i],
          active =
            !!bounds &&
            index >= bounds.r0 &&
            index <= bounds.r1 &&
            c >= bounds.c0 &&
            c <= bounds.c1;
        return (
          <td
            key={i}
            data-cell={`${index}:${c}`}
            data-range={active}
            tabIndex={0}
            title={`${cell.raw} ${cell.unit ?? ''} · ${cell.value ?? ''} ${cell.analysisUnit ?? ''} · ${t(cell.status)}`}
            onPointerDown={(e) => {
              if (e.button === 0)
                actions.current.press(index, c, e.shiftKey, { x: e.clientX, y: e.clientY });
            }}
            onPointerEnter={(e) => actions.current.enter(index, c, { x: e.clientX, y: e.clientY })}
            onDoubleClick={() => actions.current.inspect(row, [i])}
          >
            {display(cell) || '—'}
            {cell.raw !== cell.effective && (
              <span className="note" title={t('Corrected')}>
                *
              </span>
            )}
          </td>
        );
      })}
    </tr>
  );
});
