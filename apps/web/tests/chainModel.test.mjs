import test from 'node:test';
import assert from 'node:assert/strict';
import {chainInput,chainOf,chainTable,changeCommon,changeFile,chooseEquation,chooseMethod,confirmStep,filled,firstMethod,includeShale,soundChains,stepNumbers,suggestChain,usesShale} from '../src/models/chainModel.ts';
import {readChain} from '../src/models/modelFile.ts';
import {createChart,findChart,noCharts} from '../src/workspace/screens.ts';
import {emptySession,readSession,writeSession} from '../src/project/snapshot.ts';
import {objectTree} from '../src/objects/nodes.ts';

const curve=(position,name,unit,values=[1,2,3])=>({position,name,unit,description:'',values:Float64Array.from(values),shape:[1],origin:'unknown'});
const log=(id='log-1',curves=[curve(1,'GR','GAPI'),curve(2,'RHOB','G/CC'),curve(3,'RT','OHMM')],quantities={1:'gamma_ray_gapi',2:'bulk_density_kg_m3',3:'resistivity_ohm_m'})=>({id,name:id,fileName:id+'.las',checksum:'0'.repeat(64),quantities,spectra:[],images:[],
  logs:{version:'2.0',well:'W',depthName:'DEPT',depthUnit:'m',depthKind:'unknown',direction:'down',depthsM:Float64Array.of(100,101,102),curves}});
const chain={shale:'chart-s',porosity:'chart-p',saturation:'chart-w'};
function built(source=log()){
  const parts=suggestChain(source,chain);
  let charts=createChart(noCharts,{id:'chart-c',kind:'chain',sourceId:source.id,chain});
  for(const step of ['shale','porosity','saturation'])charts=createChart(charts,{id:chain[step],kind:step,sourceId:source.id,[step]:parts[step]});
  return charts;
}
const of=(charts,step)=>findChart(charts,chain[step])[step],confirmed=charts=>['shale','porosity','saturation'].map(step=>of(charts,step).confirmed);
const agree=charts=>['shale','porosity','saturation'].reduce((next,step)=>confirmStep(next,chain,step,true),charts);

test('a new chain is connected, takes clear curves and confirms nothing',()=>{
  const charts=built();
  assert.deepEqual([of(charts,'shale').curve,of(charts,'porosity').curves.density,of(charts,'saturation').resistivity],[1,2,3]);
  assert.deepEqual([of(charts,'porosity').shale,of(charts,'saturation').porosity,of(charts,'saturation').shale],['model:chart-s','model:chart-p','model:chart-s']);
  assert.deepEqual(confirmed(charts),[false,false,false]);
  assert.ok(soundChains(charts));
  assert.equal(chainOf(charts,'chart-p').id,'chart-c');assert.equal(chainOf(charts,'chart-c'),undefined);
  assert.equal(firstMethod(log('log-2',[curve(1,'DT','US/F')],{})),'sonic');assert.equal(firstMethod(log('log-2',[],{})),'density');
});

test('the common input changes in every model and takes the confirmation away',()=>{
  const charts=changeCommon(agree(built()),chain,{from:'100,5'});
  assert.deepEqual(['shale','porosity','saturation'].map(step=>of(charts,step).from),['100,5','100,5','100,5']);
  assert.deepEqual(confirmed(charts),[false,false,false]);
  assert.deepEqual(chainInput(changeCommon(charts,chain,{beds:'b'}),chain),{from:'100,5',to:'',beds:'b'});
  assert.deepEqual(chainInput(changeCommon(changeCommon(charts,chain,{beds:'b'}),chain,{beds:undefined}),chain),{from:'100,5',to:''});
});

test('shale can be left out, and the equation stays as it was chosen',()=>{
  const shaly=agree(chooseEquation(built(),chain,'simandoux')),clean=includeShale(shaly,chain,false);
  assert.ok(usesShale(shaly,chain));assert.ok(!usesShale(clean,chain));
  assert.deepEqual([of(clean,'porosity').shale,of(clean,'saturation').shale,of(clean,'saturation').equation],['none','','simandoux']);
  assert.deepEqual(stepNumbers(clean,chain,'porosity').map(({key})=>key),['matrixDensity','fluidDensity']);
  const back=includeShale(clean,chain,true);
  assert.deepEqual([of(back,'porosity').shale,of(back,'saturation').shale],['model:chart-s','model:chart-s']);
  assert.ok(soundChains(clean));
});

test('another method keeps its numbers and asks to confirm',()=>{
  const charts=chooseMethod(agree(built()),chain,log(),'density_neutron');
  assert.deepEqual([of(charts,'porosity').method,of(charts,'porosity').curves.density,of(charts,'porosity').shale],['density_neutron',2,'model:chart-s']);
  assert.deepEqual(confirmed(charts),[true,false,true]);
  assert.ok(!filled(stepNumbers(charts,chain,'porosity')));
  assert.deepEqual(stepNumbers(charts,chain,'saturation').map(({key,value})=>[key,value]),[['a','1'],['m','2'],['n','2'],['waterResistivity','']]);
});

test('another file takes its own curves and depths',()=>{
  const other=log('log-2',[curve(1,'RT','OHMM'),curve(2,'GR','GAPI'),curve(3,'RHOB','G/CC')],{1:'resistivity_ohm_m',2:'gamma_ray_gapi',3:'bulk_density_kg_m3'});
  const charts=changeFile(includeShale(changeCommon(agree(built()),chain,{to:'101'}),chain,false),'chart-c',other);
  assert.deepEqual(charts.items.map(({sourceId})=>sourceId),Array(4).fill('log-2'));
  assert.deepEqual([of(charts,'shale').curve,of(charts,'porosity').curves.density,of(charts,'saturation').resistivity,of(charts,'porosity').shale],[2,3,1,'none']);
  assert.deepEqual([chainInput(charts,chain),confirmed(charts)],[{from:'',to:''},[false,false,false]]);
});

test('a chain that does not agree with its models is not opened',()=>{
  const charts=built(),change=(id,patch)=>({...charts,items:charts.items.map(chart=>chart.id===id?{...chart,...patch}:chart)});
  assert.ok(!soundChains({...charts,items:charts.items.filter(({id})=>id!=='chart-p')}));
  assert.ok(!soundChains({...charts,items:[...charts.items,{...charts.items[0],id:'chart-d'}]}));
  assert.ok(!soundChains(change('chart-s',{sourceId:'log-2'})));
  assert.ok(!soundChains(change('chart-p',{porosity:{...of(charts,'porosity'),from:'101'}})));
  assert.ok(!soundChains(change('chart-p',{porosity:{...of(charts,'porosity'),shale:'model:other'}})));
  assert.ok(!soundChains(change('chart-w',{saturation:{...of(charts,'saturation'),porosity:'curve:2'}})));
  assert.ok(soundChains(change('chart-p',{porosity:{...of(charts,'porosity'),shale:'curve:2'}})));
  assert.ok(soundChains(noCharts));
  assert.deepEqual(readChain({...chain,extra:1}),chain);assert.throws(()=>readChain({shale:'a',porosity:'b'}));
});

test('the tree shows the models inside the chain only',()=>{
  const models=objectTree({datasets:[],publicDatasets:[],logs:[log()],charts:built().items}).find(({id})=>id==='section:models').children;
  assert.deepEqual(models.map(({name,children})=>[name,children.map(({name,member})=>[name,member])]),[['Log interpretation',[['Shale volume',true],['Density porosity',true],['Water saturation',true]]]]);
});

test('the table of the chain leaves out a column without a source and keeps the numbers of the others',()=>{
  const {table}=chainTable('chart-w','Chain',log(),1,2,[undefined,{values:[1,2,4],factor:10},undefined,{values:[NaN,NaN,.2]},undefined,{values:[0,.5,1]}],text=>text);
  assert.deepEqual(table.table.headers,['Depth [m]','Resistivity [Ω·m]','Total porosity φt','Water saturation Sw']);
  assert.deepEqual(table.table.rows,[['101','20','','0.5'],['102','40','0.2','1']]);
  assert.deepEqual(table.identity.ordinals,['2','3']);
});

test('a chain comes back from the project file, and a damaged one is refused',()=>{
  const write=()=>writeSession({...emptySession,logs:[log()],charts:agree(built())});
  const back=readSession(write(),new Map()).charts;
  assert.deepEqual(findChart(back,'chart-c').chain,chain);
  assert.deepEqual([chainOf(back,'chart-w').id,confirmed(back)],['chart-c',[true,true,true]]);
  const damaged=(id,change)=>{const content=write(),object=content.objects.find(item=>item.kind==='chart'&&item.id===id),body=JSON.parse(object.body);change(body);object.body=JSON.stringify(body);return ()=>readSession(content,new Map());};
  assert.throws(damaged('chart-c',body=>{delete body.chain;}));
  assert.throws(damaged('chart-c',body=>{body.chain.porosity='chart-s';}));
  assert.throws(damaged('chart-p',body=>{body.porosity.from='101';}));
});
