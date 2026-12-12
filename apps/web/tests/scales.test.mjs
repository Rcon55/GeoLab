import {test} from 'node:test';import assert from 'node:assert/strict';
import {autoBounds,parseBounds,axisHistogram,marginalHistograms} from '../src/visualization/scales.ts';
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
