/**
 * Beds that a person marks on a log, readings of curves, depth matching and stratigraphic tops.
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

/** A depth of the file and the depth where it belongs on the scale of the reference. */
export type Tie = {id: string; source: number; depth: number};
/** Refuses ties that cross or repeat a depth, on either scale. */
export function checkTies(ties: readonly Tie[]) {
  if (ties.some(({source, depth}, index) => !Number.isFinite(source) || !Number.isFinite(depth) || index > 0 && (source <= ties[index - 1].source || depth <= ties[index - 1].depth))) refuse('Ties go down on both scales without repeated depths.');
  if (new Set(ties.map(tie => tie.id)).size !== ties.length) refuse('Two ties share one identity.');
}
/** Translates linearly between ties, with the shift of the outer tie beyond them. */
function between(ties: readonly Tie[], value: number, from: 'source' | 'depth', to: 'source' | 'depth') {
  if (!ties.length) return value;
  let at = 0;
  while (at < ties.length && ties[at][from] <= value) at++;
  if (at === 0 || at === ties.length) {const tie = ties[at && at - 1]; return tie[to] + (value - tie[from]);}
  const above = ties[at - 1], below = ties[at];
  return above[to] + (value - above[from]) / (below[from] - above[from]) * (below[to] - above[to]);
}
/**
 * Depth of a sample of the file after matching. A shift down is positive.
 * Between two ties a curve stretches evenly. Above the first tie and below the last one the shift
 * stays the same, so one tie moves the whole curve. Without ties nothing moves.
 */
export const matchedDepth = (ties: readonly Tie[], depth: number) => between(ties, depth, 'source', 'depth');
/** Depth of the file that stands at a depth after matching. */
export const sourceDepth = (ties: readonly Tie[], depth: number) => between(ties, depth, 'depth', 'source');

/** Ties the curve where it stands now. The curve does not move. */
export function addTie(ties: readonly Tie[], depth: number, tie: string): Tie[] {
  if (!Number.isFinite(depth)) refuse('The depth is not a number.');
  if (ties.some(item => item.depth === depth)) refuse('There is a tie at this depth.');
  return [...ties, {id: tie, source: sourceDepth(ties, depth), depth}].sort((a, b) => a.depth - b.depth);
}
function tieIndex(ties: readonly Tie[], tie: string) {
  const index = ties.findIndex(item => item.id === tie);
  return index < 0 ? refuse('There is no such tie.') : index;
}
/** Moves a tie between its neighbours. They stay, and the curve stretches between them. */
export function moveTie(ties: readonly Tie[], tie: string, depth: number): Tie[] {
  const at = tieIndex(ties, tie), above = ties[at - 1]?.depth ?? -Infinity, below = ties[at + 1]?.depth ?? Infinity;
  if (!Number.isFinite(depth) || !(above < depth && depth < below)) refuse('A tie stays between its neighbours.');
  return ties.map(item => item.id === tie ? {...item, depth} : item);
}
/** Removes a tie. The curve follows the ties that are left. */
export function removeTie(ties: readonly Tie[], tie: string): Tie[] {
  const at = tieIndex(ties, tie);
  return ties.filter((_, index) => index !== at);
}
/** Change of length between neighbouring ties, percent. Positive where the curve got longer. */
export const stretches = (ties: readonly Tie[]) => ties.slice(1).map((below, index) => ((below.depth - ties[index].depth) / (below.source - ties[index].source) - 1) * 100);

/** First depths of the recovered intervals: a new one starts after more than `gap` metres. */
export function coreRuns(depths: readonly number[], gap: number): number[] {
  if (!(Number.isFinite(gap) && gap > 0)) refuse('A gap between cores is a positive number.');
  const ordered = [...depths].sort((a, b) => a - b);
  return ordered.filter((depth, index) => !index || depth - ordered[index - 1] > gap + edge);
}
/** Number of the interval that holds a sample. Everything above the first start joins it. */
export const coreRun = (starts: readonly number[], depth: number) => Math.max(0, starts.filter(start => start <= depth + edge).length - 1);

/** Pearson correlation of two series and the number of pairs behind it. */
export type Agreement = {r: number | null; count: number};
/**
 * Compares samples at `places` with the nearest recorded samples of another series.
 *
 * Nothing is interpolated. A pair needs both values and depths not farther apart than `reach`
 * metres. Of two equally near samples the shallower one is taken. Fewer than three pairs or a
 * series without any change have no correlation. This only describes a match and never makes one.
 * Depths of the series go one way.
 */
export function agreement(depths: ArrayLike<number>, values: ArrayLike<number>, places: ArrayLike<number>, others: ArrayLike<number>, reach: number): Agreement {
  const down = goesDown(depths), one: number[] = [], two: number[] = [];
  for (let index = 0; index < places.length; index++) {
    const place = places[index], other = others[index];
    if (!Number.isFinite(other) || !depths.length) continue;
    // The first sample that is not above the place going down, or not below it going up.
    const next = firstWithin(depths, down, place, place);
    const first = Math.max(0, next - 1), second = Math.min(depths.length - 1, next), a = Math.abs(depths[first] - place), b = Math.abs(depths[second] - place);
    const near = a < b || a === b && depths[first] <= depths[second] ? first : second;
    if (Math.abs(depths[near] - place) <= reach + edge && Number.isFinite(values[near])) {one.push(values[near]); two.push(other);}
  }
  const count = one.length;
  if (count < 3) return {r: null, count};
  const mean = (items: number[]) => items.reduce((sum, item) => sum + item, 0) / count, left = mean(one), right = mean(two);
  let product = 0, first = 0, second = 0;
  for (let index = 0; index < count; index++) {const a = one[index] - left, b = two[index] - right; product += a * b; first += a * a; second += b * b;}
  if (first <= (1e-12 * left) ** 2 * count || second <= (1e-12 * right) ** 2 * count) return {r: null, count};
  return {r: Math.max(-1, Math.min(1, product / Math.sqrt(first * second))), count};
}

/** Top of a stratigraphic unit in one well. The unit belongs to the list of the project. */
export type Top = {unit: string; depth: number; /** False for a supposed top. */ sure: boolean};
/** A marked unit from its top down. Without a base its thickness is not known. */
export type Horizon = {unit: string; top: number; base: number | null};
/**
 * Refuses repeated units, repeated depths and a base that is not below every top.
 * Any order of ages is allowed, because faults and overturned folds turn it over.
 */
export function checkTops(tops: readonly Top[], base: number | null = null) {
  if (!tops.every(({depth}) => Number.isFinite(depth)) || base !== null && !Number.isFinite(base)) refuse('The depth is not a number.');
  if (new Set(tops.map(({unit}) => unit)).size !== tops.length) refuse('A unit has one top in a well.');
  if (new Set(tops.map(({depth}) => depth)).size !== tops.length) refuse('Two tops stand at one depth.');
  if (base !== null && tops.some(({depth}) => depth >= base)) refuse('The base lies below every top.');
}
/** Marked units in the order of depth. Each one goes on to the next marked top. */
export function horizons(tops: readonly Top[], base: number | null = null): Horizon[] {
  const down = [...tops].sort((a, b) => a.depth - b.depth);
  return down.map(({unit, depth}, index) => ({unit, top: depth, base: down[index + 1]?.depth ?? base}));
}
/** Unit at a depth. A top belongs to its own unit. Nothing is known above the first top. */
export const horizonAt = (tops: readonly Top[], depth: number, base: number | null = null) =>
  horizons(tops, base).find(item => item.top <= depth && (item.base === null || depth < item.base))?.unit ?? null;
/** Unit by the units inside it. */
export type Parents = ReadonlyMap<string, string>;
const noParents: Parents = new Map();
/** The unit and everything that holds it, from the inside out. */
export function lineage(unit: string, parents: Parents): string[] {
  const line = [unit];
  for (let holder = parents.get(unit); holder !== undefined; holder = parents.get(holder)) {
    if (line.includes(holder)) refuse('Units hold each other in a circle.');
    line.push(holder);
  }
  return line;
}
/**
 * Refuses a circle, an unknown unit and a nested unit that stands apart from its parent.
 * `units` go from young to old. A parent goes first, and everything inside it follows at once.
 */
export function checkParents(units: readonly string[], parents: Parents) {
  const known = new Set(units);
  for (const [unit, holder] of parents) if (!known.has(unit) || !known.has(holder)) refuse('A parent is a unit of the list.');
  for (const unit of parents.keys()) lineage(unit, parents);
  const opened: string[] = [];
  for (const unit of units) {
    const holder = parents.get(unit);
    while (opened.length && opened[opened.length - 1] !== holder) opened.pop();
    if (holder !== undefined && !opened.length) refuse('A nested unit stands in the list inside its parent.');
    opened.push(unit);
  }
}
/** A unit with everything inside it. `implied` means that only units inside it are marked. */
export type NestedHorizon = Horizon & {implied: boolean};
/**
 * Marked units and their parents in the order of depth, a parent before what it holds.
 * A unit goes on to the first top of a unit outside it. A parent without its own top is shown from
 * the first marked unit inside it, and this depth is not its top.
 */
export function nestedHorizons(tops: readonly Top[], base: number | null, parents: Parents): NestedHorizon[] {
  const down = horizons(tops, base), lines = down.map(({unit}) => lineage(unit, parents)), marked = new Set(down.map(({unit}) => unit));
  const found = new Map<string, NestedHorizon>();
  down.forEach((item, index) => {
    for (const unit of [...lines[index]].reverse()) {
      if (found.has(unit) || marked.has(unit) && unit !== item.unit) continue;
      const outside = down.find((_, at) => at > index && !lines[at].includes(unit));
      found.set(unit, {unit, top: item.top, base: outside ? outside.top : base, implied: !marked.has(unit)});
    }
  });
  return [...found.values()];
}
/** Marked units whose top stands above the top of a unit that holds them. */
export function earlyTops(tops: readonly Top[], parents: Parents): [unit: string, holder: string][] {
  const depth = new Map(tops.map(top => [top.unit, top.depth]));
  return horizons(tops).flatMap(({unit, top}) => lineage(unit, parents).slice(1).flatMap((holder): [string, string][] => top < (depth.get(holder) ?? -Infinity) ? [[unit, holder]] : []));
}
/**
 * Neighbouring marked units where the older one lies above. `units` go from young to old.
 * A unit and its parent have no order of ages. `earlyTops` finds what is wrong between them.
 */
export function reversals(units: readonly string[], tops: readonly Top[], parents: Parents = noParents): [above: string, below: string][] {
  const down = horizons(tops), age = (unit: string) => units.indexOf(unit);
  return down.slice(1).flatMap(({unit}, index): [string, string][] =>
    age(down[index].unit) > age(unit) && !lineage(down[index].unit, parents).includes(unit) ? [[down[index].unit, unit]] : []);
}
