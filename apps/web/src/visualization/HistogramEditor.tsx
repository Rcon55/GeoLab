import {useTranslation} from '../i18n';
import {useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {HTMLSelect} from '@blueprintjs/core';
import {distribution} from '../data';
import type {Decimal, Table} from '../data';
import {HistogramChart} from './charts';
import {histogramDistribution, histogramSamples} from './histogram';
import type {HistogramComparison} from './histogram';
import {useKept} from './useKept';
import {fieldCodec} from '../workspace/chartSettings';
import type {KeptSettings} from '../workspace/chartSettings';
import {AxisRange} from './ScalePanel';
import type {Bounds, Scale} from './scales';
import type {ValueLine} from '../models/shaleModel';

type Props = {
  /** Settings of the chart object with the identities of its columns. */
  kept?: KeptSettings;
  fields?: readonly string[];
  table: Table;
  decimal: Decimal;
  initialColumn?: number;
  settingsTarget?: HTMLElement;
  showStatistics?: boolean;
  /** Constants of a model, by column. */
  lines?: readonly ValueLine[];
  onColumn?: (column: number) => void;
};

export default function HistogramEditor({kept, fields, table, decimal, initialColumn = 0, settingsTarget, showStatistics, lines, onColumn}: Props) {
  const t = useTranslation();
  const [column, setColumn] = useState(initialColumn);
  const [bins, setBins] = useKept(kept,'bins',20);
  const [xScale, setXScale] = useKept<Scale>(kept,'xScale','linear');
  const [yScale, setYScale] = useKept<Scale>(kept,'yScale','linear');
  const [bounds, setBounds] = useKept<Bounds | null>(kept,'bounds',null);
  const [gap, setGap] = useKept(kept,'gap',12);
  const [cumulative, setCumulative] = useKept(kept,'cumulative',false);
  const [groupColumn, setGroupColumn] = useKept(kept,'groupColumn',-1,fieldCodec((fields??[]).map((ref,index)=>({ref,name:table.headers[index]}))));
  const [groupA, setGroupA] = useKept<string | undefined>(kept,'groupA',undefined);
  const [groupB, setGroupB] = useKept<string | undefined>(kept,'groupB',undefined);
  const groups = useMemo(() => groupColumn < 0 ? [] :
    Array.from(new Set(table.rows.map(row => row[groupColumn] ?? ''))).sort(), [table, groupColumn]);
  const comparison = useMemo<HistogramComparison | undefined>(() => {
    if (groupColumn < 0 || groups.length < 2) return;
    const a = groupA !== undefined && groups.includes(groupA) ? groupA : groups[0];
    const b = groupB !== undefined && groups.includes(groupB) && groupB !== a ? groupB : groups.find(value => value !== a)!;
    return {column: groupColumn, groups: [a, b]};
  }, [groupColumn, groups, groupA, groupB]);
  const samples = useMemo(() => histogramSamples(table, column, decimal, comparison, {all: t('All rows'), blank: t('(Blank)')}), [table, column, decimal, comparison, t]);
  const result = useMemo(() => histogramDistribution(samples, xScale, bins, bounds), [samples, xScale, bins, bounds]);
  // Limits belong to the unit in the header. A new unit starts from automatic limits.
  const [boundedColumn, setBoundedColumn] = useKept<string | undefined>(kept,'boundedColumn',table.headers[column]);
  if (boundedColumn !== table.headers[column]) {
    setBoundedColumn(table.headers[column]);
    setBounds(null);
  }
  const statistics = useMemo(() => showStatistics ? distribution(table, column, decimal, bins) : null, [table, column, decimal, bins, showStatistics]);
  const shownLines = useMemo(() => lines?.filter(line => line.column === column), [lines, column]);
  const title = table.headers[column];
  const columnLabel = t(settingsTarget ? 'Histogram column' : 'Distribution column');
  const columns = table.headers.map((header, index) => ({label: header, value: index}));
  const groupOptions = groups.map((value, index) => ({label: value || t('(Blank)'), value: index}));
  const scales = [{label: t('Linear'), value: 'linear'}, {label: t('Logarithmic'), value: 'log'}];

  const controls = <div className="chart-side histogram-settings">
    <details open><summary>{t('Data & bars')}</summary>
      <label>{columnLabel}<HTMLSelect aria-label={columnLabel} options={column < 0 ? [{label: t('Choose column'), value: -1}, ...columns] : columns} value={column}
        onChange={event => {setColumn(Number(event.target.value)); onColumn?.(Number(event.target.value)); setBounds(null);}}/></label>
      <label>{t('Compare groups by')}<HTMLSelect aria-label={t('Compare groups by')} options={[{label: t('Off'), value: -1}, ...columns]} value={groupColumn}
        onChange={event => {setGroupColumn(Number(event.target.value)); setGroupA(undefined); setGroupB(undefined);}}/></label>
      {comparison && <>
        <label>{t('Group A')}<HTMLSelect aria-label={t('Group A')} options={groupOptions} value={groups.indexOf(comparison.groups[0])}
          onChange={event => setGroupA(groups[Number(event.target.value)])}/></label>
        <label>{t('Group B')}<HTMLSelect aria-label={t('Group B')} options={groupOptions.filter(option => groups[option.value] !== comparison.groups[0])}
          value={groups.indexOf(comparison.groups[1])} onChange={event => setGroupB(groups[Number(event.target.value)])}/></label>
      </>}
      {groupColumn >= 0 && !comparison && <p className="note">{t('Choose a column with at least two groups.')}</p>}
      <label>{t('Histogram bins')}<HTMLSelect aria-label={t('Histogram bin count')} options={[5, 10, 20, 30, 50, 100]} value={bins}
        onChange={event => setBins(Number(event.target.value))}/></label>
      <label>{t('Bar gap')} ({gap}%)<input type="range" aria-label={t('Bar gap')} min="0" max="60" step="1" value={gap}
        onChange={event => setGap(Number(event.target.value))}/></label>
      <label className="check"><input type="checkbox" checked={cumulative} onChange={event => setCumulative(event.target.checked)}/>{t(' Show cumulative percent')}</label>
    </details>
    <details open><summary>{t('Histogram axes')}</summary>
      <label>{t('Histogram X scale')}<HTMLSelect aria-label={t('Histogram X scale')} options={scales} value={xScale}
        onChange={event => {setXScale(event.target.value as Scale); setBounds(null);}}/></label>
      <label>{t('Histogram Y scale')}<HTMLSelect aria-label={t('Histogram Y scale')} options={scales} value={yScale}
        onChange={event => setYScale(event.target.value as Scale)}/></label>
      <div className="scale-panel"><AxisRange name="X" label={title} scale={xScale} automatic={result.automatic} manual={bounds} onChange={setBounds}/></div>
    </details>
  </div>;

  return <div className="histogram-editor">
    {settingsTarget ? createPortal(controls, settingsTarget) : controls}
    <div>
      <ul className="histogram-counts" aria-label={t('Histogram sample counts')}>
        {result.series.map(series => <li key={series.name}>{series.name}: {series.count}{t(' plotted')}
          {series.missing > 0 && ' · ' + series.missing + t(' missing or nonnumeric')}
          {series.nonpositive > 0 && ' · ' + series.nonpositive + t(' nonpositive')}
          {series.outside > 0 && ' · ' + series.outside + t(' outside X range')}
        </li>)}
      </ul>
      {result.series.some(series => series.count > 0) ?
        <HistogramChart series={result.series} bounds={result.bounds} label={title} xScale={xScale} yScale={yScale} gap={gap} cumulative={cumulative} lines={shownLines}/> :
        <p className="note">{t('No numeric values in the current groups and X range.')}</p>}
      {cumulative && <p className="note">{t('Cumulative percentages use the plotted values in each group.')}</p>}
      {!!statistics?.count && <div className="table-scroll"><table>
        <caption>{t(settingsTarget ? 'Column quantiles of the rows in this chart, in the units of the axis' : 'Column quantiles for the current row selection, in source units')}</caption>
        <thead><tr>{['P05', 'P25', t('Median'), 'P75', 'P95'].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody><tr>{statistics.quantiles.map((value, index) => <td key={index}>{Number(value.toPrecision(6))}</td>)}</tr></tbody>
      </table></div>}
    </div>
  </div>;
}
