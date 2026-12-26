// Run against a built Studio preview. Generate 100k file via e2e/generate_project_fixture.py --rows 100000.
import { chromium, expect } from '@playwright/test';
import { fieldsFor, queryTable } from '../../../src/geolab/table_query.ts';
import { localSourceRef, rowRef } from '../../../src/geolab/identity.ts';
import {
  prepareCorrection,
  initialHistory,
  effectivePatches,
} from '../../../src/geolab/corrections.ts';
import { createQuery } from '../src/workspace/tableAdapter.ts';
import { delimited } from '../src/workspace/tableExport.ts';
const p95 = (values) =>
  Math.round([...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] * 10) / 10;
const iterations = 30;
for (const size of [9, 10000, 100000]) {
  const source = localSourceRef('benchmark'),
    fields = fieldsFor(source, ['sample', 'pressure', 'sw']);
  fields[1] = { ...fields[1], quantity: 'pressure_pa', unit: 'bar', analysisUnit: 'Pa' };
  const schema = { source, revision: 'original', decimal: '.', fields },
    records = Array.from({ length: size }, (_, index) => ({
      ordinal: String(index + 1),
      ref: rowRef(source, String(index + 1)),
      cells: ['S' + index, String(index + 1), String(index % 100)],
    }));
  const filter = [],
    correction = [],
    copy = [];
  let heap = 0;
  for (let i = 0; i < iterations; i++) {
    const q = createQuery(
      schema,
      [
        {
          field: fields[1].ref,
          operator: 'gte',
          value: String((i % 2) + 1),
          upper: '',
          categories: [],
          lowerClosed: true,
          upperClosed: true,
        },
      ],
      [],
      0,
      50,
    );
    let start = performance.now();
    const result = queryTable(schema, records, q);
    filter.push(performance.now() - start);
    start = performance.now();
    const requests = records
      .slice(0, Math.min(1000, size))
      .map((r) => ({ row: r.ref, field: fields[1].ref, value: '2' }));
    const history = prepareCorrection(
      schema,
      records,
      initialHistory(),
      requests,
      new Set(),
      'benchmark',
      'Synthetic',
      'r' + i,
      '2026-12-22',
    );
    if (effectivePatches(history).size !== requests.length) throw Error('Wrong correction count');
    correction.push(performance.now() - start);
    start = performance.now();
    result.rows
      .map((row) =>
        delimited(
          row.cells.map((c) => c.raw),
          '\t',
        ),
      )
      .join('\n');
    copy.push(performance.now() - start);
    heap = Math.max(heap, process.memoryUsage().heapUsed);
  }
  console.log(
    JSON.stringify({
      mode: 'model',
      size,
      p95: { filter: p95(filter), correction: p95(correction), copy: p95(copy) },
      heapMiB: Math.round(heap / 2 ** 20),
    }),
  );
}
if (!process.env.GEOLAB_S03_100K) process.exit(0);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US' }),
    cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto((process.env.GEOLAB_BENCHMARK_URL ?? 'http://127.0.0.1:4173') + '/workspace');
  await expect(page.getByRole('button', { name: 'Open project' })).toBeEnabled({ timeout: 30000 });
  await page.getByTestId('project-file-input').setInputFiles(process.env.GEOLAB_S03_100K);
  const dock = page.getByTestId('project-dock'),
    table = page.getByTestId('project-panel-table');
  await expect(table.getByText('100000 / 100000 rows')).toBeVisible({ timeout: 30000 });
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    }),
  );
  const filter = [],
    highlight = [],
    scroll = [],
    copy = [];
  let heap = 0;
  for (let i = 0; i < iterations; i++) {
    await table.getByLabel('Minimum').fill(String(i % 2 ? 0 : 100000));
    let start = performance.now();
    await table.getByRole('button', { name: 'Apply settings' }).click();
    await expect(table.getByText(`${i % 2 ? 99992 : 98990} / 100000 rows`)).toBeVisible();
    await expect(table.locator('tbody tr').first()).toHaveAttribute('data-row-id', '2');
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    filter.push(performance.now() - start);
    const checkbox = table.locator('tbody tr').first().getByRole('checkbox');
    start = performance.now();
    await checkbox.setChecked(!(await checkbox.isChecked()));
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    highlight.push(performance.now() - start);
    const next = table.getByRole('button', { name: 'Next', exact: true });
    start = performance.now();
    await next.click();
    await expect(table.getByText(/Page 2 \/ /)).toBeVisible();
    await expect(table.locator('tbody tr').first()).not.toHaveAttribute('data-row-id', '2');
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    scroll.push(performance.now() - start);
    await table.locator('[data-cell="0:0"]').click();
    await table.locator('[data-cell="0:0"]').press('Shift+ArrowRight');
    start = performance.now();
    await table.getByRole('button', { name: 'Copy range' }).click();
    copy.push(performance.now() - start);
    const { metrics } = await cdp.send('Performance.getMetrics');
    heap = Math.max(heap, metrics.find((x) => x.name === 'JSHeapUsedSize').value);
  }
  console.log(
    JSON.stringify({
      mode: 'browser file four tabs',
      size: 100000,
      p95: { filter: p95(filter), highlight: p95(highlight), page: p95(scroll), copy: p95(copy) },
      heapMiB: Math.round(heap / 2 ** 20),
    }),
  );
} finally {
  await browser.close();
}
