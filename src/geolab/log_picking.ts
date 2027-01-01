/**
 * Bed boundaries that a person marks on a log, and readings of curves in beds.
 * `log_picking.py` is the reference; both run on `tests/fixtures/log_picking.json`.
 * N boundaries make N - 1 beds. Nothing lies above the first boundary or below the last one.
 * Depths are metres on the scale of the log file. No function changes its arguments or the curves.
 */
export type Boundary = {id: string; depth: number};
/** A bed between two boundaries. Its properties follow the identity, not the number. */
export type Bed = {id: string; name: string; rock: string | null; note: string; /** Left out of the interpretation. */ skip: boolean};
export type Layers = {boundaries: readonly Boundary[]; beds: readonly Bed[]};
export const noLayers: Layers = {boundaries: [], beds: []};

/** A boundary that cannot stand where it was asked for. */
export class PickingError extends Error {}
const refuse = (message: string): never => {throw new PickingError(message);};

/** Refuses a wrong count, a wrong order and repeated identities. */
export function checkLayers({boundaries, beds}: Layers) {
  if (beds.length !== Math.max(0, boundaries.length - 1)) refuse('Every two neighbouring boundaries hold one bed.');
  if (boundaries.some(({depth}, index) => !Number.isFinite(depth) || index > 0 && depth <= boundaries[index - 1].depth)) refuse('Boundaries go down without repeated depths.');
  for (const items of [boundaries, beds]) if (new Set(items.map(item => item.id)).size !== items.length) refuse('Two boundaries or two beds share one identity.');
}

function indexOf({boundaries}: Layers, boundary: string) {
  const index = boundaries.findIndex(item => item.id === boundary);
  return index < 0 ? refuse('There is no such boundary.') : index;
}
const emptyBed = (id: string): Bed => ({id, name: '', rock: null, note: '', skip: false});

/**
 * Adds a boundary. Inside a bed the upper part keeps the bed and the lower one is new.
 * The new lower part takes the lithology and the mark that leaves it out. Name and note stay above.
 */
export function addBoundary(layers: Layers, depth: number, boundary: string, bed: string): Layers {
  if (!Number.isFinite(depth)) refuse('The depth is not a number.');
  if (layers.boundaries.some(item => item.depth === depth)) refuse('There is a boundary at this depth.');
  const at = layers.boundaries.filter(item => item.depth < depth).length, {length} = layers.boundaries;
  const insert = <T>(items: readonly T[], item: T) => [...items.slice(0, at), item, ...items.slice(at)];
  const boundaries = insert(layers.boundaries, {id: boundary, depth});
  if (!length) return {boundaries, beds: []};
  const upper = at > 0 && at < length ? layers.beds[at - 1] : undefined;
  return {boundaries, beds: insert(layers.beds, {...emptyBed(bed), ...upper && {rock: upper.rock, skip: upper.skip}})};
}

/** Moves a boundary between its neighbours. It never passes them. */
export function moveBoundary(layers: Layers, boundary: string, depth: number): Layers {
  const at = indexOf(layers, boundary), {boundaries} = layers;
  const above = boundaries[at - 1]?.depth ?? -Infinity, below = boundaries[at + 1]?.depth ?? Infinity;
  if (!Number.isFinite(depth) || !(above < depth && depth < below)) refuse('A boundary stays between its neighbours.');
  return {...layers, boundaries: boundaries.map(item => item.id === boundary ? {id: boundary, depth} : item)};
}

const without = ({boundaries, beds}: Layers, boundary: number, bed: number): Layers =>
  ({boundaries: boundaries.filter((_, index) => index !== boundary), beds: beds.filter((_, index) => index !== bed)});
/** Removes a boundary. Two beds become one with the properties of the upper bed. */
export function removeBoundary(layers: Layers, boundary: string): Layers {
  const at = indexOf(layers, boundary);
  // The first boundary takes the first bed with it, any other one the bed below or the last bed.
  return without(layers, at, Math.min(at, layers.beds.length - 1));
}
/** Removes a boundary that was brought to its neighbour, with the bed between them. */
export function mergeBoundary(layers: Layers, boundary: string, neighbour: string): Layers {
  const at = indexOf(layers, boundary), other = indexOf(layers, neighbour);
  if (Math.abs(at - other) !== 1) refuse('Only neighbouring boundaries merge.');
  return without(layers, at, Math.min(at, other));
}

const goesDown = (depths: ArrayLike<number>) => depths.length < 2 || depths[0] < depths[depths.length - 1];
/** First sample that is not before the interval. Depths of a file go one way, so it is found by halving. */
function firstWithin(depths: ArrayLike<number>, down: boolean, from: number, to: number) {
  let low = 0, high = depths.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (down ? depths[middle] < from : depths[middle] > to) low = middle + 1; else high = middle;
  }
  return low;
}

/**
 * Finds the steepest place of a curve within `reach` metres of a depth.
 *
 * A place lies halfway between two samples. Its change is the difference between the mean of two
 * samples above and the mean of two samples below, of logarithms where the scale is logarithmic.
 * A place with a missing sample, or a not positive one on a logarithmic scale, is left out.
 * Without any change nearby the depth stays as it was. Equal changes prefer the nearer place,
 * then the shallower one.
 */
export function snapDepth(depths: ArrayLike<number>, values: ArrayLike<number>, depth: number, reach: number, logarithmic = false) {
  const value = (index: number) => logarithmic ? values[index] > 0 ? Math.log10(values[index]) : NaN : values[index];
  const down = goesDown(depths), low = firstWithin(depths, down, depth - reach, depth + reach);
  let best = 0, result = depth;
  for (let index = Math.max(2, low); index < depths.length - 1; index++) {
    const place = (depths[index - 1] + depths[index]) / 2;
    if (down ? place > depth + reach : place < depth - reach) break;
    const away = Math.abs(place - depth);
    if (away > reach) continue;
    const change = Math.abs((value(index) + value(index + 1)) / 2 - (value(index - 2) + value(index - 1)) / 2);
    if (!Number.isFinite(change)) continue;
    // Rounding must not choose between equal changes.
    const margin = 1e-9 * Math.max(change, best), now = Math.abs(result - depth);
    if (change > best + margin || best && Math.abs(change - best) <= margin && (away < now || away === now && place < result)) {best = change; result = place;}
  }
  return result;
}

export const readingMethods = ['mean', 'median', 'minimum', 'maximum', 'geometric'] as const;
export type ReadingMethod = typeof readingMethods[number];
export type ReadingProblem = 'thin' | 'outside' | 'missing' | 'nonpositive';
/** One value for a bed in the unit of the curve, or the reason why there is none. */
export type Reading = {value: number | null; count: number; nonpositive: number; /** Place of the lowest or the highest sample. */ depth: number | null; problem: ReadingProblem | null};
// Binary fractions must not leave out a sample that lies exactly on the edge.
const edge = 1e-6;
/**
 * Reads a curve in a bed from samples not closer than `inset` metres to its boundaries.
 *
 * Both edges of the inner interval belong to it. Without an inset a sample on the base belongs to
 * the bed below. Missing samples are not counted and never become zero. The inset is never made
 * smaller: a bed thinner than two insets has no reading. `depth` is the shallower one of equal samples.
 * A geometric mean is refused when any sample is zero or negative. Depths go one way.
 */
export function takeReading(depths: ArrayLike<number>, values: ArrayLike<number>, top: number, base: number, inset: number, method: ReadingMethod): Reading {
  if (!readingMethods.includes(method)) refuse('Unknown way to take a reading.');
  if (!(Number.isFinite(inset) && inset >= 0 && Number.isFinite(top) && Number.isFinite(base) && base > top)) refuse('A bed has its top above its base, and an inset is not negative.');
  const none = (problem: ReadingProblem, count = 0, nonpositive = 0): Reading => ({value: null, count, nonpositive, depth: null, problem});
  const from = top + inset - edge, to = base - inset + (inset ? edge : -edge), down = goesDown(depths);
  if (base - top < 2 * inset - edge) return none('thin');
  const numbers: number[] = [];
  let count = 0, nonpositive = 0, sum = 0, lost = 0, extreme = NaN, place = Infinity, inside = false;
  for (let index = firstWithin(depths, down, from, to); index < depths.length; index++) {
    const depth = depths[index], value = values[index];
    if (down ? depth > to : depth < from) break;
    inside = true;
    if (!Number.isFinite(value)) continue;
    count++;
    if (value <= 0) nonpositive++;
    if (method === 'median') numbers.push(value);
    else if (method === 'minimum' || method === 'maximum') {
      if (Number.isNaN(extreme) || (method === 'minimum' ? value < extreme : value > extreme)) {extreme = value; place = depth;}
      else if (value === extreme && depth < place) place = depth;
    } else {
      // The part that a large sum drops is carried along.
      const item = method === 'geometric' ? Math.log(value) : value, next = sum + item;
      lost += Math.abs(sum) >= Math.abs(item) ? sum - next + item : item - next + sum;
      sum = next;
    }
  }
  if (!inside) return none('outside');
  if (!count) return none('missing');
  const found = (value: number, depth: number | null = null): Reading => ({value, count, nonpositive, depth, problem: null});
  if (method === 'geometric') return nonpositive ? none('nonpositive', count, nonpositive) : found(Math.exp((sum + lost) / count));
  if (method === 'mean') return found((sum + lost) / count);
  if (method !== 'median') return found(extreme, place);
  numbers.sort((a, b) => a - b);
  return found((numbers[(count - 1) >> 1] + numbers[count >> 1]) / 2);
}
