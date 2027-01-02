import {baseQuantity,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {projectRelation} from '../../../../src/geolab/identity.ts';
import type {RowRef} from '../../../../src/geolab/identity.ts';
import type {LeverettForm,LeverettInput,LeverettResult} from '../adapters/compute/leverett.ts';
import {numberCell} from '../data.ts';
import {unitFactor} from '../explorerData.ts';
import {buildCurves,curveAxes} from '../curveModel.ts';
import {sampleIdentity} from '../scientificIdentity.ts';
import {sourceGroups} from '../subsets.ts';
import type {AnalysisSource} from '../subsets.ts';
import type {IdentifiedTable,WorkspaceRelation} from '../workspace/relations.ts';

export const leverettForms=['power','threshold','smooth','piecewise'] as const satisfies readonly LeverettForm[];
export const roles=['sample','porosity','permeability','pressure','saturation','branch','well'] as const;
export type Role=typeof roles[number];
/** Laboratory values of a textbook. They only fill the fields. Source: docs/science/leverett-model.md. */
export const fluidSystems={
  'air-mercury':{label:'Air — mercury',tension:'480',angle:'40',phase:'nonwetting'},
  'air-water':{label:'Air — water',tension:'72',angle:'0',phase:'wetting'},
  'oil-water':{label:'Oil — water',tension:'48',angle:'30',phase:'wetting'},
} as const;
export type FluidSystem=keyof typeof fluidSystems;
export const angleSides=['wetting','nonwetting'] as const;
export type Phase=typeof angleSides[number];

/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type LeverettSettings={
  /** Identity of a field, a measurement group or a curve axis. Empty means not chosen. */
  roles:Readonly<Record<Role,string>>;
  /** Branch of several. Empty means not chosen. */branch:string;
  system:FluidSystem|'';tension:string;/** Degrees through `angleThrough`. */angle:string;angleThrough:Phase;
  /** Phase of the saturation in the data. */phase:Phase;
  /** The user has checked the conditions. Changing them takes the consent back. */confirmed:boolean;
  forms:readonly LeverettForm[];
  /** Fit the lower saturation limit instead of the number. */fitLower:boolean;/** Percent. */lower:string;knots:number;
};
export const defaultSettings:LeverettSettings={
  roles:{sample:'',porosity:'',permeability:'',pressure:'',saturation:'',branch:'',well:''},branch:'',
  system:'',tension:'',angle:'',angleThrough:'wetting',phase:'wetting',confirmed:false,forms:['power','threshold','smooth'],fitLower:false,lower:'0',knots:5,
};

/** Data of a model: one source, and the table that a relationship joins to it. */
export type ModelSource={source:AnalysisSource;related?:{table:IdentifiedTable;relation:WorkspaceRelation}};
export type RoleOption={key:string;label:string;unit?:string};

const quantityOf:Partial<Record<Role,readonly string[]>>={porosity:['porosity_fraction'],permeability:['absolute_permeability_m2'],
  pressure:['capillary_pressure_pa','pressure_pa'],saturation:['water_saturation_fraction']};
const properties:Partial<Record<Role,string>>={porosity:'porosity',permeability:'absolute_permeability',pressure:'capillary_pressure',saturation:'saturation'};

/** Fields that can take a role. Porosity and permeability can stand in the related table. */
export function roleOptions({source,related}:ModelSource,role:Role):RoleOption[]{
  const {local,scientific}=source,property=properties[role];
  if(local){
    const own=(table:IdentifiedTable,suffix='')=>table.table.headers.flatMap((name,index)=>{
      const mapping=table.units?.[index];
      return quantityOf[role]&&!quantityOf[role].includes(baseQuantity(mapping?.quantity)??'')?[]:[{key:table.identity.fields[index],label:name+suffix,...mapping&&{unit:unitLabel(mapping.unit)}}];
    });
    return [...own(local),...related&&(role==='porosity'||role==='permeability'||role==='well')?own(related.table,' · '+related.table.name):[]];
  }
  if(scientific&&role==='well')return scientific.samples.some(sample=>sample.well_id!=null&&sample.well_id!=='')?[{key:'well_id',label:'well_id'}]:[];
  if(!scientific||!property)return [];
  if(role==='pressure'||role==='saturation')return curveAxes(scientific).filter(axis=>axis.property===property&&axis.unit===(role==='pressure'?'Pa':'1')).map(({key,label,unit})=>({key,label,unit}));
  return sourceGroups(scientific).filter(group=>group.property===property&&group.unit===(role==='porosity'?'1':'m2')).map(({key,label,unit})=>({key,label,unit}));
}
const sampleName=/sample|plug|core|образ|керн/i,wellName=/well|скв/i;
/** Suggests what is clear from declared quantities. The page shows every choice. */
export function suggestRoles(data:ModelSource):LeverettSettings['roles']{
  const choice=(role:Role)=>{const options=roleOptions(data,role);return options.length===1?options[0].key:'';};
  const local=data.source.local,names=local?roleOptions(data,'sample').filter(option=>sampleName.test(option.label)):[];
  const wells=roleOptions(data,'well').filter(option=>wellName.test(option.label));
  return {sample:names[0]?.key??'',porosity:choice('porosity'),permeability:choice('permeability'),pressure:choice('pressure'),saturation:choice('saturation'),branch:'',well:wells[0]?.key??''};
}

type Steps={[Key in keyof LeverettInput['steps']]-?:NonNullable<LeverettInput['steps'][Key]>};
export type ModelRows={steps:Steps;/** Row or sample that the selection uses, for every step. */refs:string[];branches:string[]};
const noSteps=():Steps=>({sample:[],pressure:[],saturation:[],porosity:[],permeability:[],branch:[],well:[]});

export const noRows=():ModelRows=>({steps:noSteps(),refs:[],branches:[]});

/** Steps in SI units. Rows outside the checked subsets are left out before the calculation. */
export function readRows({source,related}:ModelSource,{roles}:Pick<LeverettSettings,'roles'>,members?:ReadonlySet<string>):ModelRows{
  const steps=noSteps(),refs:string[]=[];
  const {local,scientific}=source;
  if(local){
    const reader=(table:IdentifiedTable,key:string,scaled=true)=>{
      const column=table.identity.fields.indexOf(key),mapping=table.units?.[column];
      if(column<0)return;
      const factor=scaled?mapping&&unitFactor(mapping.quantity,mapping.unit):1;
      return {number(row:readonly string[]){
        const value=numberCell(row[column]??'',table.decimal);
        return value===null||factor===undefined?null:value*factor;
      },text:(row:readonly string[])=>row[column]?.trim()||null};
    };
    const sample=reader(local,roles.sample,false),branch=reader(local,roles.branch,false),pressure=reader(local,roles.pressure),saturation=reader(local,roles.saturation);
    const linked=related&&new Map(related.table.identity.rows.map((ref,index)=>[ref,related.table.table.rows[index]]));
    const ownWell=reader(local,roles.well,false),otherWell=related&&reader(related.table,roles.well,false);
    const well=(row:readonly string[],ref:RowRef)=>{
      if(ownWell||!otherWell)return ownWell?.text(row)??null;
      const names=new Set([...projectRelation(related.relation.index,[ref])].map(item=>{const row=linked!.get(item);return row?otherWell.text(row):null;}));
      return names.size===1?[...names][0]:null;
    };
    const property=(key:string)=>{
      const own=reader(local,key),other=related&&reader(related.table,key);
      if(own||!other)return (row:readonly string[])=>own?.number(row)??null;
      // Several related rows can disagree. The steps of a sample carry all their values, and Core refuses the sample.
      const used=new Map<string,number>();
      return (_:readonly string[],ref:RowRef)=>{
        const values=[...new Set([...projectRelation(related.relation.index,[ref])].flatMap(item=>{const row=linked!.get(item);return (row&&other.number(row))??[];}))];
        if(values.length<2)return values[0]??null;
        const name=JSON.stringify(values),at=used.get(name)??0;
        used.set(name,at+1);
        return values[at%values.length];
      };
    };
    const porosity=property(roles.porosity),permeability=property(roles.permeability);
    for(const [index,row] of local.table.rows.entries()){
      const ref=local.identity.rows[index];
      if(members&&!members.has(ref))continue;
      refs.push(ref);
      steps.sample.push(sample?.text(row)??null);steps.branch.push(branch?.text(row)??null);steps.well.push(well(row,ref));
      steps.pressure.push(pressure?.number(row)??null);steps.saturation.push(saturation?.number(row)??null);
      steps.porosity.push(porosity(row,ref));steps.permeability.push(permeability(row,ref));
    }
  }else if(scientific){
    const groups=sourceGroups(scientific),scalar=(key:string)=>{
      const found=new Map<string,number|null>();
      for(const row of groups.find(group=>group.key===key)?.rows??[]){
        const id=sampleIdentity(row),value=Number(row.value);
        // Repeated measurements are not averaged, so such a sample has no value.
        found.set(id,found.has(id)?null:value);
      }
      return found;
    };
    const porosity=scalar(roles.porosity),permeability=scalar(roles.permeability);
    const wells=new Map(scientific.samples.map(row=>[sampleIdentity(row),row.well_id==null||row.well_id===''?null:String(row.well_id)]));
    const labels=new Map(scientific.samples.map(row=>[sampleIdentity(row),String(row.original_sample_label??row.sample_id)])),names=new Map<string,string>();
    // Two samples can have one label.
    for(const [id,label] of labels)names.set(id,[...names.values()].includes(label)?label+' · '+(names.size+1):label);
    const {curves}=buildCurves(scientific,roles.pressure,roles.saturation),cycles=new Map<string,Set<string>>();
    for(const {branch,cycle} of curves)cycles.set(branch,(cycles.get(branch)??new Set()).add(cycle));
    for(const curve of curves){
      const id=sampleIdentity({dataset_id:curve.datasetId||null,version:curve.version||null,sample_id:curve.sampleId});
      if(members&&!members.has(id))continue;
      for(const {x,y,reason} of curve.points){
        if(reason)continue;
        refs.push(id);
        steps.sample.push(names.get(id)??curve.sampleId);// A repeated cycle starts from trapped fluid, so it is a separate choice.
        steps.branch.push(curve.branch==='unknown'?null:curve.branch+(cycles.get(curve.branch)!.size>1?'#'+curve.cycle:''));
        steps.well.push(wells.get(id)??null);
        steps.pressure.push(Number(x!.value));steps.saturation.push(Number(y!.value));
        steps.porosity.push(porosity.get(id)??null);steps.permeability.push(permeability.get(id)??null);
      }
    }
  }
  return {steps,refs,branches:[...new Set(steps.branch.filter(item=>item!==null))].sort()};
}

const typed=(value:string)=>value.trim()?numberCell(value.replace(',','.'),'.'):null;
export type Prepared={input?:LeverettInput;/** What stands in the way of the calculation. */problem?:string;fingerprint?:string;rows:ModelRows};
export function prepareModel(data:ModelSource|undefined,settings:LeverettSettings,members?:ReadonlySet<string>,read=()=>data?readRows(data,settings,members):noRows()):Prepared{
  const rows=read();
  const problem=(message:string):Prepared=>({rows,problem:message});
  if(!data)return problem('The data of the model are not loaded.');
  const {roles:chosen,forms}=settings,known=(role:Role)=>roleOptions(data,role).some(option=>option.key===chosen[role]);
  if(!(['porosity','permeability','pressure','saturation'] as const).every(known)||data.source.local&&!known('sample'))return problem('Choose the columns of the data.');
  const unknown=rows.steps.branch.includes(null);
  if(rows.branches.length+Number(unknown)>1&&!rows.branches.includes(settings.branch))return problem('Choose one branch. Drainage and imbibition cannot be fitted together.');
  const tension=typed(settings.tension),angle=typed(settings.angle),lower=typed(settings.lower);
  if(tension===null||tension<=0)return problem('Enter the interfacial tension.');
  const through=angle===null?null:settings.angleThrough==='wetting'?angle:180-angle;
  if(through===null||through<0||through>=90)return problem('The angle through the wetting phase must be from 0 to 90 degrees, without 90.');
  if(!settings.fitLower&&(lower===null||lower<0||lower>=100))return problem('The lower saturation limit must be from 0 to 100 percent, without 100.');
  if(!forms.length)return problem('Choose at least one form of the curve.');
  if(!settings.confirmed)return problem('Confirm that the conditions fit your experiment. The calculation starts after that.');
  const {branch,well,...own}=rows.steps,columns=chosen.well?{...own,well}:own;
  const input:LeverettInput={steps:rows.branches.length?{...columns,branch}:columns,...rows.branches.length>0&&{branch:rows.branches.includes(settings.branch)?settings.branch:rows.branches[0]},
    conditions:{tension:tension/1000,angle:angle!,angleThrough:settings.angleThrough},saturationPhase:settings.phase,
    forms:leverettForms.filter(form=>forms.includes(form)),lowerLimit:settings.fitLower?null:lower!/100,knots:settings.knots};
  return {rows,input,fingerprint:hash(JSON.stringify([input,rows.refs]))};
}
/** Tells one input from another. It is not a protection against a deliberate change. */
export function hash(text:string){
  let a=0xdeadbeef,b=0x41c6ce57;
  for(let index=0;index<text.length;index++){
    const code=text.charCodeAt(index);
    a=Math.imul(a^code,2654435761);b=Math.imul(b^code,1597334677);
  }
  a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);
  b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);
  return (b>>>0).toString(16).padStart(8,'0')+(a>>>0).toString(16).padStart(8,'0');
}

/** A finished calculation with the rows it was made from. It is enough to draw the charts without Python. */
export type ModelResult={fingerprint:string;result:LeverettResult;/** Row or sample of every used step. */refs:readonly string[]};
export const keepResult=(prepared:Prepared,result:LeverettResult):ModelResult=>({fingerprint:prepared.fingerprint!,refs:result.rows.map(row=>prepared.rows.refs[row]),
  // Page shows how many steps are left out and why. Their list can be longer than the result.
  result:{...result,excludedSteps:[]}});
/** Saturation of the wetting phase falls when pressure grows. The opposite means that the phase is chosen wrong. */
export function risesWithPressure({result}:ModelResult){
  let step=0,rises=0,falls=0;
  for(const {steps} of result.samples){
    const rows=Array.from({length:steps},(_,index)=>step+index);
    step+=steps;
    const low=rows.reduce((best,row)=>result.J[row]<result.J[best]?row:best),high=rows.reduce((best,row)=>result.J[row]>result.J[best]?row:best);
    const change=result.saturation[high]-result.saturation[low];
    if(change>0)rises++;else if(change<0)falls++;
  }
  return rises>falls;
}

export type WorstSample={sample:string;/** Mean of the squared errors of all forms, as a root. */error:number;errors:(number|null)[];refs:string[]};
/** Samples that the fits without them predict worst. No form is preferred. */
export function worstSamples({result,refs}:ModelResult,count=5):WorstSample[]{
  const forms=result.prediction?.forms??[],found=forms.map(form=>new Map(form.errors.samples.map(item=>[item.sample,item.rmse])));
  let step=0;
  return result.samples.flatMap(({sample,steps})=>{
    const own=refs.slice(step,step+=steps),errors=found.map(form=>form.get(sample)??null),known=errors.filter(value=>value!==null);
    return known.length?[{sample,errors,refs:[...new Set(own)],error:Math.sqrt(known.reduce((sum,value)=>sum+value*value,0)/known.length)}]:[];
  }).sort((a,b)=>b.error-a.error).slice(0,count);
}
