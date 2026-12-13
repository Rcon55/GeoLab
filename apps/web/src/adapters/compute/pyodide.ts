import model from '../../../../../src/geolab/petrophysics/hydrostatic.py?raw';
import {createHydrostaticCompute} from './hydrostatic';
import type {HydrostaticRunner} from './hydrostatic';

const runtimeBase = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
const bridge = `
def _geolab_hydrostatic(height_m, density_contrast_kg_m3):
    try:
        return capillary_pressure_pa(height_m, density_contrast_kg_m3)
    except ValueError as error:
        return str(error)
`;

type Runtime = {
  runPython: (code: string) => unknown;
  globals: {get: (name: string) => unknown};
};

export async function loadHydrostaticRunner(attempt: number): Promise<HydrostaticRunner> {
  const entry = new URL('pyodide.mjs', runtimeBase);
  // Browsers can cache a failed module import for the lifetime of the page.
  if (attempt > 1) entry.searchParams.set('retry', String(attempt));
  const module = await import(/* @vite-ignore */ entry.href);
  const runtime: Runtime = await module.loadPyodide({indexURL: runtimeBase});
  runtime.runPython(model + '\n' + bridge);
  const run = runtime.globals.get('_geolab_hydrostatic');
  if (typeof run !== 'function') throw new Error('The Core hydrostatic function is unavailable.');
  return run as HydrostaticRunner;
}

export const calculateHydrostaticPressure = createHydrostaticCompute(loadHydrostaticRunner);
