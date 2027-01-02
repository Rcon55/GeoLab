import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyRule,unitFactor} from '../src/explorerData.ts';
import {displayRule,headerInUnit,systemKey} from '../src/workspace/unitSystem.ts';

test('a unit system converts declared quantities only and names the unit in the header',()=>{
  const us=displayRule('us','pressure_pa','bar');
  assert.equal(us.unit,'psi');
  assert.ok(Math.abs(1.01325*us.rule.factor-14.69595)<0.00001);
  assert.equal(displayRule('source','pressure_pa','bar'),undefined);
  assert.equal(displayRule('metric','pressure_pa','bar'),undefined);
  assert.equal(displayRule('us'),undefined);
  assert.equal(headerInUnit('p','bar','psi'),'p [psi]');
  assert.equal(headerInUnit('p [bar] · core','bar','psi'),'p [psi] · core');
  assert.equal(unitFactor('porosity_fraction','m'),undefined);
  // An own unit is named by its symbol.
  assert.equal(headerInUnit('p [bar]','bar','kgf/cm² = 98066.5 Pa'),'p [kgf/cm²]');
  assert.equal(headerInUnit('p [kgf/cm²]','kgf/cm² = 98066.5 Pa','bar'),'p [bar]');
});

test('an own system goes from the quantity to its kind, then to the dimension, then leaves the source unit',()=>{
  const own='own:pressure:capillary_pressure_pa:a1',system={dimensions:{pressure:'kgf/cm² = 98066.5 Pa',temperature:'°F'},quantities:{capillary_pressure_pa:'psi'}};
  assert.equal(displayRule(system,'pressure_pa','bar').unit,'kgf/cm² = 98066.5 Pa');
  assert.ok(Math.abs(displayRule(system,'pressure_pa','bar').rule.factor-1.0197162129779)<1e-12);
  assert.equal(displayRule(system,'capillary_pressure_pa','Pa').unit,'psi');
  assert.equal(displayRule(system,own,'Pa').unit,'psi');
  assert.equal(displayRule(system,'porosity_fraction','%'),undefined);
  const heat=displayRule(system,'temperature_k','°C');
  assert.deepEqual([heat.unit,Math.round(applyRule(100,heat.rule)*1e9)/1e9],['°F',212]);
  assert.equal(systemKey(system),systemKey({quantities:system.quantities,dimensions:{temperature:'°F',pressure:'kgf/cm² = 98066.5 Pa'}}));
});
