import type {Page} from '../routes';
import type {ModelKind} from '../workspace/screens';

/** `create` makes an object of the session, `page` opens a calculator that keeps nothing in the tree. */
export type CatalogModel={key:string;name:string;what:string;needs:string;action:{type:'create';kind:ModelKind}|{type:'page';page:Page}};
/** A group is a kind of measurement: a person chooses a model by the data at hand. */
export type CatalogGroup={name:string;models:readonly CatalogModel[]};

export const modelCatalog:readonly CatalogGroup[]=[
  {name:'Gamma ray',models:[{key:'shale',name:'Shale volume',what:'Share of shale at every depth. Five relations, two lines set for the interval.',
    needs:'a gamma ray curve in gAPI',action:{type:'create',kind:'shale'}}]},
  {name:'Capillary',models:[{key:'leverett',name:'J-function',what:'One saturation curve for core of different permeability. Four forms of the curve to compare.',
    needs:'porosity, permeability, capillary pressure, saturation',action:{type:'create',kind:'leverett'}}]},
  {name:'Pressure',models:[{key:'hydrostatic',name:'Hydrostatic pressure',what:'Capillary pressure at a height above the free-water level.',
    needs:'height and density contrast, entered by hand',action:{type:'page',page:'/hydrostatic'}}]},
];
