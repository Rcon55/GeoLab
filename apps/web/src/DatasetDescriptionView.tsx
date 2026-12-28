import {fillMessage,useLanguage} from './i18n';
import {cardText,conditionLabels,formatNumber,methodLabels,pressureReferenceLabels,profileUnit,propertyLabels,qualifierLabels,spreadLine,typeLabels} from './datasetProfile';
import type {DatasetDescription,DatasetProfile,ProfileGroup} from './datasetProfile';
import type {UnitSystem} from './explorerData';

type Context={system:UnitSystem};

function Group({group,system}:{group:ProfileGroup}&Context) {
  const {t,language}=useLanguage();
  const number=(value:number)=>formatNumber(value,language);
  const integer=(value:number)=>new Intl.NumberFormat(language).format(value);
  const label=(labels:Record<string,string>,value:string)=>Object.hasOwn(labels,value)?t(labels[value]):value;
  const missing=(value:string|null)=>value===null||value==='unknown';
  const qualifiers=[group.constituent,...[group.phase,group.basis,group.direction].filter(value=>!missing(value)).map(value=>label(qualifierLabels,value!))].filter(Boolean);
  if(group.property==='saturation'&&missing(group.phase))qualifiers.push(t('phase not specified'));
  if((group.property==='saturation'||group.property==='porosity')&&missing(group.basis))qualifiers.push(t('basis not specified'));
  if(!group.conditions.length)qualifiers.push(t('conditions not specified'));
  if(group.origin!==null&&group.origin!=='measured')qualifiers.push(label(qualifierLabels,group.origin));
  const phases=[group.pressurePhaseA,group.pressurePhaseB];
  if(phases.every(value=>!missing(value)))qualifiers.push(phases.map(value=>label(qualifierLabels,value!)).join(' − '));
  const unit=profileUnit(group.property,group.unit,system),spread=group.spread;
  const show=(value:number)=>number(unit.convert(value));
  const span=(low:number,high:number)=>show(low)+'–'+show(high)+(unit.label?' '+unit.label:'');
  const line=spreadLine(group);
  const facts:[string,number][]=[[t('Samples'),group.counts.samples],...(group.counts.curves===undefined?[]:[[t('Curves'),group.counts.curves] as [string,number]]),
    [t('Measurements'),group.counts.values]];
  return <li className="profile-group">
    <div className="profile-group-title"><strong>{label(propertyLabels,group.property)}</strong>
      <span>{[label(methodLabels,group.method??'unknown'),...qualifiers].join(', ')}</span></div>
    <span className="profile-counts">{facts.map(([name,value])=>name+': '+integer(value)).join(' · ')}</span>
    {spread?<>
      {line&&<span className="profile-line" aria-hidden="true"><i style={{left:line.start+'%',width:line.end-line.start+'%'}}/><b style={{left:line.middle+'%'}}/></span>}
      <span>{t('Range')}: {span(spread.min,spread.max)}
        {spread.p50!==undefined&&<> · {t('Median')}: {show(spread.p50)}{unit.label&&' '+unit.label}</>}
        {spread.p10!==undefined&&spread.p90!==undefined&&<> · P10–P90: {span(spread.p10,spread.p90)}</>}
        {spread.pointsPerCurve!==undefined&&<> · {t('Median points per curve')}: {number(spread.pointsPerCurve)}</>}
        {line?.log&&<> · {t('logarithmic line')}</>}</span>
    </>:<span>{t('No usable measurements')}</span>}
    {(group.counts.excluded>0||!!spread?.nonPositive||group.conditions.length>0)&&<span className="note">{[
      ...(group.counts.excluded?[t('Excluded by quality')+': '+integer(group.counts.excluded)]:[]),
      ...(spread?.nonPositive?[t('Zero or negative values')+': '+integer(spread.nonPositive)]:[]),
      ...group.conditions.map(item=>{
        const conditionUnit=profileUnit('',item.unit,system),low=number(conditionUnit.convert(item.min)),high=number(conditionUnit.convert(item.max));
        return label(conditionLabels,item.kind)+(item.pressureReference&&item.pressureReference!=='unknown'?' ('+label(pressureReferenceLabels,item.pressureReference)+')':'')+': '+
          (low===high?low:low+'–'+high)+(conditionUnit.label?' '+conditionUnit.label:'')+
          (item.missing?' ('+fillMessage(t('not specified for {count}'),{count:integer(item.missing)})+')':'');
      }),
    ].join(' · ')}</span>}
  </li>;
}

function Contents({profile,system}:{profile:DatasetProfile}&Context) {
  const {t,language}=useLanguage();
  const integer=(value:number)=>new Intl.NumberFormat(language).format(value);
  const types=[...new Set(profile.groups.map(group=>group.type))];
  const {counts,context}=profile;
  const totals:[string,number][]=[[t('Samples'),counts.samples],[t('Wells'),counts.wells],[t('Curves'),counts.curves],[t('Measurements'),counts.values]];
  const both=profile.coverage.find(({properties})=>properties[0]==='absolute_permeability'&&properties[1]==='porosity');
  const missing:[string,number][]=[[t('well'),context.missing.well],[t('depth'),context.missing.depth],[t('lithology'),context.missing.lithology]];
  const gaps=missing.filter(([,value])=>value>0);
  const depthUnit=profileUnit('','m',system);
  const depths=context.depth.map(item=>formatNumber(depthUnit.convert(item.min),language)+'–'+formatNumber(depthUnit.convert(item.max),language)+' '+depthUnit.label+
    ' ('+(item.reference??t('reference not specified'))+')');
  return <>
    <dl className="profile-totals">{totals.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{integer(value)}</dd></div>)}</dl>
    {both&&<p className="note">{t('Samples with both porosity and absolute permeability')}: {integer(both.samples)}</p>}
    {types.map((type,index)=>{
      const groups=profile.groups.filter(group=>group.type===type);
      return <details key={type} className="profile-type" open={index===0||undefined}>
        <summary>{t(typeLabels[type])} <span>{t('Measurement groups')}: {groups.length}</span></summary>
        <ul>{groups.map(group=><Group key={JSON.stringify([group.property,group.unit,group.method,group.phase,group.basis,group.direction,group.constituent,group.origin,group.shape,group.pressureConvention,group.pressurePhaseA,group.pressurePhaseB])} group={group} system={system}/>)}</ul>
      </details>;
    })}
    {!!(context.lithology.length||depths.length||gaps.length)&&<details className="profile-type"><summary>{t('Samples and missing information')}</summary>
      {!!context.lithology.length&&<p>{t('Lithology as reported')}: {context.lithology.map(item=>item.value+' ('+integer(item.samples)+')').join(', ')}</p>}
      {!!depths.length&&<p>{t('Depth')}: {depths.join('; ')}</p>}
      {!!gaps.length&&<p>{t('Samples without')}: {gaps.map(([name,value])=>name+' ('+integer(value)+')').join(', ')}</p>}
    </details>}
  </>;
}

export default function DatasetDescriptionView({description,system}:{description:DatasetDescription|undefined}&Context) {
  const {t,language}=useLanguage();
  const card=description?.card,profile=description?.profile;
  return <div className="dataset-profile">
    {card&&<><p>{cardText(card.summary,language)}</p>
      {card.region&&<p><strong>{t('Region')}:</strong> {cardText(card.region,language)}</p>}
      {card.limitations&&<p><strong>{t('Limitations')}:</strong> {cardText(card.limitations,language)}</p>}
      {card.report&&<p><a href={card.report} target="_blank" rel="noreferrer">{t('Source report')}</a></p>}</>}
    {profile?<Contents profile={profile} system={system}/>:<p className="note">{t('The contents of this dataset are not described yet. You can still load it.')}</p>}
  </div>;
}
