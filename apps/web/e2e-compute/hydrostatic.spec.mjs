import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';

const fixture = JSON.parse(readFileSync(new URL('../../../tests/fixtures/hydrostatic_cases.json', import.meta.url), 'utf8'));

test('the real Chromium adapter agrees with the native hydrostatic fixture', async ({page}) => {
  const entries = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/pyodide.mjs')) entries.push(request.url());
  });
  await page.goto('/hydrostatic');
  const results = await page.evaluate(async cases => {
    const {calculateHydrostaticPressure} = await import('/src/adapters/compute/pyodide.ts');
    return Promise.all(cases.map(input => calculateHydrostaticPressure({
      heightM:Number(input.heightM), densityContrastKgM3:Number(input.densityContrastKgM3),
    })));
  }, fixture.cases);
  for (const [index, input] of fixture.cases.entries()) {
    const result = results[index];
    if (input.error) {
      expect(result, input.id).toEqual({status:'invalid-input', message:input.error});
    } else {
      expect(result.status, input.id).toBe('success');
      const tolerance = Math.max(fixture.absoluteTolerancePa, fixture.relativeTolerance * Math.abs(input.pressurePa));
      expect(Math.abs(result.pressurePa - input.pressurePa), input.id).toBeLessThanOrEqual(tolerance);
    }
  }
  expect(entries).toHaveLength(1);
});
