export type FirstChart={x:number;y:number;logY:boolean};

/** Permeability spans orders of magnitude, so porosity–permeability opens with a log Y axis. */
export const isPorosityPermeability=(x?:string|null,y?:string|null)=>x==='porosity_fraction'&&y==='absolute_permeability_m2';

/** Chooses the axes of a first crossplot from the declared quantity of every column. */
export function firstChart(quantities:readonly (string|null|undefined)[]):FirstChart|null{
  const x=quantities.indexOf('porosity_fraction'),y=quantities.indexOf('absolute_permeability_m2');
  if(x>=0&&y>=0)return {x,y,logY:true};
  const declared=quantities.flatMap((quantity,index)=>quantity?[index]:[]);
  return declared.length>1?{x:declared[0],y:declared[1],logY:false}:null;
}
