/**
 * Quantities, their units and the names that files use for them.
 * `dictionary.py` implements the same contract; both run on `tests/fixtures/dictionary.json`.
 * Units belong to a dimension. Two quantities of one dimension stay two quantities.
 */
import source from './dictionary-v1.json' with { type: 'json' };

type Unit = {
  /** Multiplies a value to give the canonical unit of the dimension. */
  factor: number;
  /** Added after the multiplication. Only temperature has such units. */ offset?: number;
  /** Other codes of the unit in projects and published data. */ aliases?: string[];
  /** Spellings in headers of tables. Case matters. */ written?: string[];
  /** Spellings in LAS files, in lower case. */ las?: string[];
  /** Spellings in LAS files whose case tells a unit from another one. */ lasExact?: string[];
};
type Systems = Partial<Record<'metric' | 'us', string>>;
type Dimension = {
  label: string; units: Record<string, Unit>; systems?: Systems; /** Its units can differ by an offset. */ offsets?: boolean;
  /** The quantity that a curve with such a unit holds when nobody declared it. */ usual?: string;
};
export type Quantity = {
  label: string; group: string; dimension: string;
  /** The part of the dimension that fits the quantity. Absent when every unit does. */ units?: string[];
  /** Units offered for a track, the customary one first. */ display?: string[];
  systems?: Systems;
  /** Customary scale of a track in the canonical unit. */ scale?: { left: number; right: number; log: boolean };
  /** Curve names in LAS files, in lower case. */ las?: string[];
  /** Names of table columns. */ headers?: string[];
  /** Short names of columns. They count only together with a unit. */ symbols?: string[];
};

const dimensions = source.dimensions as Record<string, Dimension>;
export const quantityGroups = source.groups as Readonly<Record<string, string>>;
export const dictionary = source.quantities as Readonly<Record<string, Quantity>>;
export const ambiguousUnits: readonly string[] = source.ambiguousUnits;

const unitsByQuantity = new Map(Object.entries(dictionary).map(([key, { dimension, units }]) =>
  [key, Object.entries(dimensions[dimension].units).filter(([unit]) => !units || units.includes(unit))]));

/** A quantity of a person or a company: `own:<dimension>:<built-in quantity it is a kind of, or nothing>:<key>`. */
const ownId = /^own:([a-z_]+):([a-z0-9_]*):[0-9a-zA-Z-]{1,64}$/;
function readOwn(id: string) {
  const [, dimension, base] = ownId.exec(id) ?? [];
  const known = dimension !== undefined && Object.hasOwn(dimensions, dimension)
    && (!base || Object.hasOwn(dictionary, base) && dictionary[base].dimension === dimension);
  return known ? { dimension, base } : undefined;
}
/** The id says what its units are, so values stay readable without the set that the quantity came from. */
export const isOwnQuantity = (id: string): boolean => readOwn(id) !== undefined;
export function ownQuantityId(dimension: string, base: string, key: string): string {
  const id = ['own', dimension, base, key].join(':');
  if (!isOwnQuantity(id)) throw new RangeError('The quantity needs a known dimension and a base of the same dimension.');
  return id;
}
/** The built-in quantity that an own one is a kind of. Any other id stays as it is. */
export const baseQuantity = <T extends string | null | undefined>(quantity: T): T | string =>
  (quantity ? readOwn(quantity)?.base : undefined) || quantity;
/** Describes a built-in or an own quantity. An own one without a base has no name of its own here. */
export function quantityOf(id: string): Quantity | undefined {
  const own = readOwn(id);
  return own && !own.base ? { label: '', group: 'other', dimension: own.dimension }
    : Object.hasOwn(dictionary, baseQuantity(id)) ? dictionary[baseQuantity(id)] : undefined;
}
export const quantityDimensions: readonly { id: string; label: string; /** The canonical unit. */ unit: string; offsets: boolean }[] =
  Object.entries(dimensions).map(([id, { label, units, offsets }]) => ({ id, label, unit: Object.keys(units)[0], offsets: !!offsets }));
/** Canonical value = value × factor + offset. */
export type UnitRule = { factor: number; offset: number };

/** A unit of a person or a company: `kgf/cm² = 98066.5 Pa`, or `°X = 0.5 K + 3` for temperature. */
const ownUnitCode = /^([^\s=[\]](?:[^=[\]\n]{0,18}[^\s=[\]])?) = ([0-9][0-9.e+-]{0,24}) (\S{1,8})(?: ([+-]) ([0-9][0-9.e+-]{0,24}))?$/u;
const canonical = new Map(quantityDimensions.filter(({ unit }) => unit).map(({ id, unit }) => [unit, id]));
export type OwnUnit = UnitRule & { symbol: string; dimension: string };
/** The code says what the unit is, so values stay readable without the set that the unit came from. */
export function readOwnUnit(code: string): OwnUnit | undefined {
  const [, symbol, multiplier, unit, sign, shift] = ownUnitCode.exec(code) ?? [], dimension = canonical.get(unit);
  if (!dimension) return undefined;
  const factor = Number(multiplier), offset = sign ? Number(shift) * (sign === '-' ? -1 : 1) : 0;
  return Number.isFinite(factor) && factor > 0 && Number.isFinite(offset) && (!sign || dimensions[dimension].offsets)
    ? { symbol, dimension, factor, offset } : undefined;
}
export function ownUnitCodeOf({ symbol, dimension, factor, offset }: OwnUnit): string {
  const unit = quantityDimensions.find(({ id }) => id === dimension)?.unit;
  const code = `${symbol} = ${factor} ${unit}${offset ? ` ${offset < 0 ? '-' : '+'} ${Math.abs(offset)}` : ''}`;
  if (readOwnUnit(code)?.dimension !== dimension) throw new RangeError('The unit needs a symbol, a known dimension and a positive factor.');
  return code;
}
/** What a person reads: an own unit by its symbol, any other one as it is. */
export const unitLabel = <T extends string | null | undefined>(unit: T): T | string => (unit ? readOwnUnit(unit)?.symbol : undefined) ?? unit;

function unitsOf(quantity: string): [string, Unit][] {
  const known = unitsByQuantity.get(baseQuantity(quantity));
  if (known) return known;
  const own = readOwn(quantity);
  return own ? Object.entries(dimensions[own.dimension].units) : [];
}

/** Codes of the built-in units of a quantity, the canonical one first. Empty for an unknown quantity. */
export const unitCodes = (quantity: string): string[] => unitsOf(quantity).map(([unit]) => unit);

/** How a unit named by its code turns into the canonical one. */
export function unitRule(quantity: string, unit: string): UnitRule | undefined {
  const known = unitsOf(quantity).find(([code, { aliases }]) => code === unit || aliases?.includes(unit))?.[1];
  if (known) return { factor: known.factor, offset: known.offset ?? 0 };
  const own = readOwnUnit(unit);
  return own && own.dimension === quantityOf(quantity)?.dimension ? { factor: own.factor, offset: own.offset } : undefined;
}
/** From one unit of a quantity to another. */
export function unitConversion(quantity: string, from: string, to: string): UnitRule | undefined {
  const a = unitRule(quantity, from), b = unitRule(quantity, to);
  return a && b && { factor: a.factor / b.factor, offset: (a.offset - b.offset) / b.factor };
}
export const applyRule = (value: number, { factor, offset }: UnitRule): number => offset ? value * factor + offset : value * factor;

/** Factor to the canonical unit for a unit named by its code. Refuses a unit that needs an offset too. */
export function unitFactor(quantity: string, unit: string): number | undefined {
  const rule = unitRule(quantity, unit);
  if (rule?.offset) throw new RangeError(`One factor is not enough for ${unit}: the unit has an offset.`);
  return rule?.factor;
}

/** The unit that a LAS file means, or undefined. Letter case is ignored where it cannot change the unit. */
export function logUnit(quantity: string, written: string): string | undefined {
  const key = written.toLowerCase().replace(/[µμ]/g, 'u');
  return unitsOf(quantity).find(([, { las, lasExact }]) => las?.includes(key) || lasExact?.includes(written))?.[0]
    ?? (readOwnUnit(written) && unitRule(quantity, written) ? written : undefined);
}
export function logUnitRule(quantity: string, written: string): UnitRule | undefined {
  const unit = logUnit(quantity, written);
  return unit === undefined ? undefined : unitRule(quantity, unit);
}
export function logUnitFactor(quantity: string, written: string): number | undefined {
  const unit = logUnit(quantity, written);
  return unit === undefined ? undefined : unitFactor(quantity, unit);
}

/** Spellings of the units of a quantity in headers of tables. */
export const writtenUnits = (quantity: string): [unit: string, spellings: string[]][] =>
  unitsOf(quantity).map(([unit, { written }]) => [unit, written ?? []]);

/** Units offered for a track. */
export const displayUnits = (quantity: string): string[] =>
  quantityOf(quantity)?.display ?? unitsOf(quantity).map(([unit]) => unit);

/** The unit of a quantity in a display system, or an empty text for an unknown quantity. */
export function systemUnit(quantity: string, system: 'si' | 'metric' | 'us'): string {
  const entry = quantityOf(quantity);
  if (!entry) return '';
  const own = system === 'si' ? undefined : (entry.systems ?? dimensions[entry.dimension].systems)?.[system];
  return own ?? unitsOf(quantity)[0][0];
}

/** The quantity of a curve whose unit says enough without a declaration. */
export const usualQuantity = (written: string): string | undefined =>
  Object.values(dimensions).find(({ usual }) => usual && logUnit(usual, written) !== undefined)?.usual;
