import type {TableSource} from '../explorerData';
import type {PublicSource} from '../publicData';
import type {LogSource} from '../logs/logSource';
import type {QueryInput} from '../scientificQuery';
import type {LocalProjectSource} from '../../../../src/geolab/project_io/source';
import type {Page} from '../routes';

export const recordSections=['samples','experiments','results','conditions','fluids'] as const satisfies readonly (keyof QueryInput)[];
export type RecordSection=typeof recordSections[number];
export type ObjectAction=
  |{type:'dataset';id:string}
  |{type:'records';id:string;section:RecordSection}
  |{type:'project'}
  |{type:'page';page:Page};
export type ObjectNode={
  /** Built from the identity of the object. It does not depend on order, name or language. */
  id:string;
  kind:'section'|'project'|'local'|'public'|'records'|'field'|'log'|'curve'|'screen'|'model';
  name:string;
  /** The name is interface text and has a translation. Names of datasets and fields are shown as they are. */
  translated?:boolean;
  count?:number;quantity?:string;unit?:string;unsaved?:boolean;
  children:ObjectNode[];action?:ObjectAction;
};
export type ObjectState={
  datasets:readonly TableSource[];publicDatasets:readonly PublicSource[];logs?:readonly LogSource[];
  project?:{source:LocalProjectSource;unsaved:boolean};
};

export const datasetNode=(id:string)=>'dataset:'+id;
export const recordsNode=(id:string,section:RecordSection)=>'records:'+section+':'+id;
export const pageNode=(page:Page)=>'page:'+page;
export const projectNode='project';

function field(owner:string,index:number,name:string,mapping?:{quantity:string;unit:string}):ObjectNode{
  return {id:'field:'+index+':'+owner,kind:'field',name,children:[],...mapping};
}

/** Describes everything the session holds. The tree keeps no copy of it. */
export function objectTree({datasets,publicDatasets,logs=[],project}:ObjectState):ObjectNode[]{
  const data:ObjectNode[]=[];
  if(project)data.push({id:projectNode,kind:'project',name:project.source.name,unsaved:project.unsaved,action:{type:'project'},
    children:project.source.columns.map(({name,mapping},index)=>field(projectNode,index,name,
      mapping?{quantity:mapping.quantity,unit:mapping.inputUnit}:undefined))});
  for(const {id,name,table,units} of datasets)data.push({id:datasetNode(id),kind:'local',name,count:table.rows.length,
    action:{type:'dataset',id},children:table.headers.map((header,index)=>field(datasetNode(id),index,header,units?.[index]))});
  for(const {id,name,data:records} of publicDatasets)data.push({id:datasetNode(id),kind:'public',name,count:records.results.length,
    action:{type:'dataset',id},children:recordSections.map(section=>({id:recordsNode(id,section),kind:'records',name:section,translated:true,
      count:records[section].length,children:[],action:{type:'records',id,section}}))});
  for(const {id,name,logs:{curves},quantities} of logs)data.push({id:datasetNode(id),kind:'log',name,count:curves.length,action:{type:'dataset',id},
    children:curves.map(({position,name,unit})=>({id:'curve:'+position+':'+datasetNode(id),kind:'curve',name,children:[],unit:unit||undefined,quantity:quantities[position]}))});
  return [
    {id:'section:data',kind:'section',name:'Data',translated:true,children:data},
    {id:'section:screens',kind:'section',name:'Screens',translated:true,children:[
      {id:pageNode('/capillary'),kind:'screen',name:'Capillary Lab',translated:true,children:[],action:{type:'page',page:'/capillary'}}]},
    {id:'section:models',kind:'section',name:'Models',translated:true,children:[
      {id:pageNode('/hydrostatic'),kind:'model',name:'Hydrostatic pressure',translated:true,children:[],action:{type:'page',page:'/hydrostatic'}}]},
  ];
}

/**
 * Keeps matching objects with everything above them. `open` lists the nodes that lead to a match.
 * An object that matches by its own name keeps all its children.
 */
export function searchTree(nodes:readonly ObjectNode[],query:string,label:(node:ObjectNode)=>string){
  const wanted=query.trim().toLocaleLowerCase(),open=new Set<string>();
  if(!wanted)return {nodes:[...nodes],open};
  const visit=(node:ObjectNode):ObjectNode|null=>{
    const children=node.children.map(visit).filter(child=>child!==null);
    if(children.length)open.add(node.id);
    const own=node.kind!=='section'&&label(node).toLocaleLowerCase().includes(wanted);
    if(!children.length&&!own)return null;
    return own?node:{...node,children};
  };
  return {nodes:nodes.map(visit).filter(node=>node!==null),open};
}

export type TreeRow={node:ObjectNode;level:number;position:number;size:number;parent?:string};
/** Rows in display order, for drawing and for keyboard navigation. */
export function visibleRows(nodes:readonly ObjectNode[],isOpen:(node:ObjectNode)=>boolean,level=1,parent?:string):TreeRow[]{
  return nodes.flatMap((node,index)=>[{node,level,position:index+1,size:nodes.length,parent},
    ...(node.children.length&&isOpen(node)?visibleRows(node.children,isOpen,level+1,node.id):[])]);
}
