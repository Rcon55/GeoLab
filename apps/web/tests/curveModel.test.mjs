import {test} from 'node:test';
import assert from 'node:assert/strict';
import {curveAxes,buildCurves,displayUnits,plotCurves} from '../src/curveModel.ts';
const base={dataset_id:'d',version:'1',sample_id:'a',experiment_id:'e',replicate_index:0,branch:'drainage',cycle_index:1,quality_flag:'unreviewed',method_code:'micp',origin:'calculated'};
const obs=(property_code,step_index,value,extra={})=>({...base,property_code,unit_code:property_code==='saturation'?'1':'Pa',phase:property_code==='saturation'?'gas':null,series_id:property_code,step_index,step_id:'t'+step_index,value,...extra});
function data(results){return {samples:[{sample_id:'a',well_id:'w'}],experiments:[{experiment_id:'e',sample_id:'a'}],results,conditions:[],fluids:[]};}
function run(results,acceptedOnly=false){const d=data(results),axes=curveAxes(d);return buildCurves(d,axes.find(a=>a.property==='saturation')?.key??'',axes.find(a=>a.property==='capillary_pressure')?.key??'',acceptedOnly);}
const pair=(i,x,y,extra={})=>[obs('saturation',i,x,extra),obs('capillary_pressure',i,y,extra)];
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
