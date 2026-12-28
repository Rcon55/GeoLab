import vocabulary from '../../../src/geolab/dataset-types-v1.json' with {type:'json'};
import {displayUnit,unitFactor} from './explorerData.ts';
import type {UnitSystem} from './explorerData.ts';

export const profileSections=['samples','experiments','results','conditions','fluids'] as const;
type Localized={en:string;ru?:string};
export type DatasetCard={summary:Localized;region?:Localized;limitations?:Localized;report?:string};
type Spread={min:number;max:number;p10?:number;p25?:number;p50?:number;p75?:number;p90?:number;nonPositive?:number;pointsPerCurve?:number};
type Condition={kind:string;unit:string;pressureReference:string|null;min:number;max:number;missing:number};
export type ProfileGroup={
  type:string;property:string;unit:string|null;method:string|null;phase:string|null;basis:string|null;direction:string|null;
  constituent:string|null;origin:string|null;shape:'scalar'|'curve';pressureConvention:string|null;
  pressurePhaseA:string|null;pressurePhaseB:string|null;
  counts:{samples:number;wells:number;experiments:number;values:number;excluded:number;curves?:number};
  spread:Spread|null;conditions:Condition[];
};
export type DatasetProfile={
  sections:Record<typeof profileSections[number],number>;
  counts:{samples:number;wells:number;experiments:number;values:number;curves:number;excluded:number};
  context:{lithology:{value:string;samples:number}[];depth:{reference:string|null;min:number;max:number;samples:number}[];
    missing:{well:number;depth:number;lithology:number}};
  groups:ProfileGroup[];coverage:{properties:[string,string];samples:number}[];
};
export type DatasetDescription={profile:DatasetProfile|null;card:DatasetCard|null};

export const typeLabels:Record<string,string>={
  core_properties:'Core properties',capillary_pressure:'Capillary curves',relative_permeability:'Phase permeabilities',
  electrical:'Electrical properties',nmr:'NMR',mineralogy:'Mineral composition',saturation:'Fluid saturation',
};
export const propertyLabels:Record<string,string>={
  porosity:'Porosity',absolute_permeability:'Absolute permeability',apparent_permeability:'Apparent permeability',
  klinkenberg_b:'Klinkenberg slip factor b',effective_permeability:'Effective phase permeability',relative_permeability:'Relative permeability',saturation:'Saturation',
  capillary_pressure:'Capillary pressure',electrical_resistivity:'Electrical resistivity',resistivity_index:'Resistivity index',
  formation_factor:'Formation factor',grain_density:'Grain density',bulk_density:'Bulk density',pore_volume:'Pore volume',
  bulk_volume:'Bulk volume',mineral_mass_fraction:'Mineral mass fraction',nmr_t2:'NMR T2',nmr_amplitude:'NMR amplitude',
};
export const methodLabels:Record<string,string>={
  unknown:'method not specified',helium_expansion:'helium expansion',liquid_saturation:'liquid saturation',
  gas_steady_state:'steady-state gas flow',gas_pulse_decay:'gas pulse decay',liquid_steady_state:'steady-state liquid flow',
  klinkenberg_extrapolation:'Klinkenberg extrapolation',micp:'mercury injection',porous_plate:'porous plate',centrifuge:'centrifuge',
  dean_stark:'Dean-Stark extraction',electrical_measurement:'electrical measurement',nmr:'nuclear magnetic resonance',
  xrd:'X-ray diffraction',calculation:'calculated by a model',
};
export const qualifierLabels:Record<string,string>={
  water:'water',oil:'oil',gas:'gas',mercury:'mercury',supercritical:'supercritical fluid',other:'other',
  total:'total',effective:'effective',connected:'connected',axial:'axial',radial:'radial',horizontal:'horizontal',vertical:'vertical',
  measured:'measured',calculated:'calculated',synthetic:'synthetic',
};
export const conditionLabels:Record<string,string>={
  temperature:'Temperature',confining_pressure:'Confining pressure',pore_pressure:'Pore pressure',inlet_pressure:'Inlet pressure',
  outlet_pressure:'Outlet pressure',differential_pressure:'Differential pressure',effective_stress:'Effective stress',
  interfacial_tension:'Interfacial tension',contact_angle:'Contact angle',fluid_salinity_mass_fraction:'Fluid salinity',
  fluid_viscosity:'Fluid viscosity',fluid_density:'Fluid density',flow_rate:'Flow rate',electrical_frequency:'Electrical frequency',
};
export const pressureReferenceLabels:Record<string,string>={absolute:'absolute',gauge:'gauge',differential:'differential'};

const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const count=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const finite=(value:unknown)=>typeof value==='number'&&Number.isFinite(value);
const optionalText=(value:unknown)=>value===null||typeof value==='string';
const counts=(value:unknown,keys:readonly string[])=>record(value)&&keys.every(key=>count(value[key]));
const range=(value:unknown)=>record(value)&&finite(value.min)&&finite(value.max)&&Number(value.min)<=Number(value.max);

function validSpread(value:unknown){
  if(value===null)return true;
  if(!range(value)||!record(value))return false;
  const percentiles=['p10','p25','p50','p75','p90'].filter(key=>value[key]!==undefined);
  if(percentiles.length!==0&&percentiles.length!==5)return false;
  const ordered=[value.min,...percentiles.map(key=>value[key]),value.max];
  return ordered.every(finite)&&ordered.every((item,index)=>!index||Number(ordered[index-1])<=Number(item))&&
    (value.nonPositive===undefined||count(value.nonPositive))&&(value.pointsPerCurve===undefined||finite(value.pointsPerCurve));
}

function validGroup(value:unknown){
  return record(value)&&typeof value.type==='string'&&Object.hasOwn(vocabulary.types,value.type)&&typeof value.property==='string'&&
    ['unit','method','phase','basis','direction','constituent','origin','pressureConvention','pressurePhaseA','pressurePhaseB'].every(key=>optionalText(value[key]))&&
    (value.shape==='scalar'||value.shape==='curve')&&counts(value.counts,['samples','wells','experiments','values','excluded'])&&
    (value.shape==='scalar'||counts(value.counts,['curves']))&&validSpread(value.spread)&&
    Array.isArray(value.conditions)&&value.conditions.every(item=>record(item)&&range(item)&&typeof item.kind==='string'&&
      typeof item.unit==='string'&&optionalText(item.pressureReference)&&count(item.missing));
}

const matches=(value:Record<string,unknown>,dataset:string,version:string)=>
  record(value.release)&&value.release.datasetId===dataset&&value.release.version===version;

/** Returns null for a description this Studio cannot show in full. */
export function readProfile(value:unknown,dataset:string,version:string):DatasetProfile|null {
  if(!record(value)||value.format!=='geolab-dataset-profile'||value.version!==1||!matches(value,dataset,version)||
    !counts(value.sections,profileSections)||!counts(value.counts,['samples','wells','experiments','values','curves','excluded'])||
    !Array.isArray(value.groups)||!value.groups.every(validGroup)||!record(value.context)||
    !counts(value.context.missing,['well','depth','lithology'])||
    !Array.isArray(value.context.lithology)||!value.context.lithology.every(item=>record(item)&&typeof item.value==='string'&&count(item.samples))||
    !Array.isArray(value.context.depth)||!value.context.depth.every(item=>record(item)&&range(item)&&optionalText(item.reference)&&count(item.samples))||
    !Array.isArray(value.coverage)||!value.coverage.every(item=>record(item)&&count(item.samples)&&
      Array.isArray(item.properties)&&item.properties.length===2&&item.properties.every(name=>typeof name==='string')))return null;
  return value as DatasetProfile;
}

const localized=(value:unknown)=>record(value)&&typeof value.en==='string'&&!!value.en.trim()&&(value.ru===undefined||typeof value.ru==='string');
export function readCard(value:unknown,dataset:string,version:string):DatasetCard|null {
  if(!record(value)||value.format!=='geolab-dataset-card'||value.version!==1||!matches(value,dataset,version)||!localized(value.summary)||
    [value.region,value.limitations].some(item=>item!==undefined&&!localized(item))||
    (value.report!==undefined&&(typeof value.report!=='string'||!value.report.startsWith('https://'))))return null;
  return value as DatasetCard;
}

export const cardText=(text:Localized,language:'en'|'ru')=>text[language]?.trim()?text[language]:text.en;

export function readDescriptions(value:unknown):Map<string,DatasetDescription> {
  if(!Array.isArray(value))throw new Error('Unexpected description response.');
  return new Map(value.filter(record).flatMap(row=>typeof row.dataset_id!=='string'||typeof row.version!=='string'?[]:
    [[descriptionKey(row.dataset_id,row.version),{profile:readProfile(row.profile,row.dataset_id,row.version),
      card:readCard(row.card,row.dataset_id,row.version)}]]));
}
export const descriptionKey=(dataset:string,version:string)=>JSON.stringify([dataset,version]);

export const profileIsStale=(profile:DatasetProfile,data:Record<typeof profileSections[number],readonly unknown[]>)=>
  profileSections.some(section=>profile.sections[section]!==data[section].length);

const quantity=(property:string,unit:string)=>property==='porosity'||property==='saturation'?'porosity_fraction':
  property.endsWith('permeability')&&unit==='m2'?'absolute_permeability_m2':unit==='Pa'?'pressure_pa':unit==='m'?'depth_m':'';

/** Converts for display only. The description itself stays in canonical units. */
export function profileUnit(property:string,unit:string|null,system:UnitSystem) {
  const target=unit===null?'':displayUnit(quantity(property,unit),system);
  const factor=unitFactor(quantity(property,unit??''),target);
  if(factor===undefined)return {label:unit===null||unit==='1'?'':unit,convert:(value:number)=>value};
  return {label:target==='fraction'?'':target,convert:(value:number)=>value/factor};
}

export function formatNumber(value:number,language:'en'|'ru') {
  const scientific=value!==0&&(Math.abs(value)<1e-7||Math.abs(value)>=1e7);
  return new Intl.NumberFormat(language,{maximumSignificantDigits:3,...(scientific?{notation:'scientific' as const}:{})}).format(value);
}

/** Positions on the group's own min–max line. Null when a log line cannot show every value. */
export function spreadLine(group:ProfileGroup):{start:number;middle:number;end:number;log:boolean}|null {
  const spread=group.spread;
  if(!spread||spread.p10===undefined||spread.p50===undefined||spread.p90===undefined||spread.min===spread.max)return null;
  const log=group.property.endsWith('permeability')||group.property==='klinkenberg_b';
  if(log&&spread.min<=0)return null;
  const scale=log?Math.log10:(value:number)=>value;
  const position=(value:number)=>100*(scale(value)-scale(spread.min))/(scale(spread.max)-scale(spread.min));
  return {start:position(spread.p10),middle:position(spread.p50),end:position(spread.p90),log};
}
