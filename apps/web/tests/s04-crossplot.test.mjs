import assert from 'node:assert/strict';
import {test} from 'node:test';
import {localSourceRef} from '../../../src/geolab/identity.ts';
import {fieldsFor} from '../../../src/geolab/table_query.ts';
import {combineSelection,queryCrossplot} from '../../../src/geolab/crossplot_query.ts';

test('wide-pair diagnostics distinguish zero on log axes and retain measurement provenance',()=>{
  const source=localSourceRef('s04');
  const fields=fieldsFor(source,['phi','k']);
  fields[0]={...fields[0],quantity:'porosity_fraction',unit:'%',analysisUnit:'fraction'};
  const schema={source,revision:'original',decimal:',',fields};
  const records=['-1','0','0,001','1000','','bad'].map((k,i)=>({ordinal:String(i+11),cells:['20',k]}));
  const query={version:1,table:{version:1,source,revision:'original',fields:fields.map(f=>f.ref),filters:[],sort:[],offset:0,limit:1},x:{field:fields[0].ref,domain:'normalized',scale:'linear'},y:{field:fields[1].ref,domain:'raw',scale:'log'},displayLimit:1};
  const result=queryCrossplot(schema,records,query);
  assert.deepEqual(result.counts,{eligible:2,missing:1,invalid:1,nonpositive:2});
  assert.equal(result.points[0].x,.2);
  assert.equal(result.points[0].y,.001);
  assert.equal(result.points[0].measurements[0].raw,'20');
  assert.notEqual(result.points[0].measurements[0].measurement,result.points[0].measurements[1].measurement);
  assert.equal(result.limited,true);
  assert.throws(()=>queryCrossplot(schema,records,{...query,version:2}),/Invalid crossplot query/);
  assert.throws(()=>queryCrossplot(schema,records,{...query,y:{...query.y,domain:'normalized'}}),/Unknown analytical field unit/);
  assert.throws(()=>queryCrossplot(schema,records,{...query,table:{...query.table,revision:'removed'}}));
});

test('selection composition keeps stable references and removes duplicates',()=>{
  const added=combineSelection(['A','B'],['C','B'],'union');
  const intersected=combineSelection(added,['B','C'],'intersect');
  assert.deepEqual(combineSelection(intersected,['B'],'subtract'),['C']);
  assert.deepEqual(combineSelection(added,['C','C'],'replace'),['C']);
});
