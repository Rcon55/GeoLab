import type {Page} from '../routes';
import type {PorosityMethod} from '../adapters/compute/logPorosity';
import type {PermeabilityEquation} from '../adapters/compute/corePermeability';
import type {NmrEquation} from '../adapters/compute/nmrPermeability';
import type {RelativeEquation} from '../adapters/compute/relativePermeability';
import type {ModelKind} from '../workspace/screens';

/** Porosity and permeability are single kinds of model. The record of the catalog sets the method. */
export type CreateModel={type:'create';kind:Exclude<ModelKind,'porosity'|'permeability'|'nmrPermeability'|'relativePermeability'>}|{type:'create';kind:'relativePermeability';equation:RelativeEquation}|{type:'create';kind:'nmrPermeability';equation:NmrEquation}|{type:'create';kind:'permeability';equation:PermeabilityEquation}|{type:'create';kind:'porosity';method:PorosityMethod};
/** `create` makes an object of the session, `page` opens a calculator that keeps nothing in the tree. */
export type CatalogModel={key:string;name:string;what:string;needs:string;action:CreateModel|{type:'page';page:Page}};
/** A group is a kind of measurement: a person chooses a model by the data at hand. */
export type CatalogGroup={name:string;models:readonly CatalogModel[]};

export const modelCatalog:readonly CatalogGroup[]=[
  {name:'Own formulas',models:[{key:'calculator',name:'Curve calculation',what:'New curves by your own formulas from curves of the file and results of models.',
    needs:'any well logs',action:{type:'create',kind:'calculator'}}]},
  {name:'Calculation chains',models:[{key:'chain',name:'Log interpretation',what:'Shale volume, porosity and water saturation at once. The three models are connected and share the file and the interval.',
    needs:'gamma ray, density or sonic, and resistivity curves of one file',action:{type:'create',kind:'chain'}}]},
  {name:'Several logs at once',models:[{key:'joint',name:'Joint log interpretation',what:'Shale volume, porosity and water saturation that explain all the logs together. Shows where the logs disagree.',
    needs:'at least two of gamma ray, density, neutron and sonic curves of one file, and resistivity for saturation',action:{type:'create',kind:'joint'}}]},
  {name:'Gamma ray',models:[{key:'shale',name:'Shale volume',what:'Share of shale at every depth. Five relations, two lines set for the interval.',
    needs:'a gamma ray curve in gAPI',action:{type:'create',kind:'shale'}}]},
  {name:'Density and neutron logs',models:[{key:'density-porosity',name:'Density porosity',what:'Share of pores from the density of the rock. Corrected for shale when shale volume is known.',
      needs:'a density curve in g/cm³ or kg/m³',action:{type:'create',kind:'porosity',method:'density'}},
    {key:'density-neutron-porosity',name:'Density and neutron porosity',what:'Average of density and neutron porosity. Depends less on the type of the rock.',
      needs:'a density curve and a neutron curve with a declared quantity',action:{type:'create',kind:'porosity',method:'density_neutron'}}]},
  {name:'Electrical logs',models:[{key:'saturation',name:'Water saturation',what:'Share of water in the pores by Archie or Simandoux.',
    needs:'a resistivity curve in Ω·m and porosity from a model or the file',action:{type:'create',kind:'saturation'}}]},
  {name:'Nuclear magnetic resonance',models:[{key:'nmr-coates',name:'Permeability by Timur and Coates',what:'Permeability at every depth from NMR porosity and the share of bound fluid. Core is not needed to start.',
    needs:'an NMR spectrum with T2 boundaries, or curves of NMR porosity and bound fluid',action:{type:'create',kind:'nmrPermeability',equation:'coates'}},
    {key:'nmr-sdr',name:'Permeability by SDR',what:'Permeability at every depth from NMR porosity and mean T2. It is for rock with water in its pores.',
      needs:'an NMR spectrum with T2 boundaries, or curves of NMR porosity and mean T2',action:{type:'create',kind:'nmrPermeability',equation:'sdr'}}]},
  {name:'Sonic',models:[{key:'sonic-porosity',name:'Sonic porosity',what:'Share of pores from the travel time of sound by the Wyllie equation.',
    needs:'a sonic curve in µs/ft or µs/m',action:{type:'create',kind:'porosity',method:'sonic'}}]},
  {name:'Capillary',models:[{key:'leverett',name:'J-function',what:'One saturation curve for core of different permeability. Four forms of the curve to compare.',
    needs:'porosity, permeability, capillary pressure, saturation',action:{type:'create',kind:'leverett'}}]},
  {name:'Relative permeability',models:[{key:'corey',name:'Relative permeability by Corey',what:'Smooth curves of two phases through the points of a core test. One exponent for each phase.',
    needs:'saturation and relative permeability of samples, or parameters entered by hand',action:{type:'create',kind:'relativePermeability',equation:'corey'}},
    {key:'let',name:'Relative permeability by LET',what:'Curves that can be S-shaped. Three parameters for each phase, and a check against Corey on the same points.',
      needs:'at least five points between the residual saturations, or parameters entered by hand',action:{type:'create',kind:'relativePermeability',equation:'let'}}]},
  {name:'Core',models:[{key:'fzi',name:'Permeability by FZI',what:'Divides core into classes with similar pores. Permeability of every class depends on porosity in its own way.',
    needs:'porosity and permeability of samples',action:{type:'create',kind:'permeability',equation:'fzi'}},
    {key:'r35',name:'Permeability by R35',what:'Divides core into classes by the size of pore throats with the Winland equation.',
      needs:'porosity and permeability of samples',action:{type:'create',kind:'permeability',equation:'r35'}},
    {key:'permeability-log',name:'Permeability along the log',what:'Permeability at every depth from porosity and one class of core that you choose.',
      needs:'a calculated FZI or R35 model and porosity from a model or the file',action:{type:'create',kind:'permeabilityLog'}}]},
  {name:'Pressure',models:[{key:'hydrostatic',name:'Hydrostatic pressure',what:'Capillary pressure at a height above the free-water level.',
    needs:'height and density contrast, entered by hand',action:{type:'page',page:'/hydrostatic'}}]},
];
