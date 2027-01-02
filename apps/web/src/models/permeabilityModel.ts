import {baseQuantity,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef} from '../../../../src/geolab/identity.ts';
import type {RowRef} from '../../../../src/geolab/identity.ts';
import type {PermeabilityEquation,PermeabilityInput,PermeabilityKind,PermeabilityResult,PermeabilityRows,PresetInput} from '../adapters/compute/corePermeability.ts';
import {numberCell} from '../data.ts';
import {unitFactor} from '../explorerData.ts';
import {sampleIdentity} from '../scientificIdentity.ts';
import {sampleField,sourceGroups,subsetMembers,subsetScope} from '../subsets.ts';
import type {AnalysisSource,Subset,SubsetFilter} from '../subsets.ts';
import russian from '../ru.ts';
import type {KeptSettings} from '../workspace/chartSettings.ts';
import type {IdentifiedTable} from '../workspace/relations.ts';
import {modelSourceId} from '../workspace/screens.ts';
import type {ChartKind} from '../workspace/screens.ts';
import {hash} from './leverettModel.ts';
import type {RoleOption} from './leverettModel.ts';
import {cellText,header} from './logTable.ts';
import type {Translate} from './logTable.ts';
import type {PlotLine} from './modelTables.ts';
import type {ValueLine} from './shaleModel.ts';

export const permeabilityRoles=['sample','porosity','permeability','well','depth','condition'] as const;
export type PermeabilityRole=typeof permeabilityRoles[number];
/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type PermeabilitySettings={
  equation:PermeabilityEquation;
  /** Asked only where the equation depends on it. Empty means not chosen. */flow:PermeabilityKind|'';
  /** Identity of a field or of a measurement group. Empty means not chosen. */roles:Readonly<Record<PermeabilityRole,string>>;
  /** Test condition of several. Empty means not chosen. */condition:string;
  /** Limits of the classes in µm, in one line. */limits:string;
  /** The user has checked the limits. Changing them takes the consent back. */confirmed:boolean;
  /** Subsets made from the classes, by the number of the class. Empty where a class had no samples. */subsets:readonly string[];
};
export const defaultPermeability:PermeabilitySettings={equation:'fzi',flow:'',roles:{sample:'',porosity:'',permeability:'',well:'',depth:'',condition:''},condition:'',limits:'',confirmed:false,subsets:[]};
export const equationTitles:Record<PermeabilityEquation,string>={fzi:'Permeability by FZI',r35:'Permeability by R35'};
export const valueNames:Record<PermeabilityEquation,string>={fzi:'FZI',r35:'R35'};
export const flowKinds:Record<PermeabilityKind,string>={air:'Gas, without correction',klinkenberg:'Corrected by Klinkenberg',other:'Another or unknown'};
/** Usual limits of pore throat size, µm: nano, micro, meso, macro and mega. Source: docs/science/core-permeability.md. */
export const throatLimits='0.1; 0.5; 2; 10';
export const MAX_LIMITS=7;
const MICROMETRE=1e-6,MD=unitFactor('absolute_permeability_m2','mD')!;

const quantityOf:Partial<Record<PermeabilityRole,string>>={porosity:'porosity_fraction',permeability:'absolute_permeability_m2',depth:'depth_m'};
/** Fields that can take a role. A published dataset names its samples and wells itself. */
export function permeabilityOptions({local,scientific}:AnalysisSource,role:PermeabilityRole):RoleOption[]{
  const quantity=quantityOf[role];
  if(local)return local.table.headers.flatMap((label,index)=>{
    const mapping=local.units?.[index];
    return quantity&&baseQuantity(mapping?.quantity)!==quantity?[]:[{key:local.identity.fields[index],label,...mapping&&{unit:unitLabel(mapping.unit)}}];
  });
  if(!scientific||role!=='porosity'&&role!=='permeability')return [];
  const [property,unit]=role==='porosity'?['porosity','1']:['absolute_permeability','m2'];
  return sourceGroups(scientific).filter(group=>group.property===property&&group.unit===unit).map(({key,label,unit})=>({key,label,unit}));
}
const names:Partial<Record<PermeabilityRole,RegExp>>={sample:/sample|plug|core|образ|керн/i,well:/well|скв/i,condition:/condition|confin|stress|услов|обжим/i};
/** Suggests what is clear from declared quantities and from names. The page shows every choice. */
export function suggestPermeability(source:AnalysisSource,equation:PermeabilityEquation='fzi'):PermeabilitySettings{
  const roles=suggestRoles(source);
  return {...defaultPermeability,equation,roles,flow:suggestFlow(source,roles.permeability)};
}
/** A kind that the column names itself. */
export function suggestFlow(source:AnalysisSource,field:string):PermeabilityKind|''{
  const name=source.local&&permeabilityOptions(source,'permeability').find(option=>option.key===field)?.label||'';
  return /klink|клинк/i.test(name)?'klinkenberg':/\b(air|gas)\b|(^|[^а-я])(газ|возд)/i.test(name)?'air':'';
}
const suggestRoles=(source:AnalysisSource)=>Object.fromEntries(permeabilityRoles.map(role=>{
    const options=permeabilityOptions(source,role),name=names[role];
    return [role,name?options.find(option=>name.test(option.label))?.key??'':options.length===1?options[0].key:''];
  })) as PermeabilitySettings['roles'];

export type CoreRows={rows:Required<PermeabilityRows>;/** Row or sample that the selection uses. */refs:string[];/** Metres. */depths:(number|null)[];conditions:string[]};
export const noCoreRows=():CoreRows=>({rows:{sample:[],porosity:[],permeability:[],well:[],condition:[]},refs:[],depths:[],conditions:[]});
/** Measurements in SI units. Rows outside the checked subsets are left out before the calculation. */
export function readCore({local,scientific}:AnalysisSource,{roles}:Pick<PermeabilitySettings,'roles'>,members?:ReadonlySet<string>):CoreRows{
  const found=noCoreRows(),{rows,refs,depths}=found;
  if(local){
    const text=(role:PermeabilityRole)=>{const column=local.identity.fields.indexOf(roles[role]);return (row:readonly string[])=>row[column]?.trim()||null;};
    const number=(role:PermeabilityRole)=>{
      const column=local.identity.fields.indexOf(roles[role]),mapping=local.units?.[column],factor=mapping&&unitFactor(mapping.quantity,mapping.unit);
      return (row:readonly string[])=>{const value=numberCell(row[column]??'',local.decimal);return value===null||factor===undefined?null:value*factor;};
    };
    const sample=text('sample'),well=text('well'),condition=text('condition'),porosity=number('porosity'),permeability=number('permeability'),depth=number('depth');
    for(const [index,row] of local.table.rows.entries()){
      const ref=local.identity.rows[index];
      if(members&&!members.has(ref))continue;
      refs.push(ref);depths.push(depth(row));
      rows.sample.push(sample(row));rows.well.push(well(row));rows.condition.push(condition(row));rows.porosity.push(porosity(row));rows.permeability.push(permeability(row));
    }
  }else if(scientific){
    const groups=sourceGroups(scientific),valuesOf=(key:string)=>{
      const values=new Map<string,number[]>();
      for(const row of groups.find(group=>group.key===key)?.rows??[]){
        const id=sampleIdentity(row);
        values.set(id,[...values.get(id)??[],Number(row.value)]);
      }
      return values;
    };
    const porosity=valuesOf(roles.porosity),permeability=valuesOf(roles.permeability),used=new Set<string>();
    for(const row of scientific.samples){
      const id=sampleIdentity(row);
      if(members&&!members.has(id))continue;
      const own=porosity.get(id)??[],flows=permeability.get(id)??[],label=String(row.original_sample_label??row.sample_id),name=used.has(label)?label+' · '+(used.size+1):label;
      used.add(name);
      // Repeated measurements are not averaged. Every one of them gets a row, and Core refuses a sample that disagrees with itself.
      for(let index=0;index<Math.max(1,own.length,flows.length);index++){
        refs.push(id);depths.push(row.depth_m==null||row.depth_m===''?null:Number(row.depth_m));
        rows.sample.push(name);rows.well.push(row.well_id==null||row.well_id===''?null:String(row.well_id));rows.condition.push(null);
        rows.porosity.push(own[index%own.length]??null);rows.permeability.push(flows[index%flows.length]??null);
      }
    }
  }
  return {...found,conditions:[...new Set(rows.condition.filter(item=>item!==null))].sort()};
}

/** Limits in µm from one line: "0.5; 1.2; 3". Undefined when a part of it is not a number. */
export function readLimits(text:string):number[]|undefined{
  const values=text.split(/[;\s]+/).filter(Boolean).map(part=>numberCell(part.replace(',','.'),'.'));
  return values.every(value=>value!==null)?values:undefined;
}
export type PreparedPermeability={rows:CoreRows;/** Complete data, before there are limits. */data?:PresetInput;input?:PermeabilityInput;/** What stands in the way of the calculation. */problem?:string;fingerprint?:string};
export function preparePermeability(source:AnalysisSource|undefined,settings:PermeabilitySettings,rows:CoreRows):PreparedPermeability{
  if(!source)return {rows,problem:'The data of the model are not loaded.'};
  const {roles}=settings,known=(role:PermeabilityRole)=>permeabilityOptions(source,role).some(option=>option.key===roles[role]);
  if(!known('porosity')||!known('permeability')||source.local&&!known('sample'))return {rows,problem:'Choose the columns of the data.'};
  const {conditions}=rows,chosen=conditions.includes(settings.condition);
  if(conditions.length+Number(rows.rows.condition.includes(null))>1&&!chosen&&conditions.length)return {rows,problem:'Choose one test condition. Porosity and permeability of a sample change with pressure.'};
  const {sample,porosity,permeability,well,condition}=rows.rows;
  const data:PresetInput={rows:{sample,porosity,permeability,...well.some(Boolean)&&{well},...conditions.length>0&&{condition}},...conditions.length>0&&{condition:chosen?settings.condition:conditions[0]}};
  if(settings.equation==='r35'&&!settings.flow)return {rows,data,problem:'Choose the kind of permeability.'};
  const problem=(problem:string)=>({rows,data,problem}),limits=readLimits(settings.limits);
  if(!limits)return problem('Enter the limits as numbers separated by semicolons.');
  if(!limits.length)return problem('Enter the limits of the classes or take the suggested ones.');
  if(limits.length>MAX_LIMITS)return problem('There can be no more than seven limits.');
  if(limits.some((value,index)=>value<=(limits[index-1]??0)))return problem('Limits must be positive and go up.');
  if(!settings.confirmed)return problem('Confirm the limits. The calculation starts after that.');
  const input:PermeabilityInput={...data,equation:settings.equation,...settings.equation==='r35'&&settings.flow&&{permeabilityKind:settings.flow},limits:limits.map(value=>value*MICROMETRE)};
  return {rows,data,input,fingerprint:hash(JSON.stringify(['permeability',settings.equation,input,rows.refs]))};
}

/** A finished calculation with the rows it was made from. It is enough to draw the charts without Python. */
export type PermeabilityStored={fingerprint:string;result:PermeabilityResult;/** Row or sample of every used measurement. */refs:readonly string[];depths:readonly (number|null)[]};
export const keepPermeability=({fingerprint,rows}:PreparedPermeability,result:PermeabilityResult):PermeabilityStored=>({fingerprint:fingerprint!,result,
  refs:result.samples.map(({row})=>rows.refs[row]),depths:result.samples.map(({row})=>rows.depths[row])});

/** Lines, points and subsets of a class have one color. */
export const classColors=['#1f6fb2','#c2410c','#15803d','#7c3aed','#b4234b','#0e7490','#a16207','#475569'] as const;
export const micrometres=(value:number)=>value/MICROMETRE;
/** Limits of a class without a unit: "<0.5", "0.5–1.2", "≥1.2". */
export const classRange=({from,to}:{from:number|null;to:number|null},number:(value:number)=>string)=>
  from===null?'<'+number(micrometres(to!)):to===null?'≥'+number(micrometres(from)):number(micrometres(from))+'–'+number(micrometres(to));

/** Numbers of the fields never change, so charts keep their axes. Optional ones stand last. */
const fields=['Sample','Class','Porosity [%]','Permeability [mD]','RQI [µm]','Normalized porosity φz','FZI [µm]','Permeability by the line of the class [mD]','Well','Depth [m]','R35 [µm]'];
const units:Record<number,{quantity:string;unit:string}>={2:{quantity:'porosity_fraction',unit:'%'},3:{quantity:'absolute_permeability_m2',unit:'mD'},7:{quantity:'absolute_permeability_m2',unit:'mD'},9:{quantity:'depth_m',unit:'m'}};
const gray='#6b7280';
/** A row for every sample. Rows are those of the source, so a selection is seen in both. */
export function permeabilityTable(model:string,name:string,{result,...stored}:PermeabilityStored,t:Translate):{table:IdentifiedTable;lines:PlotLine[];marks:ValueLine[]}{
  // Classes stand in order in the table and in the legend.
  const order=result.samples.map((_,index)=>index).sort((a,b)=>result.samples[a].class-result.samples[b].class||a-b),samples=order.map(index=>result.samples[index]),refs=order.map(index=>stored.refs[index]),depths=order.map(index=>stored.depths[index]);
  const {classes,straight}=result,equation=result.equation??'fzi',hidden=equation==='fzi'?[10]:[4,5,6],id=modelSourceId(model,'samples'),own=localSourceRef(id);
  const shown=fields.map((_,index)=>index).filter(index=>index===8?samples.some(item=>item.well):index===9?depths.some(depth=>depth!==null):!hidden.includes(index)),at=(field:number)=>shown.indexOf(field);
  const rows=samples.map((item,index)=>{
    const row=[item.sample,t('Class')+' '+(item.class+1),cellText(item.porosity*100),cellText(item.permeability/MD),cellText(item.rqi===undefined?null:micrometres(item.rqi)),cellText(item.normalizedPorosity??null),cellText(micrometres(item.value)),cellText(item.calculated/MD),item.well??'',cellText(depths[index]),cellText(micrometres(item.value))];
    return shown.map(column=>row[column]);
  });
  const filled=classes.flatMap((item,index)=>item.mean===null?[]:[{...item,mean:item.mean,porosity:item.porosity!,index,color:classColors[index],series:`${t('Class')} ${index+1}`,name:`${t('Class')} ${index+1}: ${valueNames[equation]} ${Number(micrometres(item.mean).toPrecision(3))} ${t('µm')}`}]);
  const practical=(line:readonly (readonly [number,number])[])=>line.map(([porosity,permeability]):[number,number]=>[porosity*100,permeability/MD]);
  const flows=samples.flatMap(item=>[item.permeability/MD,item.calculated/MD]),ratio=(porosity:number)=>porosity/(1-porosity);
  return {table:{id,name,decimal:'.',table:{headers:shown.map(index=>header(fields[index],t)),rows},units:Object.fromEntries(shown.flatMap((field,index)=>units[field]?[[index,units[field]]]:[])),
      identity:{source:own,rows:refs as RowRef[],fields:shown.map(index=>fieldRef(own,index)),ordinals:rows.map((_,index)=>String(index+1)),checksum:null,parsing:{}}},
    lines:[...filled.map(({index,name,series,color,line}):PlotLine=>({id:'class-'+index,name,series,color,dash:[],x:at(2),y:at(3),points:practical(line)})),
      ...straight?[{id:'straight',name:t('One straight line'),color:gray,dash:[8,5],x:at(2),y:at(3),points:practical(straight.line)}]:[],
      // FZI is the slope: RQI = FZI · φz.
      ...(equation==='fzi'?filled:[]).map(({index,name,series,color,mean,porosity}):PlotLine=>({id:'slope-'+index,name,series,color,dash:[],x:at(5),y:at(4),points:porosity.map(ratio).map((place):[number,number]=>[place,micrometres(mean)*place])})),
      {id:'equal',name:t('Exact match'),color:gray,dash:[],x:at(3),y:at(7),points:[[Math.min(...flows),Math.min(...flows)],[Math.max(...flows),Math.max(...flows)]]}],
    marks:classes.flatMap(({to},index)=>to===null?[]:[{column:at(equation==='fzi'?6:10),value:micrometres(to),name:`${t('Limit')} ${index+1}`,color:classColors[index+1],dash:[6,4]}])};
}

export type PermeabilityChart={title:string;kind:ChartKind;part:'samples';x?:number;y?:number;logX?:boolean;logY?:boolean};
const charts:readonly PermeabilityChart[]=[
  {title:'Permeability and porosity',kind:'crossplot',part:'samples',x:2,y:3,logY:true},
  {title:'RQI and φz',kind:'crossplot',part:'samples',x:5,y:4,logX:true,logY:true},
  {title:'FZI histogram',kind:'histogram',part:'samples',x:6},
  {title:'R35 histogram',kind:'histogram',part:'samples',x:10},
  {title:'Line of the class and measured',kind:'crossplot',part:'samples',x:3,y:7,logX:true,logY:true},
  {title:'Table of values',kind:'table',part:'samples'},
];
export const permeabilityCharts:Record<PermeabilityEquation,readonly PermeabilityChart[]>={fzi:charts.filter(chart=>chart.x!==10),r35:charts.filter(chart=>chart.x!==5&&chart.x!==6)};
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function permeabilityChartSettings(model:string,{kind,part,x,y,logX=false,logY=false}:PermeabilityChart):KeptSettings{
  const kept:KeptSettings=new Map(),source=localSourceRef(modelSourceId(model,part)),field=(index:number)=>({field:fieldRef(source,index),name:fields[index]});
  if(kind==='histogram'){kept.set('column',field(x!));kept.set('xScale','log');return kept;}
  if(x===undefined||y===undefined)return kept;
  kept.set('axes',{x:field(x).field,y:field(y).field,logX,logY});
  kept.set('axisNames',[field(x),field(y)]);
  kept.set('histX',false);kept.set('histY',false);kept.set('scaleChosen',true);
  kept.set('table:group',field(1));
  // Colors stay when the language is switched.
  kept.set('seriesStyles',classColors.flatMap((color,index)=>['Class',russian.Class].map(word=>word+' '+(index+1)).map(name=>[JSON.stringify([1,name]),{color,label:name}])));
  return kept;
}

export type ClassSubset=Pick<Subset,'name'|'filters'>&{/** From zero. */class:number};
const condition=(field:string,categories:Iterable<string>):SubsetFilter=>({id:crypto.randomUUID(),field,operator:'category',value:'',upper:'',categories:[...new Set(categories)].sort(),lowerClosed:true,upperClosed:true});
/** Ordinary conditions of the source table that choose the samples of every class. */
export function classSubsets(source:AnalysisSource,{roles}:PermeabilitySettings,{result,refs}:PermeabilityStored,nameOf:(number:number)=>string):{subsets:ClassSubset[];problem?:string}{
  const scope=subsetScope(source)!,places=new Map(scope.records.map((record,index)=>[record.ref!,index]));
  const wanted=source.local?[roles.sample,roles.well,roles.condition].filter(Boolean):[sampleField('sample_id')];
  const columns=wanted.map(field=>({field,column:scope.schema.fields.findIndex(item=>item.ref===field)})).filter(({column})=>column>=0);
  const classOf=new Map(refs.map((ref,index)=>[ref,result.samples[index].class]));
  const subsets=result.classes.flatMap((_,number)=>{
    const rows=refs.filter(ref=>classOf.get(ref)===number&&places.has(ref)).map(ref=>scope.records[places.get(ref)!].cells);
    return rows.length?[{class:number,name:nameOf(number),filters:columns.map(({field,column})=>condition(field,rows.map(cells=>cells[column])))}]:[];
  });
  // One name in two wells can bring a sample of another class.
  const mixed=subsets.some(({class:number,filters})=>[...subsetMembers(scope,filters).ids].some(ref=>(classOf.get(ref)??number)!==number));
  return mixed?{subsets:[],problem:'One sample name stands in several wells, so the classes cannot be written as conditions. Choose a column with unique names.'}:{subsets};
}
const print=(filters:readonly SubsetFilter[])=>JSON.stringify(filters.map(({id:_,categories,...filter})=>[Object.entries(filter).sort(),[...categories].sort()]));
/** Subsets made before against the classes as they are now. */
export function compareSubsets(made:readonly string[],subsets:readonly Subset[],now:readonly ClassSubset[]):'none'|'same'|'different'{
  const found=made.map(id=>subsets.find(subset=>subset.id===id));
  if(!found.some(Boolean))return 'none';
  return now.every(({class:number,filters})=>found[number]&&print(found[number].filters)===print(filters))&&found.every((subset,number)=>!subset||now.some(item=>item.class===number))?'same':'different';
}
