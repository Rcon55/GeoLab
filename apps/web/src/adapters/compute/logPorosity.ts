import source from '../../../../../src/geolab/petrophysics/log_porosity.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.log_porosity.run. Density is in kg/m3, slowness in s/m, the rest are fractions.
export type PorosityMethod = 'density' | 'sonic' | 'density_neutron';
type Curve = (number | null)[];
export type PorosityInput = {
  method: PorosityMethod;
  density?: Curve;
  slowness?: Curve;
  neutron?: Curve;
  /** Without it effective porosity equals total porosity. */
  shaleVolume?: Curve;
  /** Only the values that the method reads are needed. */
  parameters: Partial<Record<'matrixDensity' | 'fluidDensity' | 'shaleDensity' | 'matrixSlowness' | 'fluidSlowness' | 'shaleSlowness' | 'shaleNeutron' | 'compaction', number>>;
};
type Both<T> = {total: T; effective: T};
export type PorosityResult = Both<Curve> & {
  version: string;
  method: PorosityMethod;
  shaleCorrected: boolean;
  used: Both<number>;
  excludedCounts: Both<Record<string, number>>;
  summary: Both<{p10: number; median: number; p90: number} | null>;
};

export const calculateLogPorosity = (input: PorosityInput, signal?: AbortSignal) =>
  runModel<PorosityResult>(source, input, signal);
