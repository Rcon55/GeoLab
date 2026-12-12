import {test} from 'node:test';import assert from 'node:assert/strict';
import {autoBounds,parseBounds,axisHistogram,marginalHistograms,renderCoordinate,axisTickLabel,logTickLabel} from '../src/visualization/scales.ts';
test('auto range contains finite data and handles log and constant cases',()=>{
 for(const [v,s] of [[[1,2,3],'linear'],[[0,0],'linear'],[[-3,-3],'linear'],[[1e-18,1e-10],'log'],[[1,1],'log']]){
  const b=autoBounds(v,s);assert.ok(b.min<b.max);assert.ok(v.every(n=>n>=b.min&&n<=b.max));if(s==='log')assert.ok(b.min>0);
 }
 assert.deepEqual(autoBounds([0,-1,NaN],'log'),{min:1,max:10});
});
test('manual bounds reject invalid input, support SI scientific notation',()=>{
 assert.deepEqual(parseBounds('1e-18','1e-12','log'),{min:1e-18,max:1e-12});
 for(const v of [['0','1','log'],['1','1','linear'],['2','1','linear'],['','2','linear'],['Infinity','2','linear']])assert.throws(()=>parseBounds(...v));
});
test('linear and log bins cover exact viewport and count endpoints once',()=>{
 const h=axisHistogram([0,1,2,3,4,5],{min:0,max:4},'linear',4);assert.deepEqual(h.map(b=>b.count),[1,1,1,2]);
 const l=axisHistogram([1,10,100,1000,0],{min:1,max:1000},'log',3);assert.equal(l.length,3);assert.ok(Math.abs(l[0].upper-10)<1e-10);assert.equal(l.reduce((a,b)=>a+b.count,0),4);
 const m=marginalHistograms([[1,1],[2,10],[3,100],[4,1000]],{min:1,max:3},{min:1,max:100},'linear','log',3);assert.equal(m.count,3);assert.equal(m.x.reduce((a,b)=>a+b.count,0),3);assert.equal(m.y.reduce((a,b)=>a+b.count,0),3);
});

test('log coordinates preserve small SI values and original unit tick labels',()=>{
 const v=[1e-21,1e-18,1e-15,1e-14];
 assert.deepEqual(v.map(n=>renderCoordinate(n,'log')),[-21,-18,-15,-14]);
 assert.equal(logTickLabel(-21),'10⁻²¹');assert.equal(logTickLabel(-15),'10⁻¹⁵');assert.equal(logTickLabel(0),'1');
 const bounds=autoBounds(v,'log');assert.ok(renderCoordinate(bounds.min,'log')<-21);assert.ok(renderCoordinate(bounds.max,'log')>-14);
 const h=axisHistogram(v,bounds,'log',20);assert.equal(h.reduce((a,b)=>a+b.count,0),4);assert.ok(h.every(b=>renderCoordinate(b.upper,'log')>renderCoordinate(b.lower,'log')));
});

test('automatic bounds snap outward to readable values and preserve a nonnegative lower bound',()=>{
 assert.deepEqual(autoBounds([0,.1987],'linear'),{min:0,max:.25});
 assert.deepEqual(autoBounds([0,0],'linear'),{min:0,max:1});
 assert.deepEqual(autoBounds([1e-4,6.71e-4],'log'),{min:5e-5,max:.001});
 assert.deepEqual(autoBounds([1e-4,2.93],'log'),{min:1e-5,max:10});
 assert.equal(axisTickLabel(.0001),'10⁻⁴');
 assert.equal(axisTickLabel(.000125),'1.25 × 10⁻⁴');
 assert.equal(axisTickLabel(.123456789),'0.1235');
});
