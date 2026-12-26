import {test} from 'node:test';
import assert from 'node:assert/strict';
import {curveAxes,buildCurves,displayUnits,plotCurves} from '../src/curveModel.ts';
const base={dataset_id:'d',version:'1',sample_id:'a',experiment_id:'e',replicate_index:0,branch:'drainage',cycle_index:1,quality_flag:'unreviewed',method_code:'micp',origin:'calculated'};
const obs=(property_code,step_index,value,extra={})=>({...base,property_code,unit_code:property_code==='saturation'?'1':'Pa',phase:property_code==='saturation'?'gas':null,series_id:property_code,step_index,step_id:'t'+step_index,value,...extra});
function data(results){return {samples:[{sample_id:'a',well_id:'w'}],experiments:[{experiment_id:'e',sample_id:'a'}],results,conditions:[],fluids:[]};}
function run(results,acceptedOnly=false){const d=data(results),axes=curveAxes(d);return buildCurves(d,axes.find(a=>a.property==='saturation')?.key??'',axes.find(a=>a.property==='capillary_pressure')?.key??'',acceptedOnly);}
const pair=(i,x,y,extra={})=>[obs('saturation',i,x,extra),obs('capillary_pressure',i,y,extra)];
test('S01 one experiment and two branches retain their individual three-step identities',()=>{
 const branchRows=['drainage','imbibition'].flatMap(branch=>[0,1,2].flatMap(index=>pair(index,1-index/10,index*1000,{branch})));
 const result=run(branchRows);
 assert.equal(result.curves.length,2);
 assert.deepEqual(result.curves.map(curve=>curve.points.map(point=>point.step)),[['t0','t1','t2'],['t0','t1','t2']]);
 assert.notEqual(result.curves[0].id,result.curves[1].id);
});
test('pairs exact step and preserves acquisition order, missing initial pressure and gaps',()=>{
 const r=run([obs('saturation',0,1),...pair(3,.7,10000),...pair(1,.9,1000)]);
 assert.equal(r.curves.length,1);assert.equal(r.unpaired,1);
 assert.deepEqual(r.curves[0].points.map(p=>p.index),[0,1,3]);
 const p=plotCurves(r.curves,displayUnits('1')[1],displayUnits('Pa')[2],false,true,'curve');
 assert.deepEqual(p.series[0].points,[[null,null],[90,.001],[null,null],[70,.01]]);
 assert.equal(p.plotted,2);
});
test('separate cycles and replicates and exclude mismatched condition steps',()=>{
 const rows=[...pair(0,1,1),...pair(1,.9,2),obs('saturation',2,.8,{effective_condition_set_id:'a'}),obs('capillary_pressure',2,3,{effective_condition_set_id:'b'}),...pair(3,.7,4,{branch:'imbibition'}),...pair(4,.8,2,{branch:'imbibition'}),...pair(0,1,1,{cycle_index:2,replicate_index:1}),...pair(1,.8,3,{cycle_index:2,replicate_index:1})];
 const r=run(rows);assert.equal(r.curves.length,3);assert.equal(r.conditionMismatch,1);
 assert.equal(run(rows,true).curves.length,0);
});
test('ambiguous series not joined and nonpositive log values break line',()=>{
 const r=run([...pair(0,1,0),...pair(1,.8,1),...pair(2,.7,2)]);
 const p=plotCurves(r.curves,displayUnits('1')[0],displayUnits('Pa')[0],false,true,'sample');
 assert.equal(p.excluded,1);assert.equal(p.plotted,2);assert.deepEqual(p.series[0].points[0],[null,null]);
 const a=run([...pair(0,1,1),...pair(1,.8,2),obs('saturation',1,.7,{series_id:'other'})]);
 assert.equal(a.ambiguous,1);assert.equal(a.curves.length,0);
});

test('does not pair complementary observations across datasets or release versions', () => {
 const result = run([
  ...pair(0, 1, 1000),
  ...pair(1, .9, 2000),
  obs('saturation', 2, .8),
  obs('capillary_pressure', 2, 3000, {version: '2'}),
  obs('capillary_pressure', 2, 4000, {dataset_id: 'other'}),
 ]);

 assert.equal(result.curves.length, 1);
 assert.equal(result.unpaired, 3);
 const [curve] = result.curves;
 assert.equal(curve.datasetId, 'd');
 assert.equal(curve.version, '1');
 assert.deepEqual(curve.points.map(point => [point.step, point.y?.value ?? null, point.reason]), [
  ['t0', 1000, null],
  ['t1', 2000, null],
  ['t2', null, 'missing axis value'],
 ]);
});

test('keeps quality exclusions and invalid values as gaps with a two-pair minimum', () => {
 const rows = [
  ...pair(0, 1, 0, {quality_flag: 'accepted'}),
  ...pair(1, .9, 5000),
  ...pair(2, .8, 6000, {quality_flag: 'suspect'}),
  ...pair(3, .7, null, {quality_flag: 'accepted'}),
 ];
 const result = run(rows);

 assert.equal(result.quality, 1);
 assert.equal(result.invalid, 1);
 assert.deepEqual(result.curves[0].points.map(point => point.reason), [
  null, null, 'quality excluded', 'invalid value',
 ]);
 const accepted = run(rows, true);
 assert.equal(accepted.curves.length, 0);
 assert.equal(accepted.quality, 2);
 assert.equal(accepted.invalid, 1);
});

test('converts display units without changing stored measurements or curve identity', () => {
 const rows = [
  ...pair(0, 1, 0),
  ...pair(1, .75, 2000),
 ];
 const original = structuredClone(rows);
 const input = data(rows);
 const axes = curveAxes(input);
 const saturation = axes.find(axis => axis.property === 'saturation');
 const pressure = axes.find(axis => axis.property === 'capillary_pressure');
 assert.match(saturation.label, /MICP reported saturation/);

 const forward = buildCurves(input, saturation.key, pressure.key);
 const swapped = buildCurves(input, pressure.key, saturation.key);
 assert.equal(forward.curves[0].id, swapped.curves[0].id);

 const percent = displayUnits('1').find(unit => unit.label === '%');
 const kilopascal = displayUnits('Pa').find(unit => unit.label === 'kPa');
 const linear = plotCurves(forward.curves, percent, kilopascal, false, false, 'curve');
 assert.deepEqual(linear.series[0].points, [[100, 0], [75, 2]]);
 const logarithmic = plotCurves(forward.curves, percent, kilopascal, false, true, 'curve');
 assert.deepEqual(logarithmic.series[0].points, [[null, null], [75, 2]]);
 assert.equal(logarithmic.excluded, 1);
 assert.deepEqual(rows, original);
});
