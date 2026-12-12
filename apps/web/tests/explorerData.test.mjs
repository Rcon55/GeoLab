import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayTable,displayValue,matchingRecords,unitFactor,withCanonicalUnits} from '../src/explorerData.ts';

const table={
  headers:['well','depth','quality'],
  rows:[['A','1,5','good'],['B','2,5','good'],['C','2,0','good'],['A','2,0',' '],['B','','good']],
};
const filter=(column,operator,properties)=>({
  id:operator,column,operator,value:'',upper:'',categories:[],lowerClosed:true,upperClosed:false,...properties,
});

test('matches selected categories and half-open ranges using the source decimal convention',()=>{
  const categories=filter(0,'category',{categories:['A','B']});
  const lower=filter(1,'range',{value:'1,5',upper:'2,0'});
  const upper=filter(1,'range',{value:'2,0',upper:'2,5',upperClosed:true});
  assert.deepEqual(matchingRecords(table,',',[categories,lower]).map(r=>r.id),['1']);
  assert.deepEqual(matchingRecords(table,',',[categories,upper]).map(r=>r.id),['2','4']);
  assert.deepEqual(matchingRecords(table,',',[categories,upper,filter(2,'empty')]).map(r=>r.id),['4']);
  assert.throws(()=>matchingRecords(table,',',[{...lower,value:'2.0'}]),/valid numbers/);
});

test('canonical pressures display in different profiles without editing source values',()=>{
  const raw={headers:['p','label'],rows:[['1,01325','001'],['','002']]};
  const source=withCanonicalUnits({id:'demo',name:'demo',decimal:',',table:raw,units:{0:{quantity:'pressure_pa',unit:'bar'}}});
  assert.equal(source.canonical.get(0).get(raw.rows[0]),101325);
  assert.equal(displayValue(source,raw.rows[0],0,unitFactor('pressure_pa','atm')),'1');
  assert.equal(displayValue(source,raw.rows[1],0,unitFactor('pressure_pa','atm')),'');
  const view=displayTable(source,raw.rows,'us').table;
  assert.equal(view.headers[0],'p [psi]');
  assert.ok(Math.abs(Number(view.rows[0][0].replace(',','.'))-14.69595)<0.00001);
  assert.deepEqual(raw.rows,[['1,01325','001'],['','002']]);
  assert.equal(view.rows[0][1],'001');
  assert.equal(unitFactor('porosity_fraction','m'),undefined);
});
