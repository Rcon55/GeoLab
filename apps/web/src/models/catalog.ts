import type {Page} from '../routes';

/** `create` makes an object of the session, `page` opens a calculator that keeps nothing in the tree. */
export type CatalogModel={key:string;name:string;what:string;needs:string;action:{type:'create'}|{type:'page';page:Page}};
/** A group is a kind of measurement: a person chooses a model by the data at hand. */
export type CatalogGroup={name:string;models:readonly CatalogModel[]};

export const modelCatalog:readonly CatalogGroup[]=[
  {name:'Capillary',models:[{key:'leverett',name:'J-function',what:'One saturation curve for core of different permeability. Four forms of the curve to compare.',
    needs:'porosity, permeability, capillary pressure, saturation',action:{type:'create'}}]},
  {name:'Pressure',models:[{key:'hydrostatic',name:'Hydrostatic pressure',what:'Capillary pressure at a height above the free-water level.',
    needs:'height and density contrast, entered by hand',action:{type:'page',page:'/hydrostatic'}}]},
];
