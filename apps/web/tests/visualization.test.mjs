import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scatterPoints,selectedRowIds,groupPoints,selectedSeriesRows,selectRows} from '../src/visualization/model.ts';
test('log axes keep raw values and source row identity, excluding invalid pairs',()=>{
  const t={headers:['x','y'],rows:[['1','10'],['0','2'],['3','0'],['4','100'],['bad','1']]};
  const p=scatterPoints(t,0,1,'.',true,true);
  assert.deepEqual(p,[{x:1,y:10,rowId:0},{x:4,y:100,rowId:3}]);
  assert.deepEqual(selectedRowIds(p,[1,0,1,-1,2]),[3,0]);
});

test('group series preserve original row ids including missing groups and filtered rows',()=>{
  const table={headers:['x','y','facies'],rows:[['1','2','A'],['bad','3','A'],['4','5','B'],['6','7','A'],['8','9','']]};
  const p=scatterPoints(table,0,1,'.',false,false),s=groupPoints(p,table,2);
  assert.deepEqual(s.map(g=>[g.name,g.points.map(p=>p.rowId)]),[['Value: A',[0,3]],['Value: B',[2]],['(Missing)',[4]]]);
  const ids=selectedSeriesRows(s,[{seriesIndex:0,dataIndex:[1,1]},{seriesIndex:1,dataIndex:[0]},{seriesIndex:9,dataIndex:[0]}]);
  assert.deepEqual(ids,[2,3]);
  assert.deepEqual(selectRows(table,ids).rows,[table.rows[2],table.rows[3]]);
  assert.equal(selectRows(table,[]).rows.length,0);
  assert.equal(selectRows(table,null),table);
});
test('high-cardinality groups fail explicitly, not silently truncated',()=>{
  const table={headers:['x','y','group'],rows:Array.from({length:25},(_,i)=>['1','2',String(i)])};
  assert.throws(()=>groupPoints(scatterPoints(table,0,1,'.',false,false),table,2),/24 categories/);
});
