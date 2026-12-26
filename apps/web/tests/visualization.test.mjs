import {seriesDisplayNames} from '../src/visualization/seriesStyle.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scatterPoints,selectedRowIds,groupPoints,selectedSeriesRows,selectRows} from '../src/visualization/model.ts';
test('log axes keep raw values and source row identity, excluding invalid pairs',()=>{
  const t={headers:['x','y'],rows:[['1','10'],['0','2'],['3','0'],['4','100'],['bad','1']]};
  const p=scatterPoints(t,0,1,'.',true,true);
  assert.deepEqual(p,[{x:1,y:10,rowId:0},{x:4,y:100,rowId:3}]);
  assert.deepEqual(selectedRowIds(p,[1,0,1,-1,2]),[3,0]);
});

test('synthetic permeability zero and missing have distinct linear and log membership',()=>{
  const table={headers:['phi','k'],rows:[['12','-1'],['12','0'],['19','0,001'],['25','1000'],['25','']]};
  assert.deepEqual(scatterPoints(table,0,1,',',false,true).map(point=>point.rowId),[2,3]);
  assert.deepEqual(scatterPoints(table,0,1,',',false,false).map(point=>[point.rowId,point.y]),[[0,-1],[1,0],[2,.001],[3,1000]]);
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


test('style keys survive changes in group order and distinguish grouping columns',()=>{
  const table={headers:['x','y','facies','well'],rows:[['1','2','A','A'],['2','3','B','B']]};
  const points=scatterPoints(table,0,1,'.',false,false);
  const original=groupPoints(points,table,2);
  const filtered=groupPoints(points.slice(1),table,2);
  assert.equal(filtered[0].id,original[1].id);
  assert.notEqual(groupPoints(points,table,3)[0].id,original[0].id);
});

test('custom labels keep color values and give duplicate legend entries distinct names',()=>{
  const entries=[{id:'a',name:'A',colorLabel:'5 %'},{id:'b',name:'B',colorLabel:'5 %'},{id:'c',name:'A · 5 % (2)'}];
  const styles=new Map([['b',{label:' A '}]]);
  assert.deepEqual(seriesDisplayNames(entries,styles),['A · 5 %','A · 5 % (3)','A · 5 % (2)']);
});
