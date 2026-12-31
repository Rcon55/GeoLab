import source from '../../../../../src/geolab/petrophysics/leverett.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.leverett.run. Pressure is in Pa, permeability in m²,
// tension in N/m, porosity and saturation are fractions.
export type LeverettForm = 'power' | 'threshold' | 'smooth' | 'piecewise';

export type LeverettInput = {
  steps: {
    sample: (string | null)[];
    pressure: (number | null)[];
    saturation: (number | null)[];
    porosity: (number | null)[];
    permeability: (number | null)[];
    branch?: (string | null)[];
    well?: (string | null)[];
  };
  branch?: string | null;
  conditions: {tension: number; angle: number; angleThrough?: 'wetting' | 'nonwetting'};
  saturationPhase: 'wetting' | 'nonwetting';
  forms: LeverettForm[];
  /** A declared lower saturation limit. Null asks Core to fit it. */
  lowerLimit: number | null;
  knots?: number;
  /** Repeat the fit without each sample or well and predict it. */
  leaveOut?: LeaveOut;
};
export type LeaveOut = 'sample' | 'well';

export type LeverettErrors = {mae: number | null; rmse: number | null; bias: number | null};
export type LeverettKnot = {J: number; S: number; samples: number; min: number; max: number};

export type SampleErrors = LeverettErrors & {
  samples: {sample: string; steps: number; mae: number; rmse: number; bias: number}[];
};

type FormResult = {
  flags: Record<string, 'undetermined' | 'bound' | 'not_decreasing'>;
  range: [number, number];
  line: [j: number, saturation: number][];
  /** Null where the form is not defined. */
  predicted: (number | null)[];
  outside: number;
  errors: SampleErrors;
};

export type LeverettPrediction = {
  by: LeaveOut;
  groups: number;
  commonSteps: number;
  refused: {group: string; form: LeverettForm; message: string}[];
  forms: {
    form: LeverettForm;
    /** Null where the fit without the sample is not defined or has no data for this J. */
    predicted: (number | null)[];
    outside: number;
    errors: SampleErrors;
    /** The fit of all samples on the same steps. */
    fitErrors: SampleErrors;
  }[];
};

export type LeverettResult = {
  version: string;
  angle: number;
  branch: string | null;
  samples: {
    sample: string;
    porosity: number;
    permeability: number;
    pressurePerJ: number;
    steps: number;
  }[];
  excludedSteps: {row: number; reason: string}[];
  excludedSamples: {sample: string; steps: number; reason: string}[];
  excludedStepCounts: Record<string, number>;
  /** Row numbers of the input. J, saturation, common and predicted follow this order. */
  rows: number[];
  J: number[];
  saturation: number[];
  common: boolean[];
  commonSteps: number;
  forms: (FormResult & (
    | {form: Exclude<LeverettForm, 'piecewise'>; parameters: Record<string, number>}
    | {form: 'piecewise'; parameters: {knots: LeverettKnot[]}}
  ))[];
  prediction?: LeverettPrediction;
};

export const calculateLeverett = (input: LeverettInput, signal?: AbortSignal, progress?: Parameters<typeof runModel>[3]) =>
  runModel<LeverettResult>(source, input, signal, progress);
