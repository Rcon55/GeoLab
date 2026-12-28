import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sourceIdentity} from '../src/explorerData.ts';
import {subsetMembers,subsetScope,sourceGroups,groupField,sampleField,restrictTable,toSubsetFilters,toColumnFilters} from '../src/subsets.ts';
import {axisOptions,compareSeries,matchAxis} from '../src/comparison.ts';
import {sampleIdentity} from '../src/scientificIdentity.ts';

const filter=(field,operator,patch={})=>({id:field+operator,field,operator,value:'',upper:'',categories:[],lowerClosed:true,upperClosed:false,...patch});
function local(id,headers,rows,units={},decimal='.'){
  const table={headers,rows};
  return {id,name:id+'.csv',kind:'local',local:{id,name:id+'.csv',decimal,units,table,identity:sourceIdentity(id,table)}};
}
/** a: complete; b: no porosity; c: two porosity values; d: complete. */
function release(dataset='set'){
  const base={dataset_id:dataset,version:'1'};
  const samples=['a','b','c','d'].map((sample_id,index)=>({...base,sample_id,well_id:index<2?'W1':'W2',depth_m:100+index}));
  const experiments=samples.map(sample=>({...base,sample_id:sample.sample_id,experiment_id:'e-'+sample.sample_id,analysis_type:'RCA'}));
  const measure=(sample_id,property_code,value,replicate_index=0)=>({...base,sample_id,experiment_id:'e-'+sample_id,series_id:property_code,step_id:'0',replicate_index,
    property_code,unit_code:property_code==='porosity'?'1':'m2',method_code:'m',quality_flag:'accepted',origin:'measured',value});
  const results=[measure('a','porosity',.1),measure('c','porosity',.2),measure('c','porosity',.3,1),measure('d','porosity',.25),
    ...['a','b','c','d'].map((sample,index)=>measure(sample,'absolute_permeability',(index+1)*1e-15))];
  return {id:'public:'+dataset,name:dataset,kind:'public',scientific:{samples,experiments,results,conditions:[],fluids:[]}};
}
const groupOf=(source,property)=>sourceGroups(source.scientific).find(group=>group.property===property);

test('adjacent intervals put a boundary record into exactly one subset',()=>{
  const source=local('t',['depth','well'],[['2400','A'],['2500','A'],['2500','B'],['','A']]),scope=subsetScope(source);
  const [depth,well]=scope.schema.fields.map(field=>field.ref),rows=source.local.identity.rows;
  const lower=subsetMembers(scope,[filter(depth,'range',{value:'2400',upper:'2500'}),filter(well,'category',{categories:['A']})]);
  const upper=subsetMembers(scope,[filter(depth,'range',{value:'2500',upper:'2600'}),filter(well,'category',{categories:['A','C']})]);
  assert.deepEqual([...lower.ids],[rows[0]]);
  assert.deepEqual([...upper.ids],[rows[1]]);
  assert.deepEqual([...subsetMembers(scope,[filter(depth,'empty')]).ids],[rows[3]]);
  assert.equal(subsetMembers(scope,[]).matched,4);
  assert.throws(()=>subsetMembers(scope,[filter(depth,'range',{value:'3',upper:'2'})]),/ascending order/);
  assert.throws(()=>subsetMembers(scope,[filter(well,'category')]),/at least one category/);
});

test('a subset of published samples keeps missing and repeated values out and counts them',()=>{
  const source=release(),scope=subsetScope(source),porosity=groupField(groupOf(source,'porosity').key);
  const names=members=>source.scientific.samples.filter(sample=>members.ids.has(sampleIdentity(sample))).map(sample=>sample.sample_id);
  const above=subsetMembers(scope,[filter(porosity,'gte',{value:'0'})]);
  assert.deepEqual(names(above),['a','d']);
  assert.deepEqual([above.total,above.missing,above.repeated],[4,1,1]);
  assert.deepEqual(names(subsetMembers(scope,[filter(porosity,'empty')])),['b']);
  assert.deepEqual(names(subsetMembers(scope,[filter(porosity,'filled')])),['a','d']);
  const well=subsetMembers(scope,[filter(sampleField('well_id'),'exact',{value:'W2'})]);
  assert.deepEqual(names(well),['c','d']);
  assert.equal(well.repeated,0);
});

test('conditions follow a corrected revision and keep row identities',()=>{
  const source=local('t',['phi'],[['1'],['2'],['3']]),[phi]=source.local.identity.fields,rows=source.local.identity.rows;
  const conditions=[filter(phi,'gte',{value:'2'})];
  const corrected={...source.local,table:{headers:['phi'],rows:[['5'],['2'],['1']]}};
  assert.deepEqual([...subsetMembers(subsetScope(source),conditions).ids],[rows[1],rows[2]]);
  const members=subsetMembers(subsetScope({local:corrected}),conditions);
  assert.deepEqual([...members.ids],[rows[0],rows[1]]);
  const view=restrictTable(corrected,members.ids);
  assert.deepEqual([view.table.rows,view.identity.rows,view.identity.ordinals],[[['5'],['2']],[rows[0],rows[1]],['1','2']]);
  const scope=subsetScope(source);
  assert.deepEqual(toSubsetFilters(scope,toColumnFilters(scope,conditions)),conditions);
});

test('an axis takes the only field of its quantity and leaves several to the user',()=>{
  const units={0:{quantity:'porosity_fraction',unit:'%'},1:{quantity:'depth_m',unit:'m'},2:{quantity:'porosity_fraction',unit:'fraction'}};
  const [phi,depth,,other]=axisOptions(local('t',['phi','depth','phi2','other'],[],units));
  const one=axisOptions(local('u',['p'],[],{0:{quantity:'porosity_fraction',unit:'fraction'}}));
  assert.equal(matchAxis(phi,one).option.key,one[0].key);
  assert.equal(matchAxis(depth,one).problem,'none');
  assert.equal(matchAxis(other,one).problem,'undeclared');
  const several=axisOptions(local('v',['p','q'],[],{0:units[0],1:units[2]}));
  assert.equal(matchAxis(phi,several).problem,'choose');
  assert.equal(matchAxis(phi,several,several[1].key).option.name,'q');
  assert.equal(matchAxis(phi,axisOptions(release())).option.method,'m');
});

test('series share the units of the axes and keep source, order and exclusions',()=>{
  const percent=local('percent',['phi','p'],[['25','1'],['30','2'],['','3'],['n/a','4']],{0:{quantity:'porosity_fraction',unit:'%'},1:{quantity:'pressure_pa',unit:'bar'}});
  const comma=local('comma',['p','phi'],[['14,5037738','0,25'],['1.5','0,3']],{0:{quantity:'pressure_pa',unit:'psi'},1:{quantity:'porosity_fraction',unit:'fraction'}},',');
  const [x,y]=axisOptions(percent),[p,phi]=axisOptions(comma);
  const result=compareSeries([{id:'1',name:'A',source:percent,x,y},{id:'2',name:'B',source:comma,x:phi,y:p}],{x,y});
  assert.deepEqual(result.table.headers.slice(0,2),['phi [%]','p [bar]']);
  assert.deepEqual(result.table.rows.map(row=>row[2]),['1','2','1','2','1','1']);
  assert.equal(result.table.rows[1][0],'25');
  assert.ok(Math.abs(Number(result.table.rows[1][1])-1)<1e-6);
  // A dot is not a decimal separator in the second file.
  assert.equal(result.table.rows[3][1],'#1.5');
  assert.deepEqual([...result.points],[['1',2],['2',1]]);
  assert.equal(result.rowIds[1],comma.local.identity.rows[0]);
  assert.equal(result.table.rows[1][4],'comma.csv');
});

test('published series use unambiguous pairs of one release and the members of a subset',()=>{
  const source=release(),options=axisOptions(source);
  const x=options.find(option=>option.name==='porosity'),y=options.find(option=>option.name==='absolute_permeability');
  const all=compareSeries([{id:'1',name:'All',source,x,y}],{x,y});
  assert.deepEqual(all.table.rows.map(row=>row[5]),['a','d']);
  assert.deepEqual(all.excluded.map(item=>item.status),['missing','ambiguous']);
  const members=subsetMembers(subsetScope(source),[filter(sampleField('well_id'),'exact',{value:'W1'})]).ids;
  const part=compareSeries([{id:'1',name:'W1',source,members,x,y},{id:'2',name:'other',source:release('second'),x:axisOptions(release('second'))[1],y:axisOptions(release('second'))[0]}],{x,y});
  assert.equal(part.points.get('1'),1);
  assert.equal(new Set(part.rowIds).size,part.rowIds.length);
});
