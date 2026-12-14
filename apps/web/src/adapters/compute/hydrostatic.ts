export type HydrostaticInput = Readonly<{
  heightM: number;
  densityContrastKgM3: number;
}>;

export type HydrostaticResult =
  | {status: 'success'; pressurePa: number}
  | {status: 'invalid-input'; message: string}
  | {status: 'runtime-error'};

// The Python bridge returns a pressure or the model's ValueError message.
export type HydrostaticRunner = (heightM: number, densityContrastKgM3: number) => number | string;

export function createHydrostaticCompute(load: (attempt: number) => Promise<HydrostaticRunner>) {
  let pending: Promise<HydrostaticRunner> | undefined;
  let attempts = 0;

  return async ({heightM, densityContrastKgM3}: HydrostaticInput): Promise<HydrostaticResult> => {
    try {
      pending ??= Promise.resolve().then(() => load(++attempts)).catch(error => {
        pending = undefined;
        throw error;
      });
      const run = await pending;
      const output = run(heightM, densityContrastKgM3);
      if (typeof output === 'string') return {status: 'invalid-input', message: output};
      if (typeof output === 'number' && Number.isFinite(output)) {
        return {status: 'success', pressurePa: output};
      }
      return {status: 'runtime-error'};
    } catch {
      return {status: 'runtime-error'};
    }
  };
}
