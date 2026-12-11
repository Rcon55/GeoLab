import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scatterPoints,selectedRowIds} from '../src/visualization/model.ts';
test('log axes keep raw values and source row identity, excluding invalid pairs',()=>{
  const t={headers:['x','y'],rows:[['1','10'],['0','2'],['3','0'],['4','100'],['bad','1']]};
  const p=scatterPoints(t,0,1,'.',true,true);
  assert.deepEqual(p,[{x:1,y:10,rowId:0},{x:4,y:100,rowId:3}]);
  assert.deepEqual(selectedRowIds(p,[1,0,1,-1,2]),[3,0]);
});
