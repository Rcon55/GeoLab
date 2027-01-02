import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultRelative,keepRelative,lastPoints,partOf,prepareRelative,readPart,readRelative as readRows,relativeChartSettings,relativeCharts,relativeTable,suggestRelative} from '../src/models/relativeModel.ts';
import {readRelative,readRelativeResult} from '../src/models/modelFile.ts';
import {sourceIdentity} from '../src/explorerData.ts';

const {cases}=JSON.parse(readFileSync(new URL('../../../tests/fixtures/relative_permeability_cases.json',import.meta.url),'utf8')),[{input,result},,byHand,letCase,letByHand,commonCase,commonLet]=cases,{rows}=input,t=text=>text;
/** The fixture as a table in percent. */
function core(){
  const table={headers:['Sample','Branch','Sw','krw','kro','Sor'],rows:rows.sample.map((name,i)=>[name,rows.branch[i],String(rows.saturation[i]*100),String(rows.kr1[i]),String(rows.kr2[i]),'25'])};
  const kr={quantity:'relative_permeability_fraction',unit:'fraction'},saturation={quantity:'water_saturation_fraction',unit:'%'};
  return {id:'core',name:'core.csv',kind:'local',local:{id:'core',name:'core.csv',decimal:'.',table,units:{2:saturation,3:kr,4:kr,5:saturation},identity:sourceIdentity('core',table,null,{})}};
}
const settings=(source,patch={})=>{const own=suggestRelative(source);return {...own,roles:{...own.roles,saturation:source.local.identity.fields[2]},pair:'water-oil',reference:'absolute',axis:1,ends:lastPoints,confirmed:true,...patch};};
const prepare=(source,patch,members)=>{const own=settings(source,patch);return prepareRelative(source,own,readRows(source,own,members));};
const stored=source=>keepRelative(prepare(source),settings(source),result);

test('columns are suggested by quantities and names, and Core gets fractions',()=>{
  const source=core(),own=suggestRelative(source),{fields}=source.local.identity;
  // Two columns hold a saturation, so none of them is taken.
  assert.deepEqual(own.roles,{sample:fields[0],branch:fields[1],saturation:'',kr1:fields[3],kr2:fields[4],experiment:''});
  assert.equal(suggestRelative(undefined).input,'typed');
  const prepared=prepare(source);
  assert.equal(prepared.problem,undefined);
  assert.deepEqual(prepared.input.rows.branch,rows.branch);
  assert.ok(prepared.input.rows.saturation.every((value,index)=>Math.abs(value-rows.saturation[index])<1e-12));
  assert.equal('s1r' in prepared.input.rows,false);
  assert.equal(prepare(source,{},new Set(source.local.identity.rows.slice(0,7))).input.rows.sample.length,7);
  const column=prepare(source,{ends:{...lastPoints,s2r:{from:fields[5],value:''}}}).input;
  assert.deepEqual([column.ends.s2r,column.rows.s2r[0]],[{from:'column'},.25]);
});

test('the page names the first thing that is missing',()=>{
  const source=core(),problem=patch=>prepare(source,patch).problem,ends=name=>value=>({ends:{...lastPoints,[name]:value}});
  assert.match(prepareRelative(undefined,settings(source),readRows(source,settings(source))).problem,/not loaded/);
  assert.match(problem({roles:suggestRelative(source).roles}),/Choose the columns/);
  assert.match(problem({pair:''}),/pair of phases/);
  assert.match(problem({axis:''}),/phase of the saturation/);
  assert.match(problem({reference:''}),/divided by/);
  assert.match(problem(ends('kr2')({from:'',value:''})),/where each end point/);
  assert.match(problem(ends('s1r')({from:'typed',value:'100'})),/residual saturation must/);
  assert.match(problem(ends('kr1')({from:'typed',value:'0'})),/positive number/);
  assert.match(problem({confirmed:false}),/Confirm/);
  // The end of a phase that is not in the data is not asked.
  assert.equal(problem({roles:{...settings(source).roles,kr2:''},...ends('kr2')({from:'',value:''})}),undefined);
  assert.notEqual(prepare(source).fingerprint,prepare(source,{weights:'linear'}).fingerprint);
});

test('a curve can be made from typed parameters',()=>{
  const ends=Object.fromEntries([['s1r','20'],['s2r','20'],['kr1','0,5'],['kr2','1']].map(([name,value])=>[name,{from:'',value}]));
  const own={...suggestRelative(undefined),pair:'water-gas',ends,n1:'2',n2:'3'},none=readRows({local:undefined,scientific:undefined},own),prepare=patch=>prepareRelative(undefined,{...own,...patch},none);
  assert.deepEqual(prepare({}).input,byHand.input);
  assert.match(prepare({n1:'0'}).problem,/exponents/);
  assert.match(prepare({ends:{...ends,s2r:{from:'',value:'80'}}}).problem,/less than 100/);
  const kept=keepRelative(prepare({}),own,byHand.result),{table,lines}=relativeTable('m','Model','curves',kept,t);
  assert.deepEqual(table.table.headers,['Phase','Water saturation [%]','Normalized saturation','Relative permeability']);
  assert.equal(new Set(table.identity.rows).size,table.table.rows.length);
  assert.deepEqual(lines.map(({x,y,series})=>[x,y,series]),[[1,3,'Water'],[1,3,'Gas']]);
  assert.deepEqual(readRelativeResult(JSON.parse(JSON.stringify(kept))),kept);
  assert.deepEqual(readRelative(JSON.parse(JSON.stringify(own))),own);
});

test('tables and lines keep their fields and share rows with the source',()=>{
  const source=core(),own=stored(source),all=relativeTable('m','Model','points',own,t),one=relativeTable('m','Model',partOf('points','A'),own,t);
  assert.deepEqual([all.table.table.rows.length,one.table.table.rows.length],[56,28]);
  assert.equal(all.table.identity.rows[0],source.local.identity.rows[result.points.find(point=>point.phase===1).row]);
  assert.deepEqual(one.lines.map(line=>line.name),['Water · A · drainage','Oil · A · drainage','Water · A · imbibition','Oil · A · imbibition','Exact match']);
  assert.notDeepEqual(one.lines[0].dash,one.lines[2].dash);
  const headers=all.table.table.headers,[line]=all.lines;
  assert.deepEqual([headers[line.x],headers[line.y]],['Water saturation [%]','Relative permeability']);
  const chart=relativeCharts(settings(source),'A')[1],kept=relativeChartSettings('m','water-oil',chart);
  assert.deepEqual(kept.get('axes'),{x:one.table.identity.fields[line.x],y:one.table.identity.fields[line.y],logX:false,logY:true});
  const parameters=relativeTable('m','Model','parameters',own,t).table.table;
  assert.equal(parameters.rows.length,8);
  assert.ok(Math.abs(Number(parameters.rows[0][parameters.headers.indexOf('Exponent n')])-result.curves[0].shape.n)<1e-5);
  assert.deepEqual(readPart(partOf('points','A:1@%')),{part:'points',sample:'A:1@%'});
  assert.equal(partOf('points','A:1').includes(':'),false);
});

test('a project file brings the model back, and a damaged one is refused',()=>{
  const source=core(),own=stored(source),again=value=>JSON.parse(JSON.stringify(value));
  assert.deepEqual(readRelativeResult(again(own)),again(own));
  assert.deepEqual(readRelative(again(settings(source))),settings(source));
  const damaged=change=>{const copy=again(own);change(copy);assert.throws(()=>readRelativeResult(copy),/damaged/);};
  damaged(copy=>copy.refs.pop());
  damaged(copy=>{copy.pair='';});
  damaged(copy=>{copy.result.points[0].curve=99;});
  damaged(copy=>{copy.result.curves[0].line[3]=[1];});
  damaged(copy=>{copy.result.curves[0].errors=null;});
  assert.throws(()=>readRelative({...settings(source),pair:'water'}),/damaged/);
  assert.throws(()=>readRelative({...settings(source),axis:3}),/damaged/);
});

test('a published release gives both phases, its branches and experiments',()=>{
  const scope={dataset_id:'d',version:'1',sample_id:'a',experiment_id:'e',replicate_index:0,quality_flag:'accepted',method_code:'steady_state',origin:'measured',unit_code:'1'};
  const values=['drainage','imbibition'].flatMap((branch,offset)=>[.1,.3,.5].flatMap((gas,index)=>[['saturation','gas',gas],['relative_permeability','gas',gas/(offset+1)],['relative_permeability','water',(1-gas)**2]].map(([property_code,phase,value])=>
    ({...scope,branch,property_code,phase,value,series_id:property_code+phase+branch,step_index:index,step_id:branch+index}))));
  const scientific={samples:[{dataset_id:'d',version:'1',sample_id:'a',original_sample_label:'Plug 1'}],experiments:[{dataset_id:'d',version:'1',sample_id:'a',experiment_id:'e',original_experiment_label:'SS'}],results:values,conditions:[],fluids:[]};
  const source={id:'p',name:'P',scientific},own=suggestRelative(source);
  assert.ok(own.roles.saturation&&own.roles.kr1&&own.roles.kr2&&own.roles.kr1!==own.roles.kr2);
  const {rows,refs}=readRows(source,own);
  assert.equal(refs.length,12);
  assert.deepEqual([...new Set(rows.branch)],['drainage','imbibition']);
  assert.deepEqual([...new Set(rows.experiment)],['SS']);
  assert.deepEqual(rows.sample[0],'Plug 1');
  // Every value stands in its own row with its saturation.
  assert.deepEqual(rows.saturation.map((gas,index)=>rows.kr1[index]??rows.kr2[index]).length,12);
  assert.ok(rows.saturation.every((gas,index)=>rows.kr1[index]===null||Math.abs(rows.kr1[index]-(1-gas)**2)<1e-12));
});

test('LET keeps its comparison with Corey, and files of the first version still open',()=>{
  const again=value=>JSON.parse(JSON.stringify(value)),{result}=letCase,chosen={...defaultRelative,equation:'let',pair:'water-oil',reference:'absolute'};
  const kept=keepRelative({fingerprint:'f',data:{rows:letCase.input.rows,refs:result.points.map(({row})=>'r'+row)}},chosen,result);
  assert.deepEqual(readRelativeResult(again(kept)),again(kept));
  const {table,lines}=relativeTable('m','Model',partOf('compare','S'),{...kept,refs:result.points.map(({row})=>'r'+row)},t);
  assert.equal(table.table.rows.length,16);
  assert.deepEqual(lines.map(line=>line.name),['LET · Water · S · drainage','LET · Oil · S · drainage','Corey · Water · S · drainage','Corey · Oil · S · drainage']);
  assert.equal(new Set(lines.map(line=>line.color)).size,4);
  const parameters=relativeTable('m','Model','parameters',kept,t).table,at=name=>parameters.table.headers.indexOf(name);
  assert.equal(Number(parameters.table.rows[0][at('L')]).toFixed(3),result.curves[0].shape.L.toFixed(3));
  assert.deepEqual(Object.keys(parameters.units).map(index=>parameters.table.headers[index]),['Residual saturation: water [%]','Residual saturation: oil [%]','End of the curve']);
  assert.ok(Number(parameters.table.rows[0][at('Probability of a chance gain')])<.05);
  assert.deepEqual(relativeCharts(chosen,'').map(chart=>chart.part),['points','points','compare','points','parameters','curves']);
  for(const change of [copy=>{copy.result.curves[0].rival=null;},copy=>{delete copy.result.curves[0].shape.E;},copy=>{copy.result.curves[1].rival.clear=1;}]){const copy=again(kept);change(copy);assert.throws(()=>readRelativeResult(copy),/damaged/);}
  // The first version saved neither parameters of LET nor the errors with the number of parameters.
  const source=core(),{shapes:_,...old}=settings(source);
  assert.deepEqual(readRelative(again(old)),settings(source));
  const first=again(stored(source));for(const curve of first.result.curves)for(const name of ['adjusted','loose','rival'])delete curve[name];
  assert.deepEqual(readRelativeResult(first),first);
});

test('LET from typed parameters asks for all six numbers',()=>{
  const ends=Object.fromEntries([['s1r','20'],['s2r','20'],['kr1','0,5'],['kr2','1']].map(([name,value])=>[name,{from:'',value}]));
  const own={...suggestRelative(undefined,'let'),pair:'water-gas',ends,shapes:{L1:'2',E1:'1',T1:'2',L2:'3',E2:'2',T2:''}},none=readRows({local:undefined,scientific:undefined},own);
  assert.match(prepareRelative(undefined,own,none).problem,/L, E and T/);
  assert.deepEqual(prepareRelative(undefined,{...own,shapes:{...own.shapes,T2:'1'}},none).input,letByHand.input);
});

test('a common curve is asked for on its own and puts all samples on one scale',()=>{
  const source=core(),own=settings(source,{common:true}),again=value=>JSON.parse(JSON.stringify(value)),prepared=prepareRelative(source,own,readRows(source,own));
  assert.equal(prepared.input.common,true);
  assert.equal('common' in prepare(source).input,false);
  assert.notEqual(prepared.fingerprint,prepare(source).fingerprint);
  const kept=keepRelative(prepared,own,commonCase.result),{table,lines}=relativeTable('m','Model','common',kept,t),{headers,rows}=table.table;
  assert.deepEqual(readRelativeResult(again(kept)),again(kept));
  assert.equal(rows.length,commonCase.result.points.filter(point=>point.fitted).length);
  const at=name=>headers.indexOf(name),scaled=rows.map(row=>Number(row[at('kr divided by the end of its curve')]));
  assert.ok(scaled.every(value=>value>0&&value<1.2));
  assert.deepEqual(lines.map(line=>line.name),['Common curve · Water · drainage','Common curve · Oil · drainage','Common curve · Water · imbibition','Common curve · Oil · imbibition','Exact match']);
  const without=relativeCharts(own,'A').map(chart=>chart.title),[curve,prediction]=relativeCharts(own,'A',true).filter(chart=>chart.part==='common');
  assert.equal(without.some(title=>title==='Common curve of the samples'),false);
  for(const [chart,line] of [[curve,lines[0]],[prediction,lines[4]]]){const axes=relativeChartSettings('m','water-oil',chart).get('axes');assert.deepEqual([axes.x,axes.y],[table.identity.fields[line.x],table.identity.fields[line.y]]);}
  for(const change of [copy=>{copy.result.common[0].held[0].errors=null;},copy=>{copy.result.common[1].phase=3;},copy=>{delete copy.result.points[0].predicted;},copy=>{copy.result.common[0].shape={};}]){const copy=again(kept);change(copy);assert.throws(()=>readRelativeResult(copy),/damaged/);}
  const {common:_,...old}=settings(source);
  assert.deepEqual(readRelative(again(old)),settings(source));
  const flexible={...kept,refs:commonLet.result.points.map(({row})=>'r'+row),result:commonLet.result};
  assert.deepEqual(readRelativeResult(again(flexible)),again(flexible));
});
