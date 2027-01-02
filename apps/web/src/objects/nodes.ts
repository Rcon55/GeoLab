import {unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import type {TableSource} from '../explorerData';
import type {PublicSource} from '../publicData';
import type {LogSource} from '../logs/logSource';
import type {QueryInput} from '../scientificQuery';
import type {LocalProjectSource} from '../../../../src/geolab/project_io/source';
import type {Page} from '../routes';
import type {Layering} from '../picking/layering';
import type {DepthMatch} from '../picking/matching';
import type {Strata} from '../picking/stratigraphy';
import {baseSource,defaultTitle,chartsOn,isModel} from '../workspace/screens.ts';
import {chainMembers} from '../models/chainModel.ts';
import type {ChartKind,ChartObject,Screen} from '../workspace/screens.ts';

export const recordSections=['samples','experiments','results','conditions','fluids'] as const satisfies readonly (keyof QueryInput)[];
export type RecordSection=typeof recordSections[number];
export type ObjectAction=
  |{type:'dataset';id:string}
  |{type:'records';id:string;section:RecordSection}
  |{type:'project'}
  |{type:'spectrum';id:string;logId:string}
  |{type:'image';id:string;logId:string}
  |{type:'subset';id:string;sourceId:string}
  |{type:'category';id:string}
  |{type:'chart';id:string}
  |{type:'screen';id:string}
  /** A chart in the list of a screen. */
  |{type:'placed';id:string;screen:string}
  |{type:'layering';id:string;logId:string}
  |{type:'match';id:string}
  |{type:'strata';id:string}
  |{type:'page';page:Page};
export type ObjectNode={
  /** Built from the identity of the object. It does not depend on order, name or language. */
  id:string;
  kind:'section'|'project'|'local'|'public'|'records'|'field'|'log'|'curve'|'spectrum'|'image'|'screen'|'model'|'subset'|'category'|'chart'|'layering'|'match'|'strata';
  name:string;/** Follows a translated name. */number?:number;chart?:ChartKind;
  /** The name is interface text and has a translation. Names of datasets and fields are shown as they are. */
  translated?:boolean;
  /** Mark of a subset or category on charts. */
  color?:string;/** Dataset of a subset or chart. */source?:string;
  count?:number;quantity?:string;unit?:string;unsaved?:boolean;/** A model without a complete calculation. */uncalculated?:boolean;/** A model of a chain. It leaves only with the chain. */member?:boolean;/** Named by the project and not loaded. */missing?:boolean;
  children:ObjectNode[];action?:ObjectAction;
};
export type ObjectState={
  datasets:readonly TableSource[];publicDatasets:readonly PublicSource[];logs?:readonly LogSource[];
  /** Published datasets that could not be loaded. */missing?:readonly {id:string;name:string}[];
  project?:{source:LocalProjectSource;unsaved:boolean};
  subsets?:readonly {id:string;sourceId:string;name:string;color?:string}[];
  categories?:readonly {id:string;name:string;color:string}[];
  charts?:readonly ChartObject[];screens?:readonly Screen[];
  /** Models without a complete calculation. */uncalculated?:ReadonlySet<string>;
  /** Divisions of logs into beds. */layerings?:readonly Layering[];/** Depth matches that say something. */matches?:readonly DepthMatch[];/** Wells with tops of horizons. */strata?:readonly Strata[];
  /** Category of every classified row. */
  assigned?:ReadonlyMap<string,string>;
};

export const datasetNode=(id:string)=>'dataset:'+id;
export const recordsNode=(id:string,section:RecordSection)=>'records:'+section+':'+id;
export const pageNode=(page:Page)=>'page:'+page;
export const projectNode='project';
export const subsetNode=(id:string)=>'subset:'+id;
export const categoryNode=(id:string)=>'category:'+id;
export const chartNode=(id:string)=>'chart:'+id;
export const layeringNode=(id:string)=>'layering:'+id;
/** One match for a log file. */export const matchNode=(logId:string)=>'match:'+logId;
export const strataNode=(logId:string)=>'strata:'+logId;
export const screenNode=(id:string)=>'screen:'+id;
export const placedNode=(screen:string,id:string)=>'placed:'+id+':'+screen;
export const subsetSection='section:subsets',categorySection='section:categories',screenSection='section:screens',modelSection='section:models';

function field(owner:string,index:number,name:string,mapping?:{quantity:string;unit:string}):ObjectNode{
  return {id:'field:'+index+':'+owner,kind:'field',name,children:[],...mapping&&{...mapping,unit:unitLabel(mapping.unit)}};
}

/** Describes everything the session holds. The tree keeps no copy of it. */
export function objectTree({datasets,publicDatasets,logs=[],missing=[],project,subsets=[],categories=[],charts=[],screens=[],uncalculated,layerings=[],matches=[],strata=[],assigned}:ObjectState):ObjectNode[]{
  const data:ObjectNode[]=[];
  if(project)data.push({id:projectNode,kind:'project',name:project.source.name,unsaved:project.unsaved,action:{type:'project'},
    children:project.source.columns.map(({name,mapping},index)=>field(projectNode,index,name,
      mapping?{quantity:mapping.quantity,unit:mapping.inputUnit}:undefined))});
  for(const {id,name,table,units} of datasets)data.push({id:datasetNode(id),kind:'local',name,count:table.rows.length,
    action:{type:'dataset',id},children:table.headers.map((header,index)=>field(datasetNode(id),index,header,units?.[index]))});
  for(const {id,name,data:records} of publicDatasets)data.push({id:datasetNode(id),kind:'public',name,count:records.results.length,
    action:{type:'dataset',id},children:recordSections.map(section=>({id:recordsNode(id,section),kind:'records',name:section,translated:true,
      count:records[section].length,children:[],action:{type:'records',id,section}}))});
  for(const {id,name} of missing)data.push({id:datasetNode(id),kind:'public',name,missing:true,children:[],action:{type:'dataset',id}});
  for(const {id,name,logs:{curves},quantities,spectra,images} of logs)data.push({id:datasetNode(id),kind:'log',name,count:curves.length,action:{type:'dataset',id},
    children:[...spectra.map<ObjectNode>(spectrum=>({id:spectrum.id,kind:'spectrum',name:spectrum.name,unit:spectrum.unit||undefined,count:spectrum.positions.length,children:[],action:{type:'spectrum',id:spectrum.id,logId:id}})),
      ...images.map<ObjectNode>(image=>({id:image.id,kind:'image',name:image.name,unit:image.parts.manifest.unit||undefined,count:image.parts.manifest.points,children:[],action:{type:'image',id:image.id,logId:id}})),
      ...curves.map<ObjectNode>(({position,name,unit})=>({id:'curve:'+position+':'+datasetNode(id),kind:'curve',name,children:[],unit:unitLabel(unit)||undefined,quantity:quantities[position]}))]});
  const sources=[...datasets,...publicDatasets,...missing,...logs],rows=new Map<string,number>();
  for(const id of assigned?.values()??[])rows.set(id,(rows.get(id)??0)+1);
  // Both sections appear with their first object.
  const chosen:ObjectNode[]=[];
  if(subsets.length)chosen.push({id:subsetSection,kind:'section',name:'Subsets',translated:true,children:subsets.map(({id,sourceId,name,color})=>
    ({id:subsetNode(id),kind:'subset',name,color,source:sources.find(source=>source.id===sourceId)?.name,children:[],action:{type:'subset',id,sourceId}}))});
  if(categories.length)chosen.push({id:categorySection,kind:'section',name:'Categories',translated:true,children:categories.map(({id,name,color})=>
    ({id:categoryNode(id),kind:'category',name,color,count:rows.get(id)??0,children:[],action:{type:'category',id}}))});
  const all={items:charts,last:{}};
  const chartFields=({kind,number,name,sourceId,...chart}:ChartObject)=>({kind:'chart' as const,chart:kind,...(name?{name}:{name:defaultTitle({kind,...chart}),number,translated:true}),
    source:sources.find(source=>source.id===baseSource(all,sourceId))?.name,children:[]});
  const chartNodes=(items:readonly ChartObject[]):ObjectNode[]=>items.map<ObjectNode>(chart=>({id:chartNode(chart.id),...chartFields(chart),...chart.chain&&{children:chartNodes(chainMembers(chart).flatMap(id=>charts.find(item=>item.id===id)??[])).map(node=>({...node,member:true}))},...uncalculated?.has(chart.id)&&{uncalculated:true},action:{type:'chart',id:chart.id}}));
  const inside=new Set(charts.flatMap(chainMembers)),models=charts.filter(chart=>isModel(chart)&&!inside.has(chart.id)),drawn=charts.filter(chart=>!isModel(chart));
  const own=screens.filter(screen=>!screen.alone).map<ObjectNode>(screen=>{
    const {id,name,number,dataset}=screen,shown=name||sources.find(source=>source.id===dataset)?.name;
    const children=chartsOn(screen).flatMap<ObjectNode>(chart=>{const found=charts.find(item=>item.id===chart);return found?[{id:placedNode(id,chart),...chartFields(found),action:{type:'placed',id:chart,screen:id}}]:[];});
    return {id:screenNode(id),kind:'screen',...(shown?{name:shown}:{name:'Screen',number,translated:true}),count:children.length,children,action:{type:'screen',id}};
  });
  return [
    {id:'section:data',kind:'section',name:'Data',translated:true,children:data},...chosen,
    {id:screenSection,kind:'section',name:'Screens',translated:true,children:[...own,
      {id:pageNode('/capillary'),kind:'screen',name:'Capillary Lab',translated:true,children:[],action:{type:'page',page:'/capillary'}}]},
    ...drawn.length?[{id:'section:charts',kind:'section' as const,name:'Charts and tables',translated:true,children:chartNodes(drawn)}]:[],
    ...layerings.length+matches.length+strata.length?[{id:'section:interpretation',kind:'section' as const,name:'Interpretation',translated:true,children:[...layerings.map<ObjectNode>(({id,logId,name,number,beds})=>
      ({id:layeringNode(id),kind:'layering',...(name?{name}:{name:'Beds',number,translated:true}),count:beds.length,source:logs.find(log=>log.id===logId)?.name,children:[],action:{type:'layering',id,logId}})),
      ...matches.map<ObjectNode>(({logId,sets,cores})=>({id:matchNode(logId),kind:'match',name:'Depth match',translated:true,count:sets.reduce((sum,set)=>sum+set.ties.length,0)+cores.reduce((sum,core)=>sum+core.runs.filter(run=>run.shift!==0).length,0),
        source:logs.find(log=>log.id===logId)?.name,children:[],action:{type:'match',id:logId}})),
      ...strata.map<ObjectNode>(({logId,tops})=>({id:strataNode(logId),kind:'strata',name:'Stratigraphy',translated:true,count:tops.length,source:logs.find(log=>log.id===logId)?.name,children:[],action:{type:'strata',id:logId}}))]}]:[],
    // Always in sight: an empty section leads to the catalog.
    {id:modelSection,kind:'section',name:'Models',translated:true,children:chartNodes(models),...!models.length&&{action:{type:'page' as const,page:'/models' as const}}},
    {id:pageNode('/dictionary'),kind:'section',name:'Dictionaries',translated:true,children:[],action:{type:'page',page:'/dictionary'}},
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
    // The chart itself is found in its own section.
    if(node.action?.type==='placed')return null;
    const children=node.children.map(visit).filter(child=>child!==null);
    if(children.length)open.add(node.id);
    const own=(node.kind!=='section'||node.action?.type==='page')&&label(node).toLocaleLowerCase().includes(wanted);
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
