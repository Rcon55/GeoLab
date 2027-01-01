import type {NmrEquation} from '../adapters/compute/nmrPermeability.ts';

/** Names of the models. The list of objects reads them without the rest of the model. */
export const nmrTitles:Record<NmrEquation,string>={coates:'Permeability by Timur and Coates',sdr:'Permeability by SDR'};
