import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculate,calculatorChartSettings,calculatorLog,calculatorTable,changeText,chooseSource,curveKey,emptyCalculator,findCircle,formulaName,inputCurves,insertCurve,keyModel,modelKey,moveCalculator,similarCurve} from '../src/calculator/calculatorModel.ts';
import {exportCurves} from '../src/logs/logExport.ts';
import {readCalculator} from '../src/models/modelFile.ts';
import {dependentModels} from '../src/workspace/screens.ts';

const curve=(position,name,unit,values)=>({position,name,unit,description:'',values:Float64Array.from(values),shape:[1],origin:'unknown'});
const log=(curves,quantities={},id='log-1')=>({id,name:'Well',fileName:'well.las',checksum:'sum',quantities,spectra:[],images:[],logs:{version:'2.0',well:'Well',depthName:'DEPT',depthUnit:'m',depthKind:'unknown',direction:'down',depthsM:Float64Array.of(100,101,102),curves}});
const source=log([curve(1,'RHOB','G/CC',[2.32,NaN,2.65]),curve(2,'GR','GAPI',[75,100,200]),curve(3,'GR-2','GAPI',[1,2,3]),curve(4,'ODD','furlong',[1,2,3])],{1:'bulk_density_kg_m3',2:'gamma_ray_gapi'});
const curves={options:inputCurves(source,3,curveKey),circular:new Map()};
const supply=from=>key=>{const option=curves.options.find(item=>item.key===key);return {curve:option,values:option&&from.logs.curves[Number(key.slice(6))-1].values};};
const typed=(text,settings=emptyCalculator,all=curves)=>changeText(settings,text,all);
const run=settings=>calculate(source.logs.depthsM,settings,supply(source));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' is not '+b);

test('the only curve with the name is taken with its unit, and the line is calculated',()=>{
  const settings=typed('phi = (2.65 - RHOB) / 1.65'),{lines:[phi],waiting}=run(settings);
  assert.deepEqual(settings.inputs.map(({name,source,unit})=>[name,source,unit]),[['RHOB','curve:1','g/cm³']]);
  close(phi.values[0],.2);assert.deepEqual([phi.count,phi.missing,phi.failed,waiting.length],[2,1,0,0]);
});
test('a curve in another unit gives the same result',()=>{
  const settings=typed('phi = (2650 - RHOB) / 1650'),metric={...settings,inputs:settings.inputs.map(input=>({...input,unit:'kg/m³'}))};
  close(run(metric).lines[0].values[0],.2);
  // Another file keeps the unit of the formula.
  const other=log([curve(1,'RHOB','KG/M3',[2320,NaN,2650])],{1:'bulk_density_kg_m3'},'log-2'),moved=moveCalculator(typed('phi = (2.65 - RHOB) / 1.65'),curves.options,inputCurves(other,3,curveKey));
  assert.equal(moved.inputs[0].unit,'g/cm³');
  close(calculate(other.logs.depthsM,moved,()=>({curve:inputCurves(other,3,curveKey)[0],values:other.logs.curves[0].values})).lines[0].values[0],.2);
});
test('an unknown unit is marked and the numbers stay',()=>{
  const {inputs,lines}=run(typed('a = ODD * 2'));
  assert.equal(inputs[0].plain,true);assert.deepEqual([...lines[0].values],[2,4,6]);
});
test('several curves with one name wait for the person',()=>{
  const twice={options:[...curves.options,{...curves.options[1],key:'model:m:1',model:'Model'}],circular:new Map()};
  assert.equal(typed('a = GR',emptyCalculator,twice).inputs[0].source,'');
  // The other one would close a circle, so the choice is clear.
  assert.equal(typed('a = GR',emptyCalculator,{...twice,circular:new Map([['model:m:1','A → B']])}).inputs[0].source,'curve:2');
});
test('names of another alphabet and case are offered and not taken',()=>{
  const settings=typed('a = gr + Х');
  assert.equal(settings.inputs[0].source,'');
  assert.equal(similarCurve('gr',curves.options).name,'GR');
  const cyrillic=[{...curves.options[0],name:'ГК',key:'curve:9'},{...curves.options[0],name:'НКТ',key:'curve:8'}];
  assert.equal(similarCurve('HКT',cyrillic).name,'НКТ');
  assert.equal(similarCurve('RHOB',curves.options),undefined);
});
test('names stay in a broken line, and a renamed line keeps its number and unit',()=>{
  let settings=typed('phi = RHOB');
  settings={...settings,results:settings.results.map(result=>({...result,quantity:'porosity_fraction',unit:'%'})),inputs:settings.inputs.map(input=>({...input,unit:'kg/m³'}))};
  const [phi]=settings.results,[rhob]=settings.inputs;
  settings=typed('phi = (RHOB',settings);assert.deepEqual([settings.results[0],settings.inputs[0]],[phi,rhob]);
  settings=typed('phi_e = (RHOB)',settings);assert.deepEqual(settings.results,[{...phi,name:'phi_e'}]);
  settings=typed('phi_e = (RHOB)\nnew = 1',settings);assert.equal(settings.results[1].number,settings.last);
  settings=typed('new = 1',settings);assert.equal(settings.inputs.length,0);
  // A line that comes back has its number.
  settings=typed('new = 1\nphi_e = 2',settings);assert.equal(settings.results.find(({name})=>name==='phi_e').number,phi.number);
});
test('a curve is put into the text with a name that fits',()=>{
  assert.equal(formulaName('GR-2'),'GR_2');assert.equal(formulaName('1AB'),'_1AB');assert.equal(formulaName('min'),'min_');
  const {at,settings}=insertCurve(emptyCalculator,'a = ',4,4,curves.options[2],curves);
  assert.equal(settings.text,'a = GR_2');assert.equal(at,8);assert.equal(settings.inputs[0].source,'curve:3');
  // The name of a line is not taken twice, and a line with a mistake keeps the choice.
  const second=insertCurve(typed('GR = ('),'GR = (',6,6,curves.options[1],curves).settings;
  assert.equal(second.text,'GR = (GR_2');assert.deepEqual(second.inputs.map(({name,source})=>[name,source]),[['GR_2','curve:2']]);
  assert.equal(new Set([...second.inputs,...second.results].map(({number})=>number)).size,2);
});
test('a line without its source waits and the others are calculated',()=>{
  const {lines,waiting}=run(typed('a = nothing\nb = a + 1\nc = GR'));
  assert.deepEqual(lines.map(({name})=>name),['c']);
  assert.deepEqual(waiting.map(({name,inputs})=>[name,inputs]),[['a',['nothing']],['b',['nothing']]]);
});
test('curves of the log keep their places, and a line without a result is empty',()=>{
  let settings=typed('a = GR\nb = (\nrho = RHOB');
  settings={...settings,results:settings.results.map(result=>result.name==='rho'?{...result,quantity:'bulk_density_kg_m3',unit:'g/cm³'}:result)};
  const made=calculatorLog('m','Mine',source,settings,run(settings)),at=name=>made.logs.curves.find(item=>item.name===name);
  for(const {position} of made.logs.curves)assert.equal(made.logs.curves[position-1].position,position);
  assert.ok(at('b').values.every(Number.isNaN));assert.equal(at('a').description,'a = GR');
  assert.equal(at('rho').unit,'g/cm3');assert.equal(made.quantities[at('rho').position],'bulk_density_kg_m3');
  assert.deepEqual(exportCurves(source,[{log:made,outdated:false}]).filter(({model})=>model).map(({curve})=>curve.name),['a','rho']);
  const tracks=calculatorChartSettings({kind:'tracks'},made,run(settings),key=>({log:source,position:Number(key.slice(6))})).get('tracks');
  assert.deepEqual(tracks.map(({curves:[item]})=>item.logId),['log-1','log-1','model:m:log','model:m:log']);
});
test('the table holds depths with a value and keeps its fields',()=>{
  const settings=typed('phi = (2.65 - RHOB) / 1.65'),table=calculatorTable('m','Mine',source,settings,run(settings),text=>text);
  assert.deepEqual(table.table.headers,['Depth [m]','RHOB [g/cm³]','phi']);
  assert.deepEqual(table.table.rows,[['100','2.32','0.2'],['102','2.65','0']]);
  const more=typed('x = GR\nphi = (2.65 - RHOB) / 1.65',settings),later=calculatorTable('m','Mine',source,more,run(more),text=>text);
  assert.equal(later.identity.fields[later.table.headers.indexOf('phi')],table.identity.fields[2]);
  // A mistake leaves the columns in place.
  const broken=typed('x = GR\nphi = (2.65 - RHOB',more),empty=calculatorTable('m','Mine',source,broken,run(broken),text=>text);
  assert.deepEqual(empty.identity.fields,later.identity.fields);assert.ok(empty.table.rows.every(row=>row.at(-1)===''));
});
test('circles are found through other calculations',()=>{
  const item=(id,...models)=>({id,kind:'calculator',calculator:{...typed(models.map((_,index)=>`r${index} = i${index}`).join('\n')),inputs:models.map((model,index)=>({name:'i'+index,number:index+1,source:modelKey(model,1),unit:''}))}});
  const items=[item('a','b'),item('b','c'),item('c','a'),item('d','a')];
  assert.deepEqual(findCircle(items,'a','a'),['a','b','c','a']);assert.equal(findCircle(items,'d','d'),undefined);
  assert.equal(keyModel('model:chart-1:12'),'chart-1');
  assert.deepEqual(dependentModels({items,last:{}},'a').map(({id})=>id),['c','d']);
  // An input whose name left the text depends on nothing.
  assert.deepEqual(dependentModels({items:[{...items[0],calculator:{...items[0].calculator,text:'r = 1'}}],last:{}},'b'),[]);
});
test('a project keeps the calculation as typed and refuses damaged references',()=>{
  const settings=typed('phi = (2.65 - RHOB\nb = GR'),copy=()=>JSON.parse(JSON.stringify(settings));
  assert.deepEqual(readCalculator(copy(),source),settings);
  const gone=copy();gone.inputs[0].source='model:chart-9:2';assert.deepEqual(readCalculator(gone,source),gone);
  for(const change of [item=>{item.inputs[0].source='curve:99';},item=>{item.inputs[0].source='file';},item=>{item.text=1;},item=>{item.last=0;},item=>{item.results[0].quantity='unknown';},item=>{item.results[1].number=item.results[0].number;},item=>{item.results[1].name=item.results[0].name;},item=>{item.last=1e9;}]){
    const broken=copy();change(broken);assert.throws(()=>readCalculator(broken,source),/damaged/);
  }
  assert.throws(()=>readCalculator(copy(),undefined),/damaged/);
});
test('a new source keeps the unit only when it fits',()=>{
  const input={name:'x',number:1,source:'',unit:'kg/m³'};
  assert.equal(chooseSource(input,curves.options[0]).unit,'kg/m³');assert.equal(chooseSource(input,curves.options[1]).unit,'gAPI');assert.equal(chooseSource(input,curves.options[3]).unit,'');
});
