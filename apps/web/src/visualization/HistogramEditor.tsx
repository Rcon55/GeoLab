import {useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {HTMLSelect} from '@blueprintjs/core';
import {distribution} from '../data';
import type {Decimal, Table} from '../data';
import {HistogramChart} from './charts';
import {histogramDistribution, histogramSamples} from './histogram';
import type {HistogramComparison} from './histogram';
import {AxisRange} from './ScalePanel';
import type {Bounds, Scale} from './scales';

type Props = {
  table: Table;
  decimal: Decimal;
  initialColumn?: number;
  settingsTarget?: HTMLElement;
  showStatistics?: boolean;
};

export default function HistogramEditor({table, decimal, initialColumn = 0, settingsTarget, showStatistics}: Props) {
  const [column, setColumn] = useState(initialColumn);
  const [bins, setBins] = useState(20);
  const [xScale, setXScale] = useState<Scale>('linear');
  const [yScale, setYScale] = useState<Scale>('linear');
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [gap, setGap] = useState(12);
  const [cumulative, setCumulative] = useState(false);
  const [groupColumn, setGroupColumn] = useState(-1);
  const [groupA, setGroupA] = useState<string>();
  const [groupB, setGroupB] = useState<string>();
  const groups = useMemo(() => groupColumn < 0 ? [] :
    Array.from(new Set(table.rows.map(row => row[groupColumn] ?? ''))).sort(), [table, groupColumn]);
  const comparison = useMemo<HistogramComparison | undefined>(() => {
    if (groupColumn < 0 || groups.length < 2) return;
    const a = groupA !== undefined && groups.includes(groupA) ? groupA : groups[0];
    const b = groupB !== undefined && groups.includes(groupB) && groupB !== a ? groupB : groups.find(value => value !== a)!;
    return {column: groupColumn, groups: [a, b]};
  }, [groupColumn, groups, groupA, groupB]);
  const samples = useMemo(() => histogramSamples(table, column, decimal, comparison), [table, column, decimal, comparison]);
  const result = useMemo(() => histogramDistribution(samples, xScale, bins, bounds), [samples, xScale, bins, bounds]);
  const statistics = useMemo(() => showStatistics ? distribution(table, column, decimal, bins) : null, [table, column, decimal, bins, showStatistics]);
  const title = table.headers[column];
  const columnLabel = settingsTarget ? 'Histogram column' : 'Distribution column';
  const columns = table.headers.map((header, index) => ({label: header, value: index}));
  const groupOptions = groups.map((value, index) => ({label: value || '(Blank)', value: index}));
  const scales = [{label: 'Linear', value: 'linear'}, {label: 'Logarithmic', value: 'log'}];

  const controls = <div className="chart-side histogram-settings">
    <details open><summary>Data &amp; bars</summary>
      <label>{columnLabel}<HTMLSelect aria-label={columnLabel} options={columns} value={column}
        onChange={event => {setColumn(Number(event.target.value)); setBounds(null);}}/></label>
      <label>Compare groups by<HTMLSelect aria-label="Compare groups by" options={[{label: 'Off', value: -1}, ...columns]} value={groupColumn}
        onChange={event => {setGroupColumn(Number(event.target.value)); setGroupA(undefined); setGroupB(undefined);}}/></label>
      {comparison && <>
        <label>Group A<HTMLSelect aria-label="Group A" options={groupOptions} value={groups.indexOf(comparison.groups[0])}
          onChange={event => setGroupA(groups[Number(event.target.value)])}/></label>
        <label>Group B<HTMLSelect aria-label="Group B" options={groupOptions.filter(option => groups[option.value] !== comparison.groups[0])}
          value={groups.indexOf(comparison.groups[1])} onChange={event => setGroupB(groups[Number(event.target.value)])}/></label>
      </>}
      {groupColumn >= 0 && !comparison && <p className="note">Choose a column with at least two groups.</p>}
      <label>Histogram bins<HTMLSelect aria-label="Histogram bin count" options={[5, 10, 20, 30, 50, 100]} value={bins}
        onChange={event => setBins(Number(event.target.value))}/></label>
      <label>Bar gap ({gap}%)<input type="range" aria-label="Bar gap" min="0" max="60" step="1" value={gap}
        onChange={event => setGap(Number(event.target.value))}/></label>
      <label className="check"><input type="checkbox" checked={cumulative} onChange={event => setCumulative(event.target.checked)}/> Show cumulative percent</label>
    </details>
    <details open><summary>Histogram axes</summary>
      <label>Histogram X scale<HTMLSelect aria-label="Histogram X scale" options={scales} value={xScale}
        onChange={event => {setXScale(event.target.value as Scale); setBounds(null);}}/></label>
      <label>Histogram Y scale<HTMLSelect aria-label="Histogram Y scale" options={scales} value={yScale}
        onChange={event => setYScale(event.target.value as Scale)}/></label>
      <div className="scale-panel"><AxisRange name="X" label={title} scale={xScale} automatic={result.automatic} manual={bounds} onChange={setBounds}/></div>
    </details>
  </div>;

  return <div className="histogram-editor">
    {settingsTarget ? createPortal(controls, settingsTarget) : controls}
    <div>
      <ul className="histogram-counts" aria-label="Histogram sample counts">
        {result.series.map(series => <li key={series.name}>{series.name}: {series.count} plotted
          {series.missing > 0 && ' · ' + series.missing + ' missing or nonnumeric'}
          {series.nonpositive > 0 && ' · ' + series.nonpositive + ' nonpositive'}
          {series.outside > 0 && ' · ' + series.outside + ' outside X range'}
        </li>)}
      </ul>
      {result.series.some(series => series.count > 0) ?
        <HistogramChart series={result.series} bounds={result.bounds} label={title} xScale={xScale} yScale={yScale} gap={gap} cumulative={cumulative}/> :
        <p className="note">No numeric values in the current groups and X range.</p>}
      {cumulative && <p className="note">Cumulative percentages use the plotted values in each group.</p>}
      {!!statistics?.count && <div className="table-scroll"><table>
        <caption>Column quantiles for the current row selection, in source units</caption>
        <thead><tr>{['P05', 'P25', 'Median', 'P75', 'P95'].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody><tr>{statistics.quantiles.map((value, index) => <td key={index}>{Number(value.toPrecision(6))}</td>)}</tr></tbody>
      </table></div>}
    </div>
  </div>;
}
