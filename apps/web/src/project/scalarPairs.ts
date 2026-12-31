import {strictScalarPair} from '../../../../src/geolab/crossplot_query.ts';
import {measurementGroups} from '../scientificQuery.ts';
import type {QueryInput} from '../scientificQuery.ts';
import type {Field, PanelSettings} from './contract';

/** Comparable single-value measurements: one property, method, protocol and set of conditions. */
export type ScalarGroup = {id: string; /** The same group in a session chart. */ key: string; field: number; property: string; label: string; samples: number;
  measurements: ReadonlyMap<string, readonly string[]>};
export type ScalarMeasurement = [ordinal: string, sample: string, group: string];

const prefix = 'group:';
export const isScalarGroup = (series: string, method: string) => !method && series.startsWith(prefix);

/** A group choice is stored in the series setting. An empty method keeps it apart from real series. */
export const pairsBySample = (settings: PanelSettings) =>
  isScalarGroup(settings.xSeries, settings.xMethod) && isScalarGroup(settings.ySeries, settings.yMethod);

async function groupId(key: string) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return prefix + Array.from(hash.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
}

export class ScalarPairs {
  private readonly shared = new Map<string, number>();

  readonly groups: readonly ScalarGroup[];
  private readonly columns: readonly Field[];

  private constructor(groups: readonly ScalarGroup[], columns: readonly Field[]) {this.groups = groups; this.columns = columns;}

  /** `fieldOf` and the ordinals follow the position of each result in the release. */
  static async create(data: QueryInput, fieldOf: readonly number[], columns: readonly Field[]) {
    const positions = new Map(data.results.map((row, index) => [row, index]));
    const source = measurementGroups(data).groups;
    const repeated = new Set(source.map(group => group.label).filter((label, index, all) => all.indexOf(label) !== index));
    const groups = await Promise.all(source.map(async (group): Promise<ScalarGroup> => {
      const measurements = new Map<string, string[]>();
      for (const row of group.rows) {
        const sample = String(row.sample_id), ordinal = String(positions.get(row)! + 1);
        const known = measurements.get(sample);
        if (known) known.push(ordinal);
        else measurements.set(sample, [ordinal]);
      }
      return {id: await groupId(group.key), key: group.key, field: fieldOf[positions.get(group.rows[0])!], property: group.property,
        label: repeated.has(group.label) && group.context ? group.label + ' · ' + group.context : group.label,
        samples: measurements.size, measurements};
    }));
    return new ScalarPairs(groups.filter(group => columns[group.field].mapping), columns);
  }

  *rows(): Iterable<ScalarMeasurement> {
    for (const group of this.groups) for (const [sample, ordinals] of group.measurements)
      for (const ordinal of ordinals) yield [ordinal, sample, group.id];
  }

  group(id: string) {return this.groups.find(group => group.id === id);}

  /** Samples with exactly one measurement in each group. */
  private pairCount(x: ScalarGroup, y: ScalarGroup) {
    const key = x.id + y.id;
    let count = this.shared.get(key);
    if (count === undefined) {
      count = 0;
      for (const [sample, left] of x.measurements)
        if (strictScalarPair(left, y.measurements.get(sample) ?? []).status === 'eligible') count++;
      this.shared.set(key, count);
    }
    return count;
  }

  private best(xs: readonly ScalarGroup[], ys: readonly ScalarGroup[]) {
    let found: {x: ScalarGroup; y: ScalarGroup; count: number} | undefined;
    for (const x of xs) for (const y of ys) {
      if (x.id === y.id) continue;
      const count = this.pairCount(x, y);
      if (!found || count > found.count) found = {x, y, count};
    }
    return found;
  }

  /** The group of a color field with the most samples. */
  largest(field: number) {
    return this.groups.filter(group => group.field === field)
      .reduce<ScalarGroup | undefined>((best, group) => !best || group.samples > best.samples ? group : best, undefined);
  }

  /** Completes settings that name no series: porosity and permeability first, then the pair with the most samples. */
  resolve(settings: PanelSettings): PanelSettings {
    if (settings.experiment || settings.xMethod || settings.yMethod ||
        [settings.xSeries, settings.ySeries].some(series => series && !series.startsWith(prefix))) return settings;
    const property = (name: string) => this.groups.filter(group => group.property === name);
    const candidates = (field: number, id: string) => {
      const exact = this.group(id);
      return exact?.field === field ? [exact] : this.groups.filter(group => group.field === field);
    };
    let pair;
    if (this.columns[settings.x]?.mapping && this.columns[settings.y]?.mapping) {
      pair = this.best(candidates(settings.x, settings.xSeries), candidates(settings.y, settings.ySeries));
    } else {
      for (const name of ['absolute_permeability', 'apparent_permeability']) {
        pair = this.best(property('porosity'), property(name));
        if (pair?.count) break;
      }
      pair ??= this.best(this.groups.slice(0, 1), this.groups.slice(1));
    }
    return pair ? {...settings, x: pair.x.field, y: pair.y.field, xSeries: pair.x.id, ySeries: pair.y.id} :
      {...settings, xSeries: '', ySeries: ''};
  }
}
