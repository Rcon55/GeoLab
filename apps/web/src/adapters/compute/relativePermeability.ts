import source from '../../../../../src/geolab/petrophysics/relative_permeability.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.relative_permeability.run. Saturations and relative
// permeability are fractions. Phase 1 is water, or oil in the pair of oil and gas.
export type RelativeEquation = 'corey' | 'let';
export type RelativePhase = 1 | 2;
/** What the fit compares: logarithms of the values, or the values. */
export type FitWeights = 'log' | 'linear';
export type RelativeRows = {
  sample: (string | null)[];
  saturation: (number | null)[];
  experiment?: (string | null)[];
  branch?: (string | null)[];
} & Partial<Record<'kr1' | 'kr2' | 's1r' | 's2r' | 'kr1e' | 'kr2e', (number | null)[]>>;
export type EndName = 's1r' | 's2r' | 'kr1' | 'kr2';
export type EndRule = {from: 'last'} | {from: 'column'} | {from: 'typed'; value: number};
export type RelativeInput = {
  equation: RelativeEquation;
  saturationPhase: RelativePhase;
  weights: FitWeights;
  rows: RelativeRows;
  ends: Record<EndName, EndRule>;
};
export type TypedRelativeInput = {equation: RelativeEquation; ends: Record<EndName, number>; shapes: [Shape, Shape]};
/** The exponent n of Corey, or L, E and T of LET. */
export type ShapeName = 'n' | 'L' | 'E' | 'T';
export type Shape = Partial<Record<ShapeName, number>>;
type Errors = {log: number; linear: number};
/** Corey fitted to the points of a LET curve. */
export type Rival = {shape: Shape; bound: string[]; errors: Errors; adjusted: Errors; line: Line; /** How often chance alone gives LET such a gain. */ chance: number; /** LET describes the points better than chance explains. */ clear: boolean};
/** Saturation of phase 1 and relative permeability. */
type Line = [saturation: number, kr: number][];
export type RelativeCurve = {
  /** Absent in a calculation without measurements. */
  sample?: string;
  experiment?: string | null;
  branch?: string | null;
  phase: RelativePhase;
  /** Null when the curve is not fitted. */
  shape: Shape | null;
  s1r: number | null;
  s2r: number | null;
  end: number | null;
  line: Line;
  /** Parameters that stopped at a search limit. */
  bound?: string[];
  /** Parameters that the points hardly determine. */
  loose?: string[];
  /** Points that took part in the fit. */
  points?: number;
  zeros?: number;
  aboveOne?: number;
  wrongWay?: number;
  /** Root of the mean squared difference of decimal logarithms and of the values. */
  errors?: Errors | null;
  /** The same with the number of parameters. Results of the first version have none. */
  adjusted?: Errors | null;
  /** Only in results of LET. */
  rival?: Rival | null;
  /** The exponent n, or L, when the residual saturation is 0.02 smaller and larger. */
  shifted?: [number | null, number | null];
  reason?: string | null;
};
export type RelativePoint = {
  /** Row number of the input. */
  row: number;
  /** Number of the curve. */
  curve: number;
  phase: RelativePhase;
  s1: number;
  /** Share of the mobile saturation of the phase. */
  share: number;
  kr: number;
  calculated: number | null;
  fitted: boolean;
};
export type RelativeResult = {
  version: string;
  equation: RelativeEquation;
  curves: RelativeCurve[];
  points: RelativePoint[];
  excludedCounts: Record<string, number>;
};

export const calculateRelative = (input: RelativeInput | TypedRelativeInput, signal?: AbortSignal) =>
  runModel<RelativeResult>(source, input, signal);
