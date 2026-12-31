import {test} from 'node:test';
import assert from 'node:assert/strict';
import {KeepsPreviousWindow,convertLocal,convertRelease} from '../src/project/convert.ts';
import {ScalarPairs} from '../src/project/scalarPairs.ts';
import {readSession,writeSession} from '../src/project/snapshot.ts';
import {tabsOf} from '../src/workspace/layout.ts';
import {rowRef,fieldRef,localSourceRef} from '../../../src/geolab/identity.ts';

const mapping=(quantity,inputUnit,analysisUnit)=>({quantity,inputUnit,analysisUnit});
const source={kind:'local',id:'core',name:'core.csv',decimal:',',observations:false,columns:[
  {name:'phi',reportedUnit:'%',mapping:mapping('porosity_fraction','%','fraction')},{name:'k',reportedUnit:null,mapping:mapping('absolute_permeability_m2','mD','m²')},{name:'note',reportedUnit:null,mapping:null}]};
const settings={x:0,y:1,field:0,min:'',max:'',bins:20,experiment:'',xSeries:'',ySeries:'',xMethod:'',yMethod:'',replicates:'unique',page:3};
const panel=(id,kind,change)=>({id:'project-'+id,kind,settings:{...settings,...change}});
const rows={ordinals:['2','7'],rows:[['12,5','3','a'],['x','','b']]};
const origin=localSourceRef('core');

test('panels of a local project become charts on one screen',()=>{
  const workspace={panels:[panel('t','table',{min:'0.1',max:'.3'}),panel('c','crossplot'),panel('h','histogram',{field:1,bins:7})],active:'project-c',height:700};
  const session=convertLocal(source,workspace,rows),[screen]=session.screens.items,[table,chart,histogram]=session.charts.items;
  assert.deepEqual(tabsOf(screen.layout),[table.id,chart.id,histogram.id]);
  assert.equal(screen.layout.active,chart.id);
  assert.equal(session.memory.get(screen.id).height,700);
  assert.deepEqual(session.datasets[0].identity.rows,[rowRef(origin,'2'),rowRef(origin,'7')]);
  assert.deepEqual(session.datasets[0].units,{0:{quantity:'porosity_fraction',unit:'%'},1:{quantity:'absolute_permeability_m2',unit:'mD'}});
  assert.deepEqual(table.settings.get('filters').map(({field,operator,value,domain})=>[field,operator,value,domain]),
    [[fieldRef(origin,0),'gte','0.1','normalized'],[fieldRef(origin,0),'lte','0.3','normalized']]);
  assert.deepEqual(chart.settings.get('axes'),{x:fieldRef(origin,0),y:fieldRef(origin,1),logX:false,logY:true});
  assert.equal(chart.settings.get('yUnit'),'m²');
  assert.equal(histogram.settings.get('bins'),7);
  // The result is a session that a file can hold.
  assert.deepEqual(readSession(writeSession(session),new Map()).charts.items.map(item=>item.kind),['table','crossplot','histogram']);
});

test('a setting without a counterpart keeps the previous window and names the reason',()=>{
  const only=item=>({panels:[item],active:item.id,height:null}),refused=(from,workspace,data=rows)=>assert.throws(()=>convertLocal(from,workspace,data),KeepsPreviousWindow);
  const plain=only(panel('c','crossplot'));
  refused(source,only(panel('h','histogram',{min:'1'})));
  refused(source,only(panel('t','table',{field:2,min:'1'})));
  refused(source,only(panel('t','table',{min:'3',max:'1'})));
  refused({...source,observations:true},plain);
  refused({...source,columns:[...source.columns.slice(0,2),{name:'x',reportedUnit:'ft',mapping:null}]},plain);
  refused(source,plain,{ordinals:Array(50001).fill('1'),rows:Array(50001).fill(['1','2','3'])});
});

test('a crossplot of a release keeps its pair of measurement groups',async()=>{
  const row=(sample_id,property_code,method_code,value)=>({dataset_id:'d',version:'1',sample_id,property_code,method_code,unit_code:property_code==='porosity'?'1':'m2',value,step_index:0,step_id:'0',replicate_index:0,quality_flag:'unreviewed',
    experiment_id:sample_id+property_code+method_code,series_id:'s'});
  const results=['a','b'].flatMap(sample=>[row(sample,'porosity','helium',.1),row(sample,'absolute_permeability','gas',1e-15)]).concat(row('a','absolute_permeability','klinkenberg',1e-16));
  const data={samples:['a','b'].map(sample_id=>({dataset_id:'d',version:'1',sample_id})),experiments:results.map(({dataset_id,version,sample_id,experiment_id})=>({dataset_id,version,sample_id,experiment_id})),results,conditions:[],fluids:[]};
  const columns=[{name:'phi',reportedUnit:'1',mapping:mapping('porosity_fraction','fraction','fraction')},{name:'k',reportedUnit:'m2',mapping:mapping('absolute_permeability_m2','m²','m²')},{name:'v',reportedUnit:null,mapping:null}];
  const pairs=await ScalarPairs.create(data,results.map(item=>item.property_code==='porosity'?0:1),columns);
  const release={id:'public:d:1',name:'D',data,release:{dataset_id:'d',version:'1'}},workspace=item=>({panels:[item],active:item.id,height:null});
  // Settings that name nothing choose the pair with the most samples.
  const [chart]=convertRelease(release,workspace(panel('c','crossplot',{x:2,y:2})),pairs,columns).charts.items;
  assert.equal(chart.settings.get('pair').y,pairs.groups.find(group=>group.samples===2&&group.field===1).key);
  const rare=pairs.groups.find(group=>group.samples===1),phi=pairs.groups.find(group=>group.field===0);
  const [named]=convertRelease(release,workspace(panel('c','crossplot',{xSeries:phi.id,ySeries:rare.id})),pairs,columns).charts.items;
  assert.deepEqual(named.settings.get('pair'),{x:phi.key,y:rare.key});
  for(const item of [panel('t','table'),panel('c','crossplot',{experiment:'e',xSeries:'s',ySeries:'s',xMethod:'helium',yMethod:'gas'}),panel('c','crossplot',{xSeries:phi.id,ySeries:'group:gone'})])
    assert.throws(()=>convertRelease(release,workspace(item),pairs,columns),KeepsPreviousWindow);
});
