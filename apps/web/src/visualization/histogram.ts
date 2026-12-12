import {numberCell} from '../data.ts';
import type {Decimal, Table} from '../data.ts';
import {autoBounds, axisHistogram} from './scales.ts';
import type {Bounds, Scale} from './scales.ts';

export type HistogramSamples = {name: string; values: number[]; missing: number};
export type HistogramComparison = {column: number; groups: [string, string]};

export function histogramSamples(table: Table, column: number, decimal: Decimal, comparison?: HistogramComparison,
  labels = {all: 'All rows', blank: '(Blank)'}) {
  const samples: HistogramSamples[] = comparison
    ? comparison.groups.map((value, index) => ({
        name: (index === 0 ? 'A · ' : 'B · ') + (value || labels.blank),
        values: [],
        missing: 0,
      }))
    : [{name: labels.all, values: [], missing: 0}];

  for (const row of table.rows) {
    const group = comparison ? comparison.groups.indexOf(row[comparison.column] ?? '') : 0;
    if (group === -1) continue;
    const value = numberCell(row[column] ?? '', decimal);
    if (value === null) samples[group].missing++;
    else samples[group].values.push(value);
  }
  return samples;
}

export function histogramDistribution(samples: HistogramSamples[], scale: Scale, binCount: number, manual: Bounds | null) {
  const valid = samples.map(sample => scale === 'log' ? sample.values.filter(value => value > 0) : sample.values);
  let min = Infinity, max = -Infinity;
  for (const values of valid) {
    for (const value of values) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }
  const automatic = min < max ? {min, max} : autoBounds([min], scale);
  const bounds = manual ?? automatic;
  const series = samples.map((sample, index) => {
    const bins = axisHistogram(valid[index], bounds, scale, binCount);
    const count = bins.reduce((sum, bin) => sum + bin.count, 0);
    let running = 0;
    const cumulative = count ? bins.map(bin => {
      running += bin.count;
      return [bin.upper, 100 * running / count] as [number, number];
    }) : [];
    return {
      name: sample.name, bins, count, cumulative, missing: sample.missing,
      nonpositive: sample.values.length - valid[index].length,
      outside: valid[index].length - count,
    };
  });
  return {series, bounds, automatic};
}

export type HistogramSeries = ReturnType<typeof histogramDistribution>['series'][number];
