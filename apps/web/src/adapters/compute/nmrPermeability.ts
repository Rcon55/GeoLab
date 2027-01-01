import source from '../../../../../src/geolab/petrophysics/nmr_permeability.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.nmr_permeability.run. Porosity and bound fluid are fractions,
// relaxation times are in ms, permeability is in m².
export type NmrEquation = 'coates';
/** Total porosity and its bound fluid hold clay water, effective ones do not. */
export type NmrBasis = 'total' | 'effective';
type Curve = (number | null)[];
type Shares = {p10: number; median: number; p90: number};
export type NmrSpectrumInput = {
  /** Separate amplitudes, one list of depths for each bin. */
  columns: Curve[];
  /** Only the first boundary may be null. */
  edges: (number | null)[];
  cutoff: number;
  /** Only effective porosity reads it. */
  clayCutoff?: number;
};
export type NmrInput = {
  equation: NmrEquation;
  basis: NmrBasis;
  parameters: {coefficient: number; m: number; n: number};
} & ({spectrum: NmrSpectrumInput} | {porosity: Curve; bound: Curve});
export type NmrResult = {
  version: string;
  equation: NmrEquation;
  basis: NmrBasis;
  porosity: Curve;
  bound: Curve;
  free: Curve;
  permeability: Curve;
  used: number;
  /** Number of the bin from zero that a cutoff divides. */
  dividedBin: number | null;
  dividedClayBin: number | null;
  excludedCounts: Record<string, number>;
  /** Permeability. */
  summary: Shares;
  fluids: {bound: Shares; free: Shares};
};

export const calculateNmrPermeability = (input: NmrInput, signal?: AbortSignal) =>
  runModel<NmrResult>(source, input, signal);
