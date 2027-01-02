import source from '../../../../../src/geolab/petrophysics/joint_log_model.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.joint_log_model.run. Gamma ray is in gAPI, density in kg/m³,
// slowness in s/m, resistivity in Ω·m, neutron porosity, volumes and saturation are fractions.
export type JointLog = 'gammaRay' | 'density' | 'neutron' | 'slowness';
export type JointComponent = 'rock' | 'shale' | 'fluid';
export type JointWater = {a: number; m: number; n: number; waterResistivity: number; shaleResistivity: number};
type Curve = (number | null)[];
type Shares = {p10: number; median: number; p90: number};
export type JointInput = {
  logs: Partial<Record<JointLog, {values: Curve; uncertainty: number}>>;
  properties: Record<JointComponent, Partial<Record<JointLog, number>>>;
  largeMisfit: number;
  /** Saturation is found only with resistivity. */
  resistivity?: {
    values: Curve;
    parameters: JointWater;
    /** Saturation must not be above one, so resistivity changes the volumes. */
    limit: boolean;
    /** A share of the reading. Only for the limit. */
    uncertainty?: number;
  };
};
export type JointResult = {
  version: string;
  logs: JointLog[];
  rock: Curve;
  shaleVolume: Curve;
  porosity: Curve;
  calculated: Partial<Record<JointLog, Curve>>;
  /** Null without a spare log. */
  misfit: Curve | null;
  used: number;
  /** Depths where one of the volumes is zero. */
  boundary: number;
  largeMisfit: number | null;
  /** Root mean square difference, in uncertainties of the log. */
  errors: Partial<Record<JointLog, number>>;
  worst: JointLog | null;
  /** They follow only from uncertainties of the logs. */
  uncertainties: {shaleVolume: number; porosity: number};
  excludedCounts: Record<string, number>;
  summary: {
    shaleVolume: Shares;
    porosity: Shares;
    saturation: Shares | null;
    misfit: Shares | null;
    porosityWithoutLimit?: Shares;
  };
  /** These three are only with resistivity. */
  saturation?: Curve;
  saturationExcludedCounts?: Record<string, number>;
  aboveOne?: number;
  /** These two are only with the limit. */
  limited?: number;
  porosityWithoutLimit?: Curve;
};

export const calculateJointLogModel = (input: JointInput, signal?: AbortSignal) =>
  runModel<JointResult>(source, input, signal);
