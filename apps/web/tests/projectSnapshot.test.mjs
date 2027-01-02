import test from 'node:test';
import {noInterpretation} from '../src/picking/layering.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describeChanges,emptySession,readSession,releasesOf,writeSession} from '../src/project/snapshot.ts';
import {effectivePatches,redo} from '../../../src/geolab/corrections.ts';
import {tabsOf} from '../src/workspace/layout.ts';
import {ImageParts} from '../src/logs/imageModel.ts';

const stored=JSON.parse(readFileSync(new URL('../../../tests/fixtures/local_project_v2.json',import.meta.url),'utf8'));
/** Records of the shared fixture, as the database adapter returns them. */
function fixture(change=()=>{}){
  const file=structuredClone(stored);
  change(file);
  const tables=new Map(file.sources.filter(source=>source.kind==='local').map(({id})=>[id,{ordinals:[],rows:[]}]));
  for(const [source,ordinal,cells] of file.rows){tables.get(source).ordinals.push(String(ordinal));tables.get(source).rows.push(cells);}
  return {workspace:JSON.stringify(file.workspace),sources:file.sources,objects:file.objects.map(({kind,id,body})=>({kind,id,body:JSON.stringify(body)})),tables,
    patches:file.patches.map(([source,revision,ordinal,field,original,previous,value,unit])=>({source,revision,ordinal:String(ordinal),field,original,previous,value,unit})),
    curves:file.curves.map(([source,position,values])=>({source,position,values:Float64Array.from(values,value=>value??NaN)})),assignments:file.assignments};
}
const body=(file,kind,id)=>file.objects.find(object=>object.kind===kind&&(!id||object.id===id)).body;
const open=change=>readSession(fixture(change),new Map());

test('a session survives the file',()=>{
  const content=fixture(),written=writeSession(readSession(content,new Map()));
  const known=content.objects.filter(object=>object.kind!=='model');
  assert.deepEqual({...written,objects:0,workspace:JSON.parse(written.workspace)},{...content,objects:0,workspace:JSON.parse(content.workspace)});
  assert.deepEqual(written.objects.map(({body,...object})=>({...object,body:JSON.parse(body)})),known.map(({body,...object})=>({...object,body:JSON.parse(body)})));
});

test('data and objects come back with their identities',()=>{
  const session=open(),core=session.datasets.find(source=>source.id==='core');
  assert.equal(core.table.rows[2][1],'');
  assert.equal(core.table.rows[1][1],'0');
  assert.deepEqual(effectivePatches(session.histories.core).size,1);
  assert.equal(effectivePatches(redo(session.histories.core)).size,2);
  assert.equal(session.relation.index.relation.revision,1);
  assert.equal(session.mapped.data.experiments.length,2);
  assert.deepEqual([...session.logs[0].logs.curves[0].values],[12,NaN,0]);
  assert.equal(session.logs[0].quantities[1],'porosity_fraction');
  assert.deepEqual(tabsOf(session.screens.items[0].layout),['chart-1','subset-good','chart-3','chart-4']);
  assert.equal(session.views.own['chart-1'].detached,true);
  assert.equal(session.cores['chart-4'],'core');
  assert.equal(session.memory.get('screen-1').axisLinks.get('chart-1:x'),'depth');
  assert.equal(session.active,'screen-1');
  assert.deepEqual(session.missing.map(source=>source.version),['1.0']);
});

test('a release is taken by its exact version and may be absent',()=>{
  const content=fixture(),[{id}]=releasesOf(content);
  const release={id,name:'Open core · 1.0',release:{dataset_id:'open-core',version:'1.0'},data:{samples:[],experiments:[],results:[],conditions:[],fluids:[]}};
  const session=readSession(content,new Map([[id,release]]));
  assert.deepEqual(session.missing,[]);
  assert.equal(session.publicDatasets[0],release);
  assert.deepEqual(writeSession(session).sources.find(source=>source.id===id),content.sources.find(source=>source.id===id));
  // Loading it later is not a change of the project.
  assert.equal(describeChanges(session),describeChanges(open()));
});

test('broken references are errors of the file',()=>{
  const broken={
    'chart without a source':file=>{body(file,'chart').sourceId='gone';},
    'chart of an unknown kind':file=>{body(file,'chart').kind='map';},
    'core of tracks':file=>{body(file,'chart','chart-4').core='gone';},
    'tab without a chart':file=>{body(file,'screen').layout.tree.parts[0].tree.tabs[0]='chart-9';},
    'one tab twice':file=>{body(file,'screen').layout.tree.parts[0].tree.tabs[1]='chart-3';},
    'subset of another source':file=>{body(file,'subset').sourceId='gone';},
    'checkbox of a deleted category':file=>{body(file,'screen').set.off=['gone'];},
    'own set without a chart':file=>{file.objects.find(object=>object.kind==='own-set').id='chart-9';},
    'relation of a deleted table':file=>{body(file,'relation').rightId='gone';},
    'row of a deleted category':file=>{file.assignments[0][0]='gone';},
    'correction of a row that is not there':file=>{file.patches[0][2]=99;},
    'curve without samples':file=>{file.curves=file.curves.filter(([,position])=>position!==1);},
    'curve of another length':file=>{file.curves[1][2].pop();},
    'spectrum of a deleted curve':file=>{file.sources.find(source=>source.kind==='log').spectra[0].positions[0]=77;},
    'two objects with one identity':file=>{file.objects.push(file.objects.find(object=>object.kind==='chart'));},
    'unknown settings version':file=>{body(file,'chart').settings.version=2;},
    'beds of a deleted log':file=>{body(file,'layering').logId='core';},
    'boundaries out of order':file=>{body(file,'layering').boundaries.reverse();},
    'a bed too many':file=>{body(file,'layering').boundaries.pop();},
    'depth that is not a number':file=>{body(file,'layering').boundaries[0].depth=null;},
    'bed of an unknown rock':file=>{body(file,'layering').beds[0].rock='gone';},
    'rock with an unknown pattern':file=>{body(file,'rocks').items[0].pattern='stars';},
    'one rock twice':file=>{body(file,'rocks').items[1].id='sandstone';},
    'chart of unknown beds':file=>{body(file,'chart','chart-4').layering='gone';},
    'reading of an unknown way':file=>{body(file,'layering').readings.columns[0].method='mode';},
    'one column twice':file=>{body(file,'layering').readings.columns[1].id=1;},
    'column without a number':file=>{body(file,'layering').readings.last=2;},
    'value of a deleted bed':file=>{body(file,'layering').readings.manual[0].bed='gone';},
    'core read by hand':file=>{body(file,'layering').readings.manual[0].column=3;},
    'value that is not a number':file=>{body(file,'layering').readings.manual[0].value=null;},
    'negative inset':file=>{body(file,'layering').readings.inset=-1;},
    'chart of readings of unknown beds':file=>{body(file,'chart').sourceId='picking:gone:log:1';},
    'chart of readings of another log':file=>{body(file,'chart').sourceId='picking:layering-1:core';},
    'unknown front screen':file=>{file.workspace.active='screen-9';},
  };
  for(const [name,change] of Object.entries(broken))assert.throws(()=>open(change),{message:'The project file is damaged.'},name);
});

test('a field that is gone stays named in the settings of its chart',()=>{
  const session=open(file=>{body(file,'chart').settings.values.axisNames=[{field:'gone',name:'Vsh'}];});
  assert.deepEqual(session.charts.items[0].settings.get('axisNames'),[{field:'gone',name:'Vsh'}]);
});

test('an image comes back without its file',()=>{
  const manifest={levels:[{variants:['static']}],unit:'',points:2},parts=ImageParts.restore(manifest,[Float64Array.of(1,2,3)],Float64Array.of(10,NaN,30));
  const session=open();
  session.logs[0].images=[{id:'image:1',name:'FMI',fileName:'fmi.geolab-image',parts}];
  const [image]=readSession(writeSession(session),new Map()).logs[0].images;
  assert.equal(image.parts.absent,true);
  assert.deepEqual(image.parts.manifest,manifest);
  assert.deepEqual([...image.parts.depths[0]],[1,2,3]);
  assert.deepEqual([...image.parts.bearing],[10,NaN,30]);
});

test('looking at the project is not a change, editing it is',()=>{
  const session=open(),before=describeChanges(session),screens=session.screens;
  const [first,...rest]=screens.items;
  const looked={...session,active:'screen-2',screens:{...screens,items:[{...first,layout:{...first.layout,active:'chart-3'}},...rest,{id:'screen-3',number:0,name:'',alone:true,layout:{tree:{tabs:['chart-2'],active:'chart-2'}}}]},
    charts:{...session.charts,items:session.charts.items.map(chart=>({...chart,screen:'screen-2'}))}};
  assert.equal(describeChanges(looked),before);
  assert.notEqual(describeChanges({...session,units:'si'}),before);
  assert.notEqual(describeChanges({...session,histories:{core:redo(session.histories.core)}}),before);
  assert.notEqual(describeChanges({...session,screens:{...screens,items:[{...first,name:'Новый'},...rest]}}),before);
  assert.notEqual(describeChanges({...session,views:{...session.views,own:{}}}),before);
});

test('objects of a removed subset, category or draft are not written',()=>{
  const session=open(),written=writeSession({...session,subsets:[],categories:[]});
  assert.deepEqual(written.assignments,[]);
  assert.doesNotThrow(()=>readSession(written,new Map()));
  assert.doesNotThrow(()=>readSession(writeSession(emptySession),new Map()));
});

test('beds and rocks come back, and unknown kinds are counted',()=>{
  const {interpretation:{layerings:[layering],rocks,last},unread,charts}=open();
  assert.deepEqual(layering.boundaries.map(item=>item.depth),[1000.1,1000.6,1000.9]);
  assert.deepEqual(layering.beds.map(({name,rock,note,skip})=>[name,rock,note,skip]),[['A','sandstone','core',false],['',null,'',true]]);
  assert.deepEqual([rocks.length,rocks[1].name,last],[2,'Tuff',1]);
  assert.equal(charts.items.find(chart=>chart.id==='chart-4').layering,'layering-1');
  assert.equal(unread,1);
  const {readings}=layering;
  assert.deepEqual([readings.inset,readings.last,readings.columns.map(({id,method,name})=>[id,method,name])],[.1,3,[[1,'mean','NPHI'],[3,'geometric','k']]]);
  assert.deepEqual(readings.manual,[{column:1,bed:'bed-1',value:9.5,top:1000,base:1000.6}]);
});

test('beds without readings open with the usual inset, and a gone curve is not an error',()=>{
  const plain=open(file=>{delete body(file,'layering').readings;});
  assert.deepEqual(plain.interpretation.layerings[0].readings,{inset:.3,columns:[],manual:[],last:0});
  assert.ok(!('readings' in JSON.parse(writeSession(plain).objects.find(({kind})=>kind==='layering').body)));
  assert.doesNotThrow(()=>open(file=>{body(file,'layering').readings.columns[0].logId='model:gone:log';}));
  assert.doesNotThrow(()=>open(file=>{body(file,'chart').sourceId='picking:layering-1:log:1';}));
});

test('a project without interpretation opens as before and writes no rocks',()=>{
  const session=open(file=>{
    file.objects=file.objects.filter(({kind})=>!['layering','rocks','model'].includes(kind));
    delete body(file,'chart','chart-4').layering;delete file.workspace.layerings;
  });
  assert.deepEqual([session.interpretation.layerings.length,session.interpretation.rocks.length,session.unread],[0,10,0]);
  const written=writeSession(session);
  assert.ok(!written.objects.some(({kind})=>kind==='rocks'||kind==='layering'));
  assert.ok(!('layerings' in JSON.parse(written.workspace)));
});

test('a chart forgets beds that are gone, and changed beds are a change',()=>{
  const session=open(),none={...session,interpretation:{...session.interpretation,layerings:[]}};
  assert.doesNotThrow(()=>readSession(writeSession(none),new Map()));
  assert.notEqual(describeChanges(none),describeChanges(session));
});

test('tops and the list of horizons come back, and damaged ones are refused',()=>{
  const {interpretation:{units,strata}}=open(),damage=(kind,change)=>()=>open(file=>change(body(file,kind)));
  assert.deepEqual(units.map(({id,index,name})=>[id,index,name]),[['upper-triassic','T₃',''],['unit-1','T₂a','Lesueur']]);
  assert.deepEqual(strata.map(({logId,tops,base})=>[logId,tops,base]),[['log:1',[{unit:'upper-triassic',depth:1000.2,sure:true},{unit:'unit-1',depth:1000.6,sure:false}],1001]]);
  for(const change of [item=>{item.logId='log:9';},item=>{item.tops[0].unit='unit-9';},item=>{item.tops[1].unit='upper-triassic';},item=>{item.tops[1].depth=1000.2;},item=>{item.base=1000.5;},item=>{item.tops[0].depth=null;}])assert.throws(damage('stratigraphy',change));
  for(const change of [item=>{item.items[1].id='upper-triassic';},item=>{item.items[0].color='red';},item=>{item.items.pop();},item=>{item.items[1].parent='gone';},item=>{item.items[0].parent='unit-1';}])assert.throws(damage('horizons',change));
  // Nesting and codes of rocks come back.
  const nested=open(file=>{body(file,'horizons').items[1].parent='upper-triassic';body(file,'rocks').items[0].code='s';}),again=readSession(writeSession(nested),new Map()).interpretation;
  assert.equal(again.units[1].parent,'upper-triassic');assert.equal(again.rocks[0].code,'s');
  // Lists that a new project took from a set are not a change.
  const {rocks,units:list}=again,fresh={...nested,interpretation:{...noInterpretation,rocks,units:list}};
  assert.equal(describeChanges(fresh,{rocks,units:list}),describeChanges({...fresh,interpretation:noInterpretation}));
  assert.notEqual(describeChanges(fresh),describeChanges(fresh,{rocks,units:list}));
  const session=open(),empty={...session,interpretation:{...session.interpretation,strata:[],units:noInterpretation.units}};
  assert.ok(!writeSession(empty).objects.some(({kind})=>kind==='stratigraphy'||kind==='horizons'));
});
test('a depth match comes back, and a damaged one is refused',()=>{
  const {interpretation:{matches}}=open(),[match]=matches,damage=change=>()=>open(file=>change(body(file,'depth-match')));
  assert.deepEqual([matches.length,match.on,match.reference.position,match.sets[0].curves.length,match.sets[0].ties[1].depth,match.cores[0].runs[0].shift],[1,true,1,2,1000.7,.5]);
  assert.throws(damage(value=>{value.sets[0].ties[1].depth=1000.1;}));
  assert.throws(damage(value=>{value.sets.push({...value.sets[0],id:'set-2'});}));
  assert.throws(damage(value=>{value.cores[0].runs[1].from=999;}));
  assert.throws(damage(value=>{value.logId='log:gone';}));
  assert.doesNotThrow(damage(value=>{value.sets[0].curves[0].logId='model:gone:log';}));
  const session=open(),off={...session,interpretation:{...session.interpretation,matches:[{...match,on:false}]}};
  assert.notEqual(describeChanges(off),describeChanges(session));
  assert.equal(readSession(writeSession(off),new Map()).interpretation.matches[0].on,false);
  const empty={...session,interpretation:{...session.interpretation,matches:[{...match,reference:null,sets:[],cores:[]}]}};
  assert.ok(!writeSession(empty).objects.some(({kind})=>kind==='depth-match'));
});

test('a project keeps the own quantities that its data use, and no others',()=>{
  const own=JSON.parse(readFileSync(new URL('../../../tests/fixtures/project_dictionary.json',import.meta.url),'utf8'));
  const change=file=>{file.sources[0].columns[1].quantity=own.column;file.sources[3].curves[0].quantity=own.curve;file.objects.push(own.object);};
  const session=open(change),content=writeSession(session);
  assert.equal(session.quantities[0].name,'Пористость по методике');
  assert.equal(session.unread,open().unread);
  assert.deepEqual(JSON.parse(content.objects.at(-1).body),own.object.body);
  const extra={id:own.curve.replace('77ab','ffff'),name:'Секрет',group:'rock'};
  assert.doesNotMatch(JSON.stringify(writeSession({...session,quantities:[...session.quantities,extra]}).objects),/Секрет/);
  assert.equal(writeSession({...session,datasets:[],logs:[],quantities:session.quantities}).objects.some(object=>object.kind==='dictionary'),false);
  assert.notEqual(describeChanges(session),describeChanges({...session,quantities:session.quantities.map(item=>({...item,name:item.name+' 2'}))}));
  // A file without the names is still readable: the id says the units.
  assert.deepEqual(open(file=>{change(file);file.objects.pop();}).quantities,[]);
  assert.throws(()=>open(file=>{change(file);file.objects.at(-1).body.quantities[0].id='own:mass::1';}),/damaged/);
});

test('an own display system is kept without its set, and a unit that does not fit is an error of the file',()=>{
  const units={dimensions:{pressure:'kgf/cm² = 98066.5 Pa',temperature:'°F'},quantities:{porosity_fraction:'%'}},session=open(file=>{file.workspace.units=units;});
  assert.deepEqual(session.units,units);
  assert.deepEqual(JSON.parse(writeSession(session).workspace).units,units);
  for(const wrong of [{dimensions:{pressure:'m'},quantities:{}},{dimensions:{}},'own',null])assert.throws(()=>open(file=>{file.workspace.units=wrong;}),JSON.stringify(wrong));
});

test('own formulas come back as typed without results, and a circle is an error of the file',()=>{
  const add=(file,id,text,source)=>file.objects.push({kind:'chart',id,body:{id,kind:'calculator',number:1,name:'',sourceId:file.sources.find(({kind})=>kind==='log').id,core:null,settings:{version:1,values:{}},
    calculator:{language:'curve-formula-1',text,inputs:[{name:'x',number:1,source,unit:''}],results:[{name:'a',number:2,quantity:'porosity_fraction',unit:'%'}],last:2}}});
  const session=open(file=>{add(file,'chart-a','a = x\nunfinished = (','model:chart-b:2');add(file,'chart-b','a = x','curve:1');});
  const [first]=session.charts.items.filter(({kind})=>kind==='calculator');
  assert.equal(first.calculator.text,'a = x\nunfinished = (');
  const written=writeSession(session);
  assert.equal(written.objects.filter(({kind,id})=>kind==='model-result'&&['chart-a','chart-b'].includes(id)).length,0);
  assert.deepEqual(readSession(written,new Map()).charts.items.find(({id})=>id==='chart-a').calculator,first.calculator);
  assert.throws(()=>open(file=>{add(file,'chart-a','a = x','model:chart-b:2');add(file,'chart-b','a = x','model:chart-a:2');}),/damaged/);
  assert.throws(()=>open(file=>add(file,'chart-a','a = x','curve:999')),/damaged/);
  // Beds are kept by their identity, and a deleted division is not an error.
  const divided=open(file=>{add(file,'chart-a','a = mean(x)','curve:1');file.objects.at(-1).body.calculator.division='layering-9';add(file,'chart-b','a = x','curve:1');file.objects.at(-1).body.calculator.beds='layering-9';});
  const again=readSession(writeSession(divided),new Map()).charts.items.filter(({kind})=>kind==='calculator').map(({calculator})=>[calculator.division,calculator.beds]);
  assert.deepEqual(again,[['layering-9',undefined],[undefined,'layering-9']]);
});
