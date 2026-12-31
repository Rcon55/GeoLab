import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewRelation} from '../src/workspace/relations.ts';
import {sourceIdentity} from '../src/explorerData.ts';
import {curveAxes} from '../src/curveModel.ts';
import {sourceGroups} from '../src/subsets.ts';
import {defaultSettings,keepResult,prepareModel,risesWithPressure,roleOptions,suggestRoles,worstSamples} from '../src/models/leverettModel.ts';
import {chartSettings,leverettCharts,modelTable} from '../src/models/modelTables.ts';
import {readModel,readResult} from '../src/models/modelFile.ts';
import {baseSource,chartsOf,createChart,dropCharts,isModel,modelSourceId,noCharts,readModelSource,setOwner} from '../src/workspace/screens.ts';
import {emptySession,readSession,writeSession,describeChanges} from '../src/project/snapshot.ts';
import {objectTree} from '../src/objects/nodes.ts';

const fixture=JSON.parse(readFileSync(new URL('../../../tests/fixtures/leverett_cases.json',import.meta.url),'utf8'));
const {steps}=fixture.data,MD=9.869233e-16,t=text=>text;
const quantities={sample:null,phi:['porosity_fraction','%'],k:['absolute_permeability_m2','mD'],pc:['capillary_pressure_pa','kPa'],sw:['water_saturation_fraction','%'],branch:null};
function table(id,headers,rows){
  const data={headers,rows:rows.map(row=>row.map(String))};
  return {id,name:id+'.csv',decimal:'.',table:data,identity:sourceIdentity(id,data),units:Object.fromEntries(headers.flatMap((name,index)=>quantities[name]?[[index,{quantity:quantities[name][0],unit:quantities[name][1]}]]:[]))};
}
const property=index=>[steps.porosity[index]*100,steps.permeability[index]/MD];
const curve=index=>[steps.pressure[index]/1000,steps.saturation[index]*100];
const whole=()=>table('core',['sample','phi','k','pc','sw'],steps.sample.map((sample,index)=>[sample,...property(index),...curve(index)]));
const source=local=>({id:local.id,name:local.name,local});
const ready={...defaultSettings,tension:'72',angle:'0',confirmed:true,fitLower:true,forms:['power','threshold','smooth','piecewise']};
const near=(actual,expected)=>expected.forEach((value,index)=>assert.ok(Math.abs(actual[index]-value)<=1e-9*Math.abs(value),index+': '+actual[index]+' '+value));

function prepared(settings={},data={source:source(whole())},members){
  return prepareModel(data,{...ready,roles:suggestRoles(data),...settings},members);
}

test('a table in laboratory units becomes the input of Core',()=>{
  const {input,rows,problem}=prepared();
  assert.equal(problem,undefined);
  for(const name of ['pressure','saturation','porosity','permeability'])near(input.steps[name],steps[name]);
  assert.deepEqual(input.steps.sample,steps.sample);
  assert.deepEqual({...input,steps:0},{...fixture.data,steps:0});
  assert.equal(rows.refs.length,steps.sample.length);
});

test('the page names what is missing before the calculation',()=>{
  const data={source:source(whole())},roles=suggestRoles(data);
  for(const [change,message] of [[{confirmed:false},/^Confirm/],[{tension:''},/tension/],[{angle:'90'},/angle/],[{angle:'40',angleThrough:'nonwetting'},/angle/],
    [{fitLower:false,lower:'100'},/lower/],[{forms:[]},/form/],[{roles:{...roles,sample:''}},/columns/]]){
    const {input,problem}=prepared(change);
    assert.equal(input,undefined);
    assert.match(problem,message);
  }
  assert.equal(prepareModel(undefined,ready).problem,'The data of the model are not loaded.');
  assert.equal(prepared({angle:'140',angleThrough:'nonwetting',tension:'480,5'}).input.conditions.tension,.4805);
});

test('a column without a declared quantity is not offered',()=>{
  const data={source:source({...whole(),units:{}})};
  assert.deepEqual(['porosity','pressure','saturation'].map(role=>roleOptions(data,role).length),[0,0,0]);
  assert.equal(roleOptions(data,'sample').length,5);
});

test('drainage and imbibition are never put together',()=>{
  const local=table('core',['sample','phi','k','pc','sw','branch'],steps.sample.map((sample,index)=>[sample,...property(index),...curve(index),index%2?'drainage':'imbibition']));
  const data={source:source(local)},roles={...suggestRoles(data),branch:local.identity.fields[5]};
  assert.match(prepared({roles},data).problem,/^Choose one branch/);
  assert.equal(prepared({roles,branch:'drainage'},data).input.branch,'drainage');
});

test('porosity and permeability come through a relation, and disagreeing ones are refused by Core',()=>{
  const names=[...new Set(steps.sample)],own=names.map(name=>[name,...property(steps.sample.indexOf(name))]);
  const curves=table('curves',['sample','pc','sw'],steps.sample.map((sample,index)=>[sample,...curve(index)]));
  const link=samples=>({source:source(curves),related:{table:samples,relation:previewRelation(samples,curves,[0],[0],'1:N')}});
  const data=link(table('samples',['sample','phi','k'],own));
  const {input}=prepared({},data);
  near(input.steps.porosity,steps.porosity);near(input.steps.permeability,steps.permeability);
  const two=table('samples',['sample','phi','k'],[...own,[own[0][0],own[0][1],own[0][2]*2]]);
  const mixed=prepared({},{source:source(curves),related:{table:two,relation:previewRelation(two,curves,[0],[0],'N:M')}});
  assert.equal(new Set(mixed.input.steps.permeability.filter((_,index)=>steps.sample[index]===own[0][0])).size,2);
});

test('only rows of the checked subsets take part, and the input tells it',()=>{
  const all=prepared(),members=new Set(all.rows.refs.slice(0,18)),some=prepared({},undefined,members);
  assert.equal(some.input.steps.sample.length,18);
  assert.notEqual(some.fingerprint,all.fingerprint);
  assert.equal(prepared().fingerprint,all.fingerprint);
  assert.notEqual(prepared({knots:6}).fingerprint,all.fingerprint);
});

test('a published release gives its groups, and a repeated property has no value',()=>{
  const base={dataset_id:'d',version:'1',experiment_id:'e',replicate_index:0,branch:'drainage',cycle_index:1,quality_flag:'unreviewed',method_code:'micp',origin:'measured'};
  const row=(sample_id,property_code,unit_code,value,step)=>({...base,sample_id,experiment_id:step===undefined?'p'+sample_id+property_code:'e'+sample_id,property_code,unit_code,value,phase:property_code==='saturation'?'gas':null,
    series_id:property_code,step_index:step??0,step_id:'t'+(step??0),...step===undefined&&{branch:'not_applicable',cycle_index:null,method_code:'helium'}});
  const results=['a','b'].flatMap(sample=>[row(sample,'porosity','1',.2),row(sample,'absolute_permeability','m2',2e-13),
    ...[0,1,2].flatMap(step=>[row(sample,'saturation','1',1-step/5,step),row(sample,'capillary_pressure','Pa',1000*(step+1),step)])]);
  results.push({...row('b','porosity','1',.25),experiment_id:'again'});
  const scientific={samples:['a','b'].map(sample_id=>({dataset_id:'d',version:'1',sample_id,original_sample_label:'Plug'})),experiments:[...new Map(results.map(({dataset_id,version,sample_id,experiment_id})=>[experiment_id,{dataset_id,version,sample_id,experiment_id}])).values()],results,conditions:[],fluids:[]};
  const data={source:{id:'public',name:'Public',scientific}},roles=suggestRoles(data);
  assert.equal(roles.pressure,curveAxes(scientific).find(axis=>axis.unit==='Pa').key);
  assert.equal(roles.porosity,sourceGroups(scientific).find(group=>group.property==='porosity').key);
  const {input,rows}=prepared({},data);
  assert.equal(new Set(input.steps.sample).size,2);
  assert.deepEqual(input.steps.porosity,[.2,.2,.2,null,null,null]);
  assert.deepEqual([input.branch,new Set(rows.refs).size],['drainage',2]);
  // A repeated cycle is not mixed with the first one.
  const again={...data,source:{...data.source,scientific:{...scientific,results:results.map(item=>item.sample_id==='b'&&item.cycle_index?{...item,cycle_index:2}:item)}}};
  const twice=prepared({},again);
  assert.match(twice.problem,/^Choose one branch/);
  assert.deepEqual(twice.rows.branches,['drainage#1','drainage#2']);
  assert.equal(prepared({branch:'drainage#2'},again).input.branch,'drainage#2');
});

const stored=()=>{const ready=prepared();return keepResult({...ready,fingerprint:'fixture'},fixture.result);};
test('a wrong phase shows itself by the direction of the curves',()=>{
  const result=stored();
  assert.equal(risesWithPressure(result),false);
  assert.equal(risesWithPressure({...result,result:{...result.result,saturation:result.result.saturation.map(value=>1-value)}}),true);
});
test('tables of a result keep calculated values, lines and source rows',()=>{
  const result=stored(),core=whole(),{table:drawn,lines}=modelTable('chart-m','J',"steps",result,t);
  assert.equal(drawn.table.rows.length,fixture.result.J.length);
  assert.ok(drawn.identity.rows.every(ref=>core.identity.rows.includes(ref)));
  // Pressure is found back from J.
  drawn.table.rows.forEach((row,index)=>assert.ok(Math.abs(Number(row[3])*1000/steps.pressure[fixture.result.rows[index]]-1)<1e-8));
  assert.deepEqual(lines.filter(line=>line.y===5).map(line=>line.name),['Power law','With entry threshold','Smooth','Piecewise']);
  assert.equal(lines.filter(line=>line.y===3).length,fixture.result.samples.length);
  const forms=modelTable('chart-m','J','forms',result,t).table.table.rows;
  assert.equal(forms.length,fixture.result.J.length*4);
  for(const row of forms)if(row[6])assert.ok(Math.abs(Number(row[6])-Number(row[5])-Number(row[7]))<1e-6);
  assert.ok(forms.some(row=>row[6]===''));
  assert.equal(modelTable('chart-m','J','samples',result,t).table.table.rows.length,fixture.result.samples.length);
});

test('every button asks for columns that exist, in both languages',()=>{
  for(const spec of leverettCharts){
    const {table:drawn}=modelTable('chart-m','J',spec.part,stored(),t),axes=chartSettings('chart-m',spec).get('axes');
    if(spec.kind==='crossplot')assert.ok([axes.x,axes.y].every(field=>drawn.identity.fields.includes(field)));
  }
});

const model={...ready,roles:suggestRoles({source:source(whole())})};
const charts=()=>createChart(createChart(createChart(noCharts,{id:'chart-m',kind:'leverett',sourceId:'core',model}),
  {id:'chart-j',kind:'crossplot',sourceId:modelSourceId('chart-m','steps'),settings:chartSettings('chart-m',leverettCharts[0])}),{id:'chart-o',kind:'crossplot',sourceId:'core'});

test('charts of a model belong to it and to its dataset',()=>{
  const all=charts();
  assert.deepEqual(readModelSource('log:x'),undefined);
  assert.equal(baseSource(all,all.items[1].sourceId),'core');
  assert.deepEqual(all.items.map(setOwner),['chart-m','chart-m','chart-o']);
  assert.deepEqual(chartsOf(all,'chart-m').map(chart=>chart.id),['chart-j']);
  assert.deepEqual(dropCharts(all,'core').items,[]);
  const tree=objectTree({datasets:[whole()],publicDatasets:[],charts:all.items});
  const section=name=>tree.find(node=>node.name===name).children.map(node=>node.id);
  assert.deepEqual(section('Charts and tables'),['chart:chart-j','chart:chart-o']);
  assert.deepEqual(section('Models'),['chart:chart-m']);
  const marked=objectTree({datasets:[whole()],publicDatasets:[],charts:all.items,uncalculated:new Set(['chart-m'])}).flatMap(node=>node.children).filter(node=>node.uncalculated);
  assert.deepEqual(marked.map(node=>node.id),['chart:chart-m']);
  assert.ok(isModel(all.items[0]));
});

const session=()=>({...emptySession,datasets:[whole()],charts:charts(),results:new Map([['chart-m',stored()],['chart-gone',stored()]])});
test('a model, its result and its charts come back from the file',()=>{
  const before=session(),after=readSession(writeSession(before),new Map());
  assert.deepEqual(after.charts,before.charts);
  assert.deepEqual([...after.results],[['chart-m',stored()]]);
  // A finished calculation is not an edit, a setting is.
  assert.equal(describeChanges({...before,results:new Map()}),describeChanges(before));
  const [first,...rest]=before.charts.items;
  assert.notEqual(describeChanges({...before,charts:{...before.charts,items:[{...first,model:{...model,knots:7}},...rest]}}),describeChanges(before));
});

test('damaged settings and results are errors of the file',()=>{
  const damage=(kind,change)=>{const content=writeSession(session()),object=content.objects.find(item=>item.kind===kind),body=JSON.parse(object.body);change(body);object.body=JSON.stringify(body);return ()=>readSession(content,new Map());};
  for(const change of [body=>{body.model.knots=9;},body=>{delete body.model;},body=>{body.model.forms=['other'];},body=>{body.sourceId='model:chart-m:steps';}])assert.throws(damage('chart',change),/damaged/);
  for(const change of [body=>body.refs.pop(),body=>{body.result.J[0]=null;},body=>{body.result.samples[0].steps=1e9;},body=>{body.result.forms[0].form='other';},body=>{body.result.forms[0].line=[[1]];}])assert.throws(damage('model-result',change),/damaged/);
  const lost=writeSession(session());
  lost.objects=lost.objects.filter(object=>object.id!=='chart-m');
  assert.throws(()=>readSession(lost,new Map()),/damaged/);
  assert.deepEqual(readModel(JSON.parse(JSON.stringify(model))),model);
  assert.deepEqual(readResult(JSON.parse(JSON.stringify(stored()))),stored());
});

const predicted=()=>({...stored(),result:{...fixture.result,prediction:fixture.prediction}});
test('a well comes from the table, from related samples or from a release',()=>{
  const names=[...new Set(steps.sample)],wellOf=sample=>names.indexOf(sample)<3?'W-1':'W-2',wells=steps.sample.map(wellOf);
  assert.equal('well' in prepared().input.steps,false);
  const own=table('core',['sample','Well','phi','k','pc','sw'],steps.sample.map((sample,index)=>[sample,wellOf(sample),...property(index),...curve(index)]));
  assert.deepEqual(prepared({},{source:source(own)}).input.steps.well,wells);
  const samples=table('samples',['sample','Скважина','phi','k'],names.map(name=>[name,wellOf(name),...property(steps.sample.indexOf(name))]));
  const curves=table('curves',['sample','pc','sw'],steps.sample.map((sample,index)=>[sample,...curve(index)]));
  assert.deepEqual(prepared({},{source:source(curves),related:{table:samples,relation:previewRelation(samples,curves,[0],[0],'1:N')}}).input.steps.well,wells);
  const published={source:{id:'p',name:'P',scientific:{samples:[{well_id:null}],results:[],conditions:[],fluids:[],experiments:[]}}};
  assert.deepEqual(roleOptions(published,'well'),[]);
  published.source.scientific.samples[0].well_id='w';
  assert.equal(suggestRoles(published).well,'well_id');
});

test('the worst samples lead to all their steps',()=>{
  const checked=predicted(),worst=worstSamples(checked);
  assert.deepEqual(worstSamples(stored()),[]);
  assert.deepEqual(worstSamples(checked,2),worst.slice(0,2));
  assert.deepEqual(worst.map(item=>item.error),worst.map(item=>item.error).sort((a,b)=>b-a));
  for(const {sample,refs} of worst){
    const own=checked.result.rows.filter(row=>steps.sample[row]===sample).map(row=>checked.refs[checked.result.rows.indexOf(row)]);
    assert.deepEqual(refs,own);
    assert.ok(own.length>1);
  }
  const {table:drawn}=modelTable('chart-m','J','samples',checked,t);
  assert.equal(drawn.table.headers.filter(name=>name.endsWith('prediction RMSE')).length,checked.result.forms.length);
  const plain=modelTable('chart-m','J','samples',stored(),t).table;
  assert.deepEqual(drawn.identity.fields.slice(0,plain.identity.fields.length),plain.identity.fields);
});

test('the prediction is kept in the file, and models without it still open',()=>{
  const checked=predicted(),copy=()=>JSON.parse(JSON.stringify(checked));
  assert.deepEqual(readResult(copy()),checked);
  const old=JSON.parse(JSON.stringify(model));delete old.roles.well;
  assert.equal(readModel(old).roles.well,'');
  for(const change of [body=>{body.by='field';},body=>{body.forms.pop();},body=>{body.forms[0].predicted.pop();},body=>{body.forms[0].form='other';},body=>{body.forms[1].errors.rmse='x';},body=>{body.refused=null;}]){
    const damaged=copy();change(damaged.result.prediction);
    assert.throws(()=>readResult(damaged));
  }
});
