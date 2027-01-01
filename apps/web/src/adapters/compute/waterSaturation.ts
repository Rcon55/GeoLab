import source from '../../../../../src/geolab/petrophysics/water_saturation.py?raw';
import {runModel} from './pythonModel';

// The contract of geolab.petrophysics.water_saturation.run. Resistivity is in Ω·m, the rest are fractions.
export type SaturationEquation = 'archie' | 'simandoux';
type Curve = (number | null)[];
type Shares = {p10: number; median: number; p90: number};
export type SaturationInput = {
  equation: SaturationEquation;
  resistivity: Curve;
  /** Total porosity for Archie, effective porosity for Simandoux. */
  porosity: Curve;
  /** Only Simandoux reads it. */
  shaleVolume?: Curve;
  parameters: {a: number; m: number; n: number; waterResistivity: number; shaleResistivity?: number};
};
export type SaturationResult = {
  version: string;
  equation: SaturationEquation;
  /** Values above one are kept. */
  saturation: Curve;
  used: number;
  aboveOne: number;
  excludedCounts: Record<string, number>;
  summary: Shares;
};
/** Depths that the user calls water-bearing. */
export type WaterInput = {resistivity: Curve; porosity: Curve; shaleVolume?: Curve; shaleLimit?: number; parameters: {a: number; m: number}};
export type WaterResult = {version: string; used: number; aboveShaleLimit: number; unusable: number; summary: Shares};

export const calculateWaterSaturation = (input: SaturationInput, signal?: AbortSignal) =>
  runModel<SaturationResult>(source, input, signal);
export const suggestWaterResistivity = (input: WaterInput, signal?: AbortSignal) =>
  runModel<WaterResult>(source, {...input, task: 'water'}, signal);
