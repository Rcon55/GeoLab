import {test} from 'node:test';
import assert from 'node:assert/strict';
import {histogramDistribution, histogramSamples} from '../src/visualization/histogram.ts';

test('histogram compares the same quantity using shared geometric bins and group denominators',()=>{
 const table={headers:['group','value'],rows:[
  ['A','0'],['A','1'],['A','10'],['A','100'],['A',''],['A','1000'],
  ['B','1'],['B','100'],['C','5'],
 ]};
 const samples=histogramSamples(table,1,'.',{column:0,groups:['A','B']});
 const {series}=histogramDistribution(samples,'log',2,{min:1,max:100});
 assert.deepEqual(series.map(item=>item.bins),[
  [{lower:1,upper:10,count:1},{lower:10,upper:100,count:2}],
  [{lower:1,upper:10,count:1},{lower:10,upper:100,count:1}],
 ]);
 assert.deepEqual(series.map(item=>[item.count,item.missing,item.nonpositive,item.outside]),[[3,1,1,1],[2,0,0,0]]);
 assert.deepEqual(series.map(item=>item.cumulative),[[[10,100/3],[100,100]],[[10,50],[100,100]]]);
});

test('empty log groups have no cumulative curve and constant data create a usable bin range',()=>{
 const empty=histogramDistribution([{name:'A',values:[-1,0],missing:0}],'log',20,null);
 assert.equal(empty.series[0].nonpositive,2);
 assert.deepEqual(empty.series[0].cumulative,[]);
 const constant=histogramDistribution([{name:'A',values:[4,4],missing:0}],'linear',20,null);
 assert.ok(constant.bounds.min<4 && constant.bounds.max>4);
 assert.equal(constant.series[0].count,2);
});
