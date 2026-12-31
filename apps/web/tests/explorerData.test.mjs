import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unitFactor} from '../src/explorerData.ts';
import {displayFactor,headerInUnit} from '../src/workspace/unitSystem.ts';

test('a unit system converts declared quantities only and names the unit in the header',()=>{
  const us=displayFactor('us','pressure_pa','bar');
  assert.equal(us.unit,'psi');
  assert.ok(Math.abs(1.01325*us.factor-14.69595)<0.00001);
  assert.equal(displayFactor('source','pressure_pa','bar'),undefined);
  assert.equal(displayFactor('metric','pressure_pa','bar'),undefined);
  assert.equal(displayFactor('us'),undefined);
  assert.equal(headerInUnit('p','bar','psi'),'p [psi]');
  assert.equal(headerInUnit('p [bar] · core','bar','psi'),'p [psi] · core');
  assert.equal(unitFactor('porosity_fraction','m'),undefined);
});
