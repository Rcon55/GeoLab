import source from '../../../../../src/geolab/petrophysics/nmr_permeability.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.nmr_permeability.run. Porosity and bound fluid are fractions,
// relaxation times are in ms, permeability is in m².
export type NmrEquation = 'coates' | 'sdr';
/** Total porosity and its bound fluid hold clay water, effective ones do not. */
export type NmrBasis = 'total' | 'effective';
type Curve = (number | null)[];
type Shares = {p10: number; median: number; p90: number};
export type NmrSpectrumInput = {
  /** Separate amplitudes, one list of depths for each bin. */
  columns: Curve[];
  /** Only the first boundary may be null. */
  edges: (number | null)[];
  /** Only for Coates. */
  cutoff?: number;
  /** Only effective porosity of Coates reads it. */
  clayCutoff?: number;
  /** Lower boundary of an open first bin. Only mean T2 needs it. */
  firstEdge?: number;
};
export type NmrInput = {
  equation: NmrEquation;
  basis: NmrBasis;
  parameters: {coefficient: number; m: number; n: number};
  /** Core to fit the coefficient to. Depths are in m, permeability is in m². */
  core?: {depths: number[]; window: number; samples: {depth: number; permeability: number}[]};
} & ({spectrum: NmrSpectrumInput} | {porosity: Curve; /** For Coates. */ bound?: Curve; /** For SDR, ms. */ relaxation?: Curve});
/** The coefficient that puts the curve on core. It never changes the curve itself. */
export type NmrFit = {
  version: string;
  window: number;
  /** `sample` is the number in the input, `calculated` the logarithmic mean of `depths` values. */
  pairs: {sample: number; calculated: number; depths: number}[];
  /** Different depths among the pairs. One plug can be measured many times. */
  places: number;
  excludedCounts: Record<string, number>;
  /** These three are null with fewer than five places. */
  coefficient: number | null;
  /** Half of the samples lie within this factor after the fit. */
  scatter: number | null;
  /** Of logarithms. Also null when core or the curve does not change. */
  correlation: number | null;
  /** Depths should be matched first. */
  weak: boolean;
};
type Common = {
  version: string;
  basis: NmrBasis;
  porosity: Curve;
  permeability: Curve;
  used: number;
  excludedCounts: Record<string, number>;
  /** Permeability. */
  summary: Shares;
  /** Only with core in the input. */
  fit?: NmrFit;
};
export type CoatesResult = Common & {
  equation: 'coates';
  bound: Curve;
  free: Curve;
  /** Number of the bin from zero that a cutoff divides. */
  dividedBin: number | null;
  dividedClayBin: number | null;
  fluids: {bound: Shares; free: Shares};
};
export type SdrResult = Common & {
  equation: 'sdr';
  /** Mean T2, ms. */
  relaxation: Curve;
  means: {porosity: Shares; relaxation: Shares};
};
export type NmrResult = CoatesResult | SdrResult;

export const calculateNmrPermeability = (input: NmrInput, signal?: AbortSignal) =>
  runModel<NmrResult>(source, input, signal);
