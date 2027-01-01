import source from '../../../../../src/geolab/petrophysics/shale_volume.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.shale_volume.run. Gamma ray is in gAPI, volume is a fraction.
export type ShaleRelation = 'linear' | 'larionov_tertiary' | 'larionov_older' | 'clavier' | 'stieber';
export type ShaleInput = {
  /** Null marks a missing reading. */
  gammaRay: (number | null)[];
  clean: number;
  shale: number;
  relation: ShaleRelation;
};
export type ShaleResult = {
  version: string;
  relation: ShaleRelation;
  /** In the order of the input. */
  shaleVolume: (number | null)[];
  used: number;
  excludedCounts: Record<string, number>;
  belowClean: number;
  aboveShale: number;
  summary: {p10: number; median: number; p90: number};
};

export const calculateShaleVolume = (input: ShaleInput, signal?: AbortSignal) =>
  runModel<ShaleResult>(source, input, signal);
