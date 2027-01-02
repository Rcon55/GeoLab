import test from 'node:test';
import assert from 'node:assert/strict';
import {applyChain,chainChecks,chainInput,chainOf,chainTable,changeCommon,changeFile,compareSettings,copyChain,joinChain,joinPlan,relinkResult,relinked,chooseEquation,chooseMethod,confirmStep,filled,firstMethod,includeShale,soundChains,stepNumbers,suggestChain,usesShale} from '../src/models/chainModel.ts';
import {readChain} from '../src/models/modelFile.ts';
import {changeChart,createChart,findChart,noCharts} from '../src/workspace/screens.ts';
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
  // Porosity can take shale volume by own formulas, like a curve of the file, and the chain stays whole.
  const own=changeChart(clean,'chart-p',{porosity:{...of(clean,'porosity'),shale:'model:chart-k:2'}});
  assert.ok(soundChains(own));assert.ok(!soundChains(changeChart(clean,'chart-p',{porosity:{...of(clean,'porosity'),shale:'model:chart-k'}})));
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

const ids={id:'chart-c2',shale:'chart-s2',porosity:'chart-p2',saturation:'chart-w2'},twin={shale:ids.shale,porosity:ids.porosity,saturation:ids.saturation};
const pick=(charts,own,step)=>findChart(charts,own[step])[step];

test('a copy of a chain is connected to itself and keeps the confirmed numbers',()=>{
  const charts=agree(chooseEquation(built(),chain,'simandoux')),next=copyChain(charts,'chart-c',ids,name=>name+' (copy)');
  assert.deepEqual(next.items.slice(0,4),charts.items);
  assert.deepEqual(findChart(next,'chart-c2').chain,twin);
  assert.deepEqual([pick(next,twin,'porosity').shale,pick(next,twin,'saturation').porosity,pick(next,twin,'saturation').shale],['model:chart-s2','model:chart-p2','model:chart-s2']);
  assert.deepEqual(['shale','porosity','saturation'].map(step=>pick(next,twin,step).confirmed),[true,true,true]);
  assert.deepEqual(next.items.slice(4).map(({name,number})=>[name,number]),Array(4).fill(['',2]));
  assert.ok(soundChains(next));
  const swap=relinked(chain,twin);
  assert.deepEqual(relinkResult({input:{shale:'model:chart-s',porosity:'model:chart-p',start:0}},swap).input,{shale:'model:chart-s2',porosity:'model:chart-p2',start:0});
  assert.deepEqual(relinkResult({input:{shale:120}},swap).input,{shale:120});assert.equal(swap('curve:2'),'curve:2');
});

test('another well takes the methods and numbers, and lists what to check',()=>{
  const other=log('log-2',[curve(1,'GR','GAPI'),curve(2,'RHOB','G/CC'),curve(3,'RT','OHMM'),curve(4,'RS','OHMM')],{1:'gamma_ray_gapi',2:'bulk_density_kg_m3',3:'resistivity_ohm_m',4:'resistivity_ohm_m'});
  let charts=changeCommon(built(),chain,{from:'101'});
  charts=agree({...charts,items:charts.items.map(chart=>chart.id==='chart-s'?{...chart,shale:{...chart.shale,clean:'30',shale:'120'}}:chart.id==='chart-w'?{...chart,saturation:{...chart.saturation,values:{...chart.saturation.values,waterResistivity:'0.07'}}}:chart)});
  const next=applyChain(charts,'chart-c',ids,other,{chain:'First',file:'log-1.las'});
  assert.deepEqual(next.items.slice(0,4),charts.items);
  assert.deepEqual(next.items.slice(4).map(({sourceId})=>sourceId),Array(4).fill('log-2'));
  assert.deepEqual([chainInput(next,twin),['shale','porosity','saturation'].map(step=>pick(next,twin,step).confirmed)],[{from:'',to:''},[false,false,false]]);
  assert.ok(soundChains(next));
  const checks=chainChecks(next,findChart(next,'chart-c2').chain,other);
  assert.deepEqual(checks.map(({title})=>title),['Curves','Lines of gamma ray','Formation water','Shale','Rock and fluid']);
  // Two curves of resistivity: the person chooses.
  assert.deepEqual(checks[0].items,[{key:'gammaRay',value:'GR'},{key:'density',value:'RHOB'},{key:'resistivity',value:''}]);
  assert.deepEqual(checks[1].items.map(({value})=>value),['30','120']);
  assert.deepEqual(checks[2].items,[{key:'waterResistivity',value:'0.07'}]);
  assert.deepEqual(chainChecks(agree2(next),twin,other),[]);
  const content=writeSession({...emptySession,logs:[log(),other],charts:next});
  assert.deepEqual(findChart(readSession(content,new Map()).charts,'chart-c2').chain.origin,{chain:'First',file:'log-1.las'});
});
const agree2=charts=>['shale','porosity','saturation'].reduce((next,step)=>confirmStep(next,twin,step,true),charts);
const loose=charts=>({...charts,items:charts.items.filter(({kind})=>kind!=='chain')});
const part=(charts,id,kind,patch)=>({...charts,items:charts.items.map(chart=>chart.id===id?{...chart,[kind]:{...chart[kind],...patch}}:chart)});

test('ready models become a chain, and different intervals are a choice',()=>{
  const charts=loose(agree(changeCommon(built(),chain,{from:'100'})));
  assert.equal(joinPlan(built(),'chart-w'),undefined);
  // The same depth written in another way is not a difference.
  const same=part(charts,'chart-p','porosity',{from:'100,0'}),plan=joinPlan(same,'chart-w');
  assert.deepEqual(plan.inputs.map(({models})=>models),[['chart-s','chart-p','chart-w']]);
  const joined=joinChain(same,'chart-w',{id:'chart-c',shale:'chart-n'},plan.inputs[0],log());
  assert.ok(soundChains(joined));assert.deepEqual([findChart(joined,'chart-c').chain,confirmed(joined)],[chain,[true,true,true]]);
  const apart=part(charts,'chart-s','shale',{from:'101'}),choice=joinPlan(apart,'chart-w');
  assert.deepEqual(choice.inputs.map(({from,models})=>[from,models]),[['101',['chart-s']],['100',['chart-p','chart-w']]]);
  const taken=joinChain(apart,'chart-w',{id:'chart-c',shale:'chart-n'},choice.inputs[1],log());
  assert.ok(soundChains(taken));assert.deepEqual(confirmed(taken),[false,true,true]);
});

test('a chain of two models gets an unused step of shale volume',()=>{
  const charts=part(loose(built()),'chart-p','porosity',{shale:'none'}),two={...charts,items:charts.items.filter(({id})=>id!=='chart-s')},plan=joinPlan(two,'chart-w');
  assert.equal(plan.shale,undefined);
  const joined=joinChain(two,'chart-w',{id:'chart-c',shale:'chart-n'},plan.inputs[0],log()),{chain:own}=findChart(joined,'chart-c');
  assert.deepEqual([own.shale,usesShale(joined,own),soundChains(joined)],['chart-n',false,true]);
  const other=createChart(part(loose(chooseEquation(built(),chain,'simandoux')),'chart-w','saturation',{shale:'model:chart-x'}),{id:'chart-x',kind:'shale',sourceId:'log-1',shale:suggestChain(log(),chain).shale});
  assert.match(joinPlan(other,'chart-w').problem,/two different/);
  assert.equal(joinPlan(part(loose(built()),'chart-w','saturation',{porosity:'curve:2'}),'chart-w'),undefined);
});

test('two chains share tracks, and a curve of the file stands once',()=>{
  const side=(own,density=2)=>({model:own.saturation,stored:{input:{source:'log-1',resistivity:3,shale:'none',porosity:'model:'+own.porosity,interval:{from:own===chain?100:101,to:102}}},
    inputs:{porosity:{id:own.porosity,stored:{input:{shale:'model:'+own.shale,shaleVolume:[0],curves:{density}}}},shale:{id:own.shale,stored:{input:{curve:1}}}}});
  const settings=compareSettings(log(),side(chain),side(twin)),tracks=settings.get('tracks').map(({curves})=>curves.map(({logId,position})=>logId+' '+position));
  assert.deepEqual(tracks,[['log-1 1'],['log-1 3'],['log-1 2'],['model:chart-s:log 1','model:chart-s2:log 1'],['model:chart-p:log 2','model:chart-p2:log 2'],['model:chart-w:log 1','model:chart-w2:log 1']]);
  assert.deepEqual(settings.get('interval'),{from:100,to:102});
  for(const {curves} of settings.get('tracks').slice(3))assert.notEqual(curves[0].color,curves[1].color);
});
