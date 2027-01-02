/**
 * Quantities, their units and the names that files use for them.
 * `dictionary.py` implements the same contract; both run on `tests/fixtures/dictionary.json`.
 * Units belong to a dimension. Two quantities of one dimension stay two quantities.
 */
import source from './dictionary-v1.json' with { type: 'json' };

type Unit = {
  /** Multiplies a value to give the canonical unit of the dimension. */
  factor: number;
  /** Other codes of the unit in projects and published data. */ aliases?: string[];
  /** Spellings in headers of tables. Case matters. */ written?: string[];
  /** Spellings in LAS files, in lower case. */ las?: string[];
  /** Spellings in LAS files whose case tells a unit from another one. */ lasExact?: string[];
};
type Systems = Partial<Record<'metric' | 'us', string>>;
type Dimension = {
  label: string; units: Record<string, Unit>; systems?: Systems;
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
export const quantityDimensions: readonly { id: string; label: string; unit: string }[] =
  Object.entries(dimensions).map(([id, { label, units }]) => ({ id, label, unit: Object.keys(units)[0] }));

function unitsOf(quantity: string): [string, Unit][] {
  const known = unitsByQuantity.get(baseQuantity(quantity));
  if (known) return known;
  const own = readOwn(quantity);
  return own ? Object.entries(dimensions[own.dimension].units) : [];
}

/** Units of a quantity with their factors, the canonical one first. Empty for an unknown quantity. */
export const unitEntries = (quantity: string): [string, number][] =>
  unitsOf(quantity).map(([unit, { factor }]) => [unit, factor]);

/** Factor to the canonical unit for a unit named by its code. */
export const unitFactor = (quantity: string, unit: string): number | undefined =>
  unitsOf(quantity).find(([code, { aliases }]) => code === unit || aliases?.includes(unit))?.[1].factor;

/** The unit that a LAS file means, or undefined. Letter case is ignored where it cannot change the unit. */
export function logUnit(quantity: string, written: string): string | undefined {
  const key = written.toLowerCase().replace(/[µμ]/g, 'u');
  return unitsOf(quantity).find(([, { las, lasExact }]) => las?.includes(key) || lasExact?.includes(written))?.[0];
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
