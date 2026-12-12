import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv,numberCell,summarize,pairs,prepareNumericSubset,subsetCsv,distribution,sheetTable} from '../src/data.ts';

test('CSV quoting, BOM, escaped quotes, multiline and trailing empty cell',()=>{
  const t=parseCsv('\uFEFFid;value;comment\r\nA;1,5;"a;""b""\nline"\r\nB;;\r\n',';');
  assert.deepEqual(t.rows,[['A','1,5','a;"b"\nline'],['B','','']]);
  assert.equal(numberCell('1,5',','),1.5);
  assert.equal(numberCell('1,234.5','.'),null);
  assert.equal(numberCell('1e-3','.'),0.001);
  assert.equal(numberCell('NaN','.'),null);
});
test('invalid CSV fails rather than truncating',()=>{
  for(const s of ['a;b\n1','a;a\n1;2','a;b\n"1;2','a;b\n"1"x;2','a;\n1;2'])assert.throws(()=>parseCsv(s,';'));
});
test('column statistics and positive log pairs',()=>{
  const t=parseCsv('a;b\n1;10\n2;0\n;bad\n3;100',';');
  assert.deepEqual(summarize(t,'.')[0],{name:'a',missing:1,numeric:3,nonnumeric:0,min:1,max:3,mean:2});
  assert.deepEqual(pairs(t,0,1,'.',true),[[1,1],[3,2]]);
});
test('local numeric mapping converts explicit units and keeps groups but drops identifiers',()=>{
  const t=parseCsv('secret_id;phi;k;location\nWell-X;25;100;secret\nWell-X;30;50;secret\nWell-Y;;10;secret',';');
  const m=[{key:'porosity_fraction',column:1,unit:'%'},{key:'absolute_permeability_m2',column:2,unit:'mD'}];
  const p=prepareNumericSubset(t,m,0,'.');
  assert.deepEqual(p.headers,['sample_id','porosity_fraction','absolute_permeability_m2']);
  assert.equal(p.rows[0][0],'sample-1');
  assert.equal(p.rows[1][0],'sample-1');
  assert.equal(p.rows[2][0],'sample-2');
  assert.equal(p.rows[0][1],'0.25');
  assert.ok(Math.abs(Number(p.rows[0][2])-9.869233e-14)<1e-25);
  assert.equal(p.rows[2][1],'');
  assert.doesNotMatch(subsetCsv(p),/Well|secret|location/);
  assert.throws(()=>prepareNumericSubset(t,[{...m[0],unit:'fraction'}],0,'.'));
  assert.throws(()=>prepareNumericSubset(t,[m[0],{...m[1],column:1}],0,'.'));
  assert.throws(()=>prepareNumericSubset(t,m,1,'.'));
});

test('sheet header selection and native Excel numeric values',()=>{
  const t=sheetTable([['title'],['phi','k'],[0.2,10],[null,20]],2);
  assert.deepEqual(t,{headers:['phi','k'],rows:[['0.2','10'],['','20']]});
  assert.throws(()=>sheetTable([['a','a'],[1,2]],1));
});
test('type 7 quantiles and histogram counts including upper endpoint',()=>{
  const t=parseCsv('a;b\n0;x\n1;x\n2;x\n3;x\n4;x',';');
  const d=distribution(t,0,'.',2);
  assert.equal(d.quantiles[2],2);
  assert.deepEqual(d.bins.map(b=>b.count),[2,3]);
  assert.equal(distribution(t,1,'.',10).count,0);
});
