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
  assert.deepEqual(result.counts,{eligible:2,missing:1,invalid:1,nonpositive:2,physical:0,incompatible:0,ambiguous:0,outside:0});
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

import fixture from '../../../tests/fixtures/s04_crossplot.json' with {type:'json'};
import {strictScalarPair} from '../../../src/geolab/crossplot_query.ts';

test('shared acceptance fixture preserves large ordinals and separates release and replicate scopes',()=>{
  const source=localSourceRef('s04-fixture');
  const fields=fieldsFor(source,fixture.wide.headers);
  fields[1]={...fields[1],quantity:'porosity_fraction',unit:'%',analysisUnit:'fraction'};
  const schema={source,revision:'original',decimal:',',fields};
  const records=fixture.wide.rows.map((cells,index)=>({ordinal:fixture.wide.ordinals[index],cells}));
  const table={version:1,source,revision:'original',fields:fields.map(f=>f.ref),filters:[],sort:[],offset:0,limit:1};
  const x={field:fields[1].ref,domain:'normalized',scale:'linear'};
  const y={field:fields[2].ref,domain:'raw',scale:'log'};
  const result=queryCrossplot(schema,records,{version:1,table,x,y,displayLimit:2});
  assert.deepEqual(result.points.map(point=>[point.x,point.y]),fixture.wide.logValues);
  assert.deepEqual(result.counts,{eligible:2,missing:1,invalid:0,nonpositive:2,physical:0,incompatible:0,ambiguous:0,outside:0});
  assert.ok(fixture.wide.ordinals.every(value=>BigInt(value).toString()===value));
  const groups=Map.groupBy(fixture.structured.observations,row=>JSON.stringify(row.slice(1,5)));
  const pairs=[...groups.values()].flatMap(rows=>{
    const pair=strictScalarPair(rows.filter(row=>row[5]==='phi'),rows.filter(row=>row[5]==='k'));
    return pair.status==='eligible'?[pair.measurements.map(row=>row[0])]:[];
  });
  assert.deepEqual(pairs,fixture.structured.pairsByReplicate);
  for(const release of fixture.published){
    const status=release.samples.map(sample=>strictScalarPair(
      release.observations.filter(row=>row[0]===sample&&row[1]==='phi'),
      release.observations.filter(row=>row[0]===sample&&row[1]==='k'),
    ).status);
    assert.equal(status.filter(value=>value==='eligible').length,release.paired);
    assert.equal(status.filter(value=>value==='ambiguous').length,release.ambiguous);
    assert.equal(status.filter(value=>value==='missing').length,release.missing);
  }
});

test('v1 rejects incompatible queries and preserves original cells and excluded row links',()=>{
  const source=localSourceRef('wide'),fields=fieldsFor(source,fixture.wide.headers);
  fields[1]={...fields[1],quantity:'porosity_fraction',unit:'%',analysisUnit:'fraction'};
  const schema={source,revision:'correction-2',decimal:',',fields};
  const rows=fixture.wide.rows.map((cells,i)=>({ordinal:fixture.wide.ordinals[i],cells,original:['A','19',cells[2]]}));
  const table={version:1,source,revision:schema.revision,fields:fields.map(f=>f.ref),filters:[],sort:[],offset:0,limit:1};
  const x={field:fields[1].ref,domain:'raw',scale:'linear',unit:'fraction'};
  const y={field:fields[2].ref,domain:'raw',scale:'log'};
  const query={version:1,table,x,y,displayLimit:1};
  const result=queryCrossplot(schema,rows,query);
  assert.equal(result.points[0].x,.2);
  assert.equal(result.points[0].measurements[0].raw,'19');
  assert.equal(result.points[0].measurements[0].effective,'20');
  assert.equal(result.diagnostics.length,3);
  assert.match(result.diagnostics[0].rows[0],/9007199254740993/);
  assert.equal(queryCrossplot(schema,rows,{...query,y:{...y,bounds:{min:.001,max:10}}}).counts.outside,1);
  for(const patch of [{version:0},{displayLimit:5001},{x:{...x,unit:'Pa'}},{x:{...x,field:'missing'}},
    {x:{...x,scale:'pow'}},{pairing:{kind:'scalar'}},{y:{...y,bounds:{min:0,max:10}}}])
    assert.throws(()=>queryCrossplot(schema,rows,{...query,...patch}));
});
