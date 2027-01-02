import {baseQuantity,unitLabel} from '../../../../src/geolab/units/dictionary.ts';
import {fieldRef,localSourceRef,rowRef} from '../../../../src/geolab/identity.ts';
import type {RowRef} from '../../../../src/geolab/identity.ts';
import type {EndName,EndRule,FitWeights,RelativeCurve,RelativeEquation,RelativeInput,RelativePhase,RelativeResult,RelativeRows,Shape,ShapeName,TypedRelativeInput} from '../adapters/compute/relativePermeability.ts';
import {numberCell} from '../data.ts';
import {unitFactor} from '../explorerData.ts';
import {buildCurves,curveAxes} from '../curveModel.ts';
import {sampleIdentity,scopedIdentity} from '../scientificIdentity.ts';
import type {AnalysisSource} from '../subsets.ts';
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

export const phasePairs={
  'water-oil':{label:'Water and oil',phases:['Water','Oil'],axis:'Water saturation [%]'},
  'water-gas':{label:'Water and gas (or CO₂)',phases:['Water','Gas'],axis:'Water saturation [%]'},
  'oil-gas':{label:'Oil and gas',phases:['Oil','Gas'],axis:'Liquid saturation [%]'},
} as const;
export type PhasePair=keyof typeof phasePairs;
export const references={absolute:'Absolute permeability',effective:'Permeability to a phase at the end of its curve',other:'Another or unknown'} as const;
export type Reference=keyof typeof references;
export const relativeTitles:Readonly<Record<RelativeEquation,string>>={corey:'Relative permeability by Corey',let:'Relative permeability by LET'};
/** Parameters of one phase. */
export const shapeNames:Readonly<Record<RelativeEquation,readonly ShapeName[]>>={corey:['n'],let:['L','E','T']};
export const letNames=['L1','E1','T1','L2','E2','T2'] as const;
export type LetName=typeof letNames[number];
export const relativeRoles=['sample','saturation','kr1','kr2','branch','experiment'] as const;
export type RelativeRole=typeof relativeRoles[number];
export const endNames=['s1r','s2r','kr1','kr2'] as const satisfies readonly EndName[];
/** Where an end point comes from: the last point, a typed number or the identity of a field. Empty means not chosen. */
export type EndChoice={from:string;/** Percent for a saturation, a fraction for relative permeability. */value:string};
/** Everything the user sets on the page. Numbers are kept as they were typed. */
export type RelativeSettings={
  equation:RelativeEquation;
  /** Curves can also be drawn from typed parameters, without measurements. */input:'data'|'typed';
  pair:PhasePair|'';reference:Reference|'';
  /** Phase of the saturation in the data. Empty means not chosen. */axis:RelativePhase|'';
  /** Identity of a field or of a curve axis. Empty means not chosen. */roles:Readonly<Record<RelativeRole,string>>;
  ends:Readonly<Record<EndName,EndChoice>>;weights:FitWeights;
  /** Exponents of a calculation without measurements. */n1:string;n2:string;/** The same for LET: the name of a parameter and the number of a phase. */shapes:Readonly<Record<LetName,string>>;
  /** One curve for all samples. */common:boolean;
  /** The user has checked the phases and the end points. Changing them takes the consent back. */confirmed:boolean;
};
const noEnd:EndChoice={from:'',value:''};
export const defaultRelative:RelativeSettings={equation:'corey',input:'data',pair:'',reference:'',axis:'',roles:{sample:'',saturation:'',kr1:'',kr2:'',branch:'',experiment:''},
  ends:{s1r:noEnd,s2r:noEnd,kr1:noEnd,kr2:noEnd},weights:'log',n1:'',n2:'',shapes:{L1:'',E1:'',T1:'',L2:'',E2:'',T2:''},common:false,confirmed:false};
export const lastPoints:RelativeSettings['ends']={s1r:{from:'last',value:''},s2r:{from:'last',value:''},kr1:{from:'last',value:''},kr2:{from:'last',value:''}};

const quantityOf=(role:RelativeRole|EndName|'end')=>role==='saturation'||role==='s1r'||role==='s2r'?['water_saturation_fraction']:role==='kr1'||role==='kr2'?['relative_permeability_fraction']:undefined;
/** Fields that can take a role. A published dataset names its samples, branches and experiments itself. */
export function relativeOptions({local,scientific}:AnalysisSource,role:RelativeRole|EndName):RoleOption[]{
  const quantity=quantityOf(role);
  if(local)return local.table.headers.flatMap((label,index)=>{
    const mapping=local.units?.[index];
    return quantity&&!quantity.includes(baseQuantity(mapping?.quantity)??'')?[]:[{key:local.identity.fields[index],label,...mapping&&{unit:unitLabel(mapping.unit)}}];
  });
  const property=role==='saturation'?'saturation':role==='kr1'||role==='kr2'?'relative_permeability':undefined;
  return !scientific||!property?[]:curveAxes(scientific).filter(axis=>axis.property===property&&axis.unit==='1').map(({key,label,unit})=>({key,label,unit}));
}
const names:Partial<Record<RelativeRole,RegExp>>={sample:/sample|plug|core|образ|керн/i,branch:/branch|drainage|imbib|ветв|дренир|пропит/i,experiment:/experiment|test|run|опыт/i,kr1:/w|вод/i,kr2:/kro|krg|oil|gas|co2|нефт|газ/i};
/** Suggests what the names say. The page shows every choice, and the phases are chosen by the user. */
export function suggestRelative(source:AnalysisSource|undefined,equation:RelativeEquation='corey'):RelativeSettings{
  if(!source)return {...defaultRelative,equation,input:'typed'};
  const roles=Object.fromEntries(relativeRoles.map(role=>{
    const options=relativeOptions(source,role),name=names[role];
    return [role,name?options.find(option=>name.test(option.label))?.key??'':options.length===1?options[0].key:''];
  })) as RelativeSettings['roles'];
  return {...defaultRelative,equation,roles:{...roles,kr2:roles.kr2===roles.kr1?'':roles.kr2}};
}

type Columns={[Key in keyof RelativeRows]-?:NonNullable<RelativeRows[Key]>};
export type RelativeData={rows:Columns;/** Row or sample that the selection uses. */refs:string[]};
export const noRelative=():RelativeData=>({rows:{sample:[],saturation:[],experiment:[],branch:[],kr1:[],kr2:[],s1r:[],s2r:[],kr1e:[],kr2e:[]},refs:[]});
/** Measurements as fractions. Rows outside the checked subsets are left out before the calculation. */
export function readRelative({local,scientific}:AnalysisSource,{roles,ends}:Pick<RelativeSettings,'roles'|'ends'>,members?:ReadonlySet<string>):RelativeData{
  const found=noRelative(),{rows,refs}=found;
  if(local){
    const text=(field:string)=>{const column=local.identity.fields.findIndex(item=>item===field);return (row:readonly string[])=>row[column]?.trim()||null;};
    const number=(field:string)=>{
      const column=local.identity.fields.findIndex(item=>item===field),mapping=local.units?.[column],factor=mapping&&unitFactor(mapping.quantity,mapping.unit);
      return (row:readonly string[])=>{const value=numberCell(row[column]??'',local.decimal);return value===null||factor===undefined?null:value*factor;};
    };
    const words=(['sample','experiment','branch'] as const).map(role=>[role,text(roles[role])] as const);
    const numbers=[...(['saturation','kr1','kr2'] as const).map(role=>[role,number(roles[role])] as const),
      ...([['s1r','s1r'],['s2r','s2r'],['kr1e','kr1'],['kr2e','kr2']] as const).map(([column,end])=>[column,number(ends[end].from)] as const)];
    for(const [index,row] of local.table.rows.entries()){
      const ref=local.identity.rows[index];
      if(members&&!members.has(ref))continue;
      refs.push(ref);
      for(const [name,read] of words)rows[name].push(read(row));
      for(const [name,read] of numbers)rows[name].push(read(row));
    }
  }else if(scientific){
    const unique=(items:readonly (readonly [string,string])[])=>{
      const found=new Map<string,string>(),used=new Set<string>();
      for(const [id,label] of items){const name=used.has(label)?label+' · '+(found.size+1):label;used.add(name);found.set(id,name);}
      return found;
    };
    const samples=unique(scientific.samples.map(row=>[sampleIdentity(row),String(row.original_sample_label??row.sample_id)]));
    const experiments=unique(scientific.experiments.map(row=>[scopedIdentity(row,'experiment_id'),String(row.original_experiment_label??row.experiment_id)]));
    const curves=(['kr1','kr2'] as const).map(role=>[role,buildCurves(scientific,roles.saturation,roles[role]).curves] as const);
    // A repeated cycle starts from trapped fluid, and a repeat is a test of its own.
    const all=curves.flatMap(([,items])=>items),several=(key:'cycle'|'replicate')=>new Set(all.map(curve=>curve[key])).size>1,cycles=several('cycle'),repeats=several('replicate');
    for(const [role,items] of curves)for(const curve of items){
      const scope={dataset_id:curve.datasetId||null,version:curve.version||null},id=sampleIdentity({...scope,sample_id:curve.sampleId});
      if(members&&!members.has(id))continue;
      const experiment=(experiments.get(scopedIdentity({...scope,experiment_id:curve.experiment},'experiment_id'))??curve.experiment)+(repeats?' · '+(Number(curve.replicate)+1):'');
      for(const {x,y,reason} of curve.points){
        if(reason)continue;
        refs.push(id);
        for(const column of Object.values(rows))column.push(null);
        const at=refs.length-1;
        rows.sample[at]=samples.get(id)??curve.sampleId;rows.experiment[at]=experiment;
        rows.branch[at]=curve.branch==='unknown'?null:curve.branch+(cycles?'#'+curve.cycle:'');
        rows.saturation[at]=Number(x!.value);rows[role][at]=Number(y!.value);
      }
    }
  }
  return found;
}

const typed=(value:string)=>value.trim()?numberCell(value.replace(',','.'),'.'):null;
export type PreparedRelative={data:RelativeData;input?:RelativeInput|TypedRelativeInput;/** What stands in the way of the calculation. */problem?:string;fingerprint?:string};
export function prepareRelative(source:AnalysisSource|undefined,settings:RelativeSettings,data:RelativeData):PreparedRelative{
  const {roles,ends,pair,equation,input:mode}=settings,problem=(problem:string):PreparedRelative=>({data,problem});
  const number=(name:EndName)=>{const value=typed(ends[name].value),saturation=name==='s1r'||name==='s2r';return value===null||value<0||saturation&&value>=100||!saturation&&value===0?undefined:saturation?value/100:value;};
  const done=(input:RelativeInput|TypedRelativeInput,refs:readonly string[]):PreparedRelative=>({data,input,fingerprint:hash(JSON.stringify(['relative',pair,settings.reference,input,refs]))});
  if(mode==='typed'){
    if(!pair)return problem('Choose the pair of phases.');
    const [s1r,s2r,kr1,kr2]=endNames.map(number),shapes=([1,2] as const).map((phase):Shape=>Object.fromEntries(shapeNames[equation].map(name=>[name,typed(name==='n'?settings[`n${phase}`]:settings.shapes[`${name}${phase}`])??0])));
    if(s1r===undefined||s2r===undefined||kr1===undefined||kr2===undefined)return problem('Enter both residual saturations and both ends of the curves.');
    if(s1r+s2r>=1)return problem('The sum of the residual saturations must be less than 100 percent.');
    if(shapes.some(shape=>Object.values(shape).some(value=>value<=0)))return problem(equation==='let'?'Enter positive L, E and T of both phases.':'Enter positive exponents of both phases.');
    return done({equation,ends:{s1r,s2r,kr1,kr2},shapes:shapes as [Shape,Shape]},[]);
  }
  if(!source)return problem('The data of the model are not loaded.');
  const known=(role:RelativeRole)=>relativeOptions(source,role).some(option=>option.key===roles[role]),phases=(['kr1','kr2'] as const).filter(known);
  if(!known('saturation')||!phases.length||source.local&&!known('sample'))return problem('Choose the columns of the data.');
  if(phases.length===2&&roles.kr1===roles.kr2)return problem('One column cannot be both phases.');
  if(!pair)return problem('Choose the pair of phases.');
  if(!settings.axis)return problem('Choose the phase of the saturation in the data.');
  if(!settings.reference)return problem('Choose the permeability that the values are divided by.');
  const needed=endNames.filter(name=>name==='s1r'||name==='s2r'||phases.includes(name)),rules={} as Record<EndName,EndRule>;
  for(const name of endNames){
    const {from}=ends[name];
    if(from==='typed'){
      const value=number(name);
      if(value===undefined&&needed.includes(name))return problem(name==='s1r'||name==='s2r'?'A typed residual saturation must be from 0 to 100 percent, without 100.':'A typed end of a curve must be a positive number.');
      rules[name]={from:'typed',value:value??0};
    }else if(from==='last')rules[name]={from};
    else if(relativeOptions(source,name).some(option=>option.key===from))rules[name]={from:'column'};
    else if(needed.includes(name))return problem('Choose where each end point comes from.');
    else rules[name]={from:'last'};
  }
  if(!settings.confirmed)return problem('Confirm the phases and the end points. The calculation starts after that.');
  const {rows}=data,rules_=(name:EndName)=>rules[name].from==='column';
  const input:RelativeInput={equation,saturationPhase:settings.axis,weights:settings.weights,ends:rules,...settings.common&&{common:true},rows:{sample:rows.sample,saturation:rows.saturation,
    ...rows.experiment.some(Boolean)&&{experiment:rows.experiment},...rows.branch.some(Boolean)&&{branch:rows.branch},
    ...phases.includes('kr1')&&{kr1:rows.kr1},...phases.includes('kr2')&&{kr2:rows.kr2},
    ...rules_('s1r')&&{s1r:rows.s1r},...rules_('s2r')&&{s2r:rows.s2r},...rules_('kr1')&&{kr1e:rows.kr1e},...rules_('kr2')&&{kr2e:rows.kr2e}}};
  return done(input,data.refs);
}

/** A finished calculation with the rows it was made from. It is enough to draw the charts without Python. */
export type RelativeStored={fingerprint:string;pair:PhasePair;reference:Reference|'';weights:FitWeights;result:RelativeResult;/** Row or sample of every point. */refs:readonly string[]};
export const keepRelative=({fingerprint,data}:PreparedRelative,{pair,reference,weights,input}:RelativeSettings,result:RelativeResult):RelativeStored=>
  ({fingerprint:fingerprint!,pair:pair as PhasePair,reference:input==='typed'?'':reference,weights,result,refs:result.points.map(({row})=>data.refs[row])});

export const phaseNames=(pair:PhasePair|'')=>pair?phasePairs[pair].phases:['Phase 1','Phase 2'] as const;
const colors:Record<string,string>={Water:'#1f6fb2',Oil:'#15803d',Gas:'#c2410c'};
/** Lines of Corey next to LET: another shade of the phase. */
const shades:Record<string,string>={Water:'#8b5cf6',Oil:'#b45309',Gas:'#0f766e'};
const rivalColor=(pair:PhasePair,phase:RelativePhase)=>shades[phasePairs[pair].phases[phase-1]];
export const phaseColor=(pair:PhasePair,phase:RelativePhase)=>colors[phasePairs[pair].phases[phase-1]];
/** Branches of published datasets have known names, and a cycle stands after them. */
export const branchLabel=(branch:string|null|undefined,t:Translate)=>{if(!branch)return '';const [name,cycle]=branch.split('#');return t(name)+(cycle===undefined?'':' · '+t('cycle')+' '+cycle);};
/** Names one test. An experiment stands there only when a sample has several. */
export function curveLabel(curve:RelativeCurve,curves:readonly RelativeCurve[],t:Translate){
  const several=curves.some(item=>item.sample===curve.sample&&item.experiment!==curve.experiment);
  return [curve.sample,several&&curve.experiment,branchLabel(curve.branch,t)].filter(Boolean).join(' · ');
}
export const samplesOf=(result:RelativeResult)=>[...new Set(result.curves.filter(curve=>curve.shape).flatMap(curve=>curve.sample??[]))];

/** Tables of a result: `common` holds the points of all samples on one scale. Others have a row for every point, for every curve, and for every place of the calculated lines. `compare` is the points with the lines of LET and Corey. */
export type RelativePart='points'|'compare'|'common'|'parameters'|'curves';
/** One sample of a part. The name can hold any characters. */
export const partOf=(part:RelativePart,sample:string)=>sample?part+'@'+encodeURIComponent(sample):part;
export function readPart(value:string):{part:RelativePart;sample:string}{
  const [part,sample='']=value.split('@');
  return {part:part as RelativePart,sample:decodeURIComponent(sample)};
}
/** Numbers of the fields never change, so charts keep their axes. */
const fields=['Sample','Experiment','Branch of the test','Phase','Saturation [%]','Normalized saturation','Relative permeability','Relative permeability, calculated','In the fit'];
const parameterFields=['Sample','Experiment','Branch of the test','Phase','Exponent n','Residual saturation 1 [%]','Residual saturation 2 [%]','End of the curve','Points in the fit','Error of log₁₀ kr','Error of kr'];
const commonFields=['Sample','Experiment','Branch of the test','Phase','Normalized saturation of the first phase','kr divided by the end of its curve','The same by the common curve','Relative permeability','kr predicted without the sample','kr by the common curve'];
const letFields=['Sample','Experiment','Branch of the test','Phase','L','E','T','Residual saturation 1 [%]','Residual saturation 2 [%]','End of the curve','Points in the fit','Error of log₁₀ kr','Error of kr','Error with the number of parameters: LET','Error with the number of parameters: Corey','Exponent n by Corey','Probability of a chance gain'];
const percent={quantity:'water_saturation_fraction',unit:'%'},fraction={quantity:'relative_permeability_fraction',unit:'fraction'};
const dashes=[[],[8,5],[2,4],[9,4,2,4]];
export function relativeTable(model:string,name:string,place:string,{pair,weights,result,refs}:RelativeStored,t:Translate):{table:IdentifiedTable;lines:PlotLine[]}{
  const {part,sample}=readPart(place),{phases,axis}=phasePairs[pair],id=modelSourceId(model,place),own=localSourceRef(id),all=result.curves;
  const numbered=all.map((curve,number)=>({curve,number})).filter(({curve})=>!sample||curve.sample===sample),wanted=new Set(numbered.map(({number})=>number));
  const experiments=all.some(curve=>curve.experiment),branches=all.some(curve=>curve.branch),measured=all.some(curve=>curve.sample!==undefined);
  const optional=(index:number)=>index===0?measured:index===1?experiments:index===2?branches:true;
  const phaseOf=(curve:RelativeCurve)=>t(phases[curve.phase-1]),about=(curve:RelativeCurve)=>[curve.sample??'',curve.experiment??'',branchLabel(curve.branch,t),phaseOf(curve)];
  const make=(names:readonly string[],shown:number[],rows:string[][],rowRefs:readonly string[],units:Record<number,{quantity:string;unit:string}>):IdentifiedTable=>({id,name,decimal:'.',
    table:{headers:shown.map(index=>header(names[index],t)),rows:rows.map(row=>shown.map(index=>row[index]))},
    units:Object.fromEntries(shown.flatMap((field,index)=>units[field]?[[index,units[field]]]:[])),
    identity:{source:own,rows:rowRefs as RowRef[],fields:shown.map(index=>fieldRef(own,index)),ordinals:rows.map((_,index)=>String(index+1)),checksum:null,parsing:{}}});
  const madeUp=(rows:readonly unknown[])=>rows.map((_,index)=>rowRef(own,String(index+1)));
  if(part==='parameters'){
    const shape=shapeNames[result.equation],isLet=result.equation==='let',names=isLet?letFields:parameterFields,at=4+shape.length;
    const rows=numbered.map(({curve})=>[...about(curve),...shape.map(name=>cellText(curve.shape?.[name]??null)),...[curve.s1r,curve.s2r].map(value=>cellText(value===null?null:value*100)),cellText(curve.end),String(curve.points??0),cellText(curve.errors?.log??null),cellText(curve.errors?.linear??null),...isLet?[curve.adjusted?.[weights],curve.rival?.adjusted[weights],curve.rival?.shape.n,curve.rival?.chance].map(value=>cellText(value??null)):[]]);
    const own=phases.map(phase=>`${t('Residual saturation')}: ${t(phase).toLowerCase()} [%]`),named=names.map((field,index)=>index===at||index===at+1?own[index-at]:field);
    return {lines:[],table:make(named,names.map((_,index)=>index).filter(index=>optional(index)&&(measured||index<at+3)),rows,madeUp(rows),{[at]:percent,[at+1]:percent,[at+2]:fraction})};
  }
  if(part==='common'){
    const shown=commonFields.map((_,index)=>index).filter(optional),at=(index:number)=>shown.indexOf(index),points=result.points.map((point,index)=>({point,ref:refs[index]})).filter(({point})=>typeof point.common==='number').sort((a,b)=>a.point.phase-b.point.phase);
    const groups=result.common??[],branches=[...new Set(groups.map(group=>group.branch))],values=points.flatMap(({point})=>[point.kr,point.predicted!]),limits=values.length?[Math.min(...values),Math.max(...values)]:[.01,1];
    return {table:make(commonFields,shown,points.map(({point})=>{const curve=all[point.curve],end=curve.end!;return [...about(curve),...[point.phase===1?point.share:1-point.share,point.kr/end,point.common!/end,point.kr,point.predicted!,point.common!].map(cellText)];}),points.map(({ref})=>ref),{7:fraction,8:fraction,9:fraction}),
      lines:[...groups.flatMap((group):PlotLine[]=>group.shape?[{id:['common',group.branch??'',group.phase].join('-'),name:[t('Common curve'),t(phases[group.phase-1]),branchLabel(group.branch,t)].filter(Boolean).join(' · '),color:phaseColor(pair,group.phase),dash:dashes[branches.indexOf(group.branch)%dashes.length],x:at(4),y:at(5),points:group.line.map(([share,kr]):[number,number]=>[share,kr])}]:[]),
        {id:'equal',name:t('Exact match'),color:'#6b7280',dash:[],x:at(7),y:at(8),points:limits.map((value):[number,number]=>[value,value])}]};
  }
  const shownNames=fields.map((field,index)=>index===4?axis:field),units={4:percent,6:fraction,7:fraction};
  // Two branches of a sample differ by dashes, two phases by color.
  const kinds=[...new Set(numbered.map(({curve})=>curve.branch??''))];
  const curves=numbered.filter(({curve})=>curve.shape),lines=curves.map(({curve,number}):PlotLine=>({id:'curve-'+number,name:[phaseOf(curve),curveLabel(curve,all,t)].filter(Boolean).join(' · '),
    ...curves.length<=2&&{series:phaseOf(curve)},color:phaseColor(pair,curve.phase),dash:dashes[kinds.indexOf(curve.branch??'')%dashes.length],x:-1,y:-1,points:curve.line.map(([saturation,kr])=>[saturation*100,kr])}));
  const rivals=part!=='compare'?[]:curves.flatMap(({curve,number}):PlotLine[]=>curve.rival?[{id:'rival-'+number,name:[t('Corey'),phaseOf(curve),curveLabel(curve,all,t)].filter(Boolean).join(' · '),color:rivalColor(pair,curve.phase),dash:dashes[kinds.indexOf(curve.branch??'')%dashes.length],x:-1,y:-1,points:curve.rival.line.map(([saturation,kr])=>[saturation*100,kr])}]:[]);
  const placed=(shown:number[],lines:PlotLine[])=>lines.map(line=>line.x<0?{...line,x:shown.indexOf(4),y:shown.indexOf(6)}:line);
  if(part==='curves'){
    const shown=[0,1,2,3,4,5,6].filter(optional),rows=curves.flatMap(({curve})=>curve.line.map(([saturation,kr])=>{
      const own=curve.phase===1?saturation-curve.s1r!:1-saturation-curve.s2r!;
      return [...about(curve),cellText(saturation*100),cellText(Math.min(1,Math.max(0,own/(1-curve.s1r!-curve.s2r!)))),cellText(kr)];
    }));
    return {table:make(shownNames,shown,rows,madeUp(rows),units),lines:placed(shown,lines)};
  }
  const shown=fields.map((_,index)=>index).filter(optional),points=result.points.map((point,index)=>({point,ref:refs[index]})).filter(({point})=>wanted.has(point.curve)).sort((a,b)=>a.point.phase-b.point.phase);
  const values=points.flatMap(({point})=>[point.kr,point.calculated??0]).filter(value=>value>0),limits=values.length?[Math.min(...values),Math.max(...values)]:[.01,1];
  return {table:make(shownNames,shown,points.map(({point})=>[...about(all[point.curve]),cellText(point.s1*100),cellText(point.share),cellText(point.kr),cellText(point.calculated),t(point.fitted?'Yes':'No')]),points.map(({ref})=>ref),units),
    lines:part==='compare'?placed(shown,[...lines.map(({series:_,...line})=>({...line,name:'LET · '+line.name})),...rivals]):[...placed(shown,lines),{id:'equal',name:t('Exact match'),color:'#6b7280',dash:[],x:shown.indexOf(6),y:shown.indexOf(7),points:limits.map((value):[number,number]=>[value,value])}]};
}

export type RelativeChart={title:string;kind:ChartKind;part:string;x?:number;y?:number;logX?:boolean;logY?:boolean};
/** Buttons of the page. Without measurements the charts are drawn from the calculated curves. */
export const relativeCharts=({input,equation,weights}:Pick<RelativeSettings,'input'|'equation'|'weights'>,sample:string,/** The result has a common curve. */common=false):readonly RelativeChart[]=>{
  const of=(part:RelativePart)=>partOf(part,input==='typed'?'':sample),part=of(input==='typed'?'curves':'points');
  return [{title:'Relative permeability',kind:'crossplot',part,x:4,y:6},{title:'Relative permeability, logarithmic',kind:'crossplot',part,x:4,y:6,logY:true},
    ...input==='typed'||equation==='corey'?[]:[{title:'LET and Corey',kind:'crossplot',part:of('compare'),x:4,y:6,logY:weights==='log'} satisfies RelativeChart],
    ...input==='typed'?[]:[{title:'Calculated and measured kr',kind:'crossplot',part,x:6,y:7,logX:true,logY:true} satisfies RelativeChart],
    ...common&&input==='data'?[{title:'Common curve of the samples',kind:'crossplot',part:'common',x:4,y:5,logY:weights==='log'},{title:'Prediction without the sample',kind:'crossplot',part:'common',x:7,y:8,logX:true,logY:true}] satisfies RelativeChart[]:[],
    {title:'Table of parameters',kind:'table',part:of('parameters')},{title:'Table of curves',kind:'table',part:of('curves')}];
};
/** An ordinary chart that starts with these settings. The user changes them as in any other chart. */
export function relativeChartSettings(model:string,pair:PhasePair,{part,x,y,logX=false,logY=false}:RelativeChart):KeptSettings{
  const kept:KeptSettings=new Map();
  if(x===undefined||y===undefined)return kept;
  const source=localSourceRef(modelSourceId(model,part)),field=(index:number)=>({field:fieldRef(source,index),name:part==='common'?commonFields[index]:index===4?phasePairs[pair].axis:fields[index]});
  kept.set('axes',{x:field(x).field,y:field(y).field,logX,logY});
  kept.set('axisNames',[field(x),field(y)]);
  kept.set('histX',false);kept.set('histY',false);kept.set('scaleChosen',true);
  kept.set('table:group',field(3));
  // Colors stay when the language is switched. The phase stands after up to three columns that the data may not have.
  kept.set('seriesStyles',phasePairs[pair].phases.flatMap((phase,index)=>[phase,russian[phase]].flatMap(name=>[0,1,2,3].map(place=>[JSON.stringify([place,name]),{color:phaseColor(pair,index+1 as RelativePhase),label:name}]))));
  return kept;
}
