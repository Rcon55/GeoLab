import source from '../../../../../src/geolab/petrophysics/core_permeability.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.core_permeability.run. Permeability is in m², porosity is a
// fraction, RQI, FZI, R35 and limits are in metres.
export type PermeabilityRows = {
  sample: (string | null)[];
  porosity: (number | null)[];
  permeability: (number | null)[];
  well?: (string | null)[];
  condition?: (string | null)[];
};
export type PresetInput = {rows: PermeabilityRows; condition?: string};
export type PermeabilityEquation = 'fzi' | 'r35';
/** Air is permeability to gas without correction. The equation of Winland is made for it. */
export type PermeabilityKind = 'air' | 'klinkenberg' | 'other';
export type PermeabilityInput = PresetInput & {limits: number[]; equation: PermeabilityEquation; permeabilityKind?: PermeabilityKind};
/** Standard deviation of log10 k around a line, and the same as a factor. */
export type Scatter = {deviation: number; factor: number};
type Line = [porosity: number, permeability: number][];
export type PermeabilityClass = {
  /** Null for the first and the last class. */
  from: number | null;
  to: number | null;
  count: number;
  few: boolean;
  /** The logarithmic mean. Null when the class is empty. */
  mean: number | null;
  scatter: Scatter | null;
  porosity: [number, number] | null;
  line: Line;
};
export type PermeabilityResult = {
  version: string;
  /** Files of the first release have neither of the two. */
  equation?: PermeabilityEquation;
  permeabilityKind?: PermeabilityKind | null;
  samples: {
    /** Row number of the input. */
    row: number;
    sample: string;
    well: string | null;
    porosity: number;
    permeability: number;
    /** Only for FZI. */
    rqi?: number;
    normalizedPorosity?: number;
    /** FZI or R35. */
    value: number;
    /** From zero. */
    class: number;
    calculated: number;
  }[];
  excludedCounts: Record<string, number>;
  /** Equal repeats of a sample that are used once. */
  repeats: number;
  classes: PermeabilityClass[];
  scatter: Scatter | null;
  straight: {a: number; b: number; scatter: Scatter | null; line: Line} | null;
};
/** Several discrete rock types make one class when `step` is above one. */
export type PresetResult = {version: string; limits: number[]; types: [number, number]; step: number};

/** One class with samples, and porosity along a log. */
export type CurveInput = {equation: PermeabilityEquation; mean: number; classPorosity: [number, number]; porosity: (number | null)[]};
export type CurveResult = {
  version: string;
  equation: PermeabilityEquation;
  permeability: (number | null)[];
  used: number;
  /** Depths where the line goes beyond the porosity of the class. */
  belowClass: number;
  aboveClass: number;
  excludedCounts: Record<string, number>;
  summary: {p10: number; median: number; p90: number};
};

export const calculatePermeabilityCurve = (input: CurveInput, signal?: AbortSignal) =>
  runModel<CurveResult>(source, {...input, task: 'curve'}, signal);
export const calculatePermeability = (input: PermeabilityInput, signal?: AbortSignal) =>
  runModel<PermeabilityResult>(source, input, signal);
export const presetPermeability = (input: PresetInput, signal?: AbortSignal) =>
  runModel<PresetResult>(source, {...input, task: 'preset'}, signal);
