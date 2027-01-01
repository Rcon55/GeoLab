import {expect, test} from '@playwright/test';
import {openCatalog, openObject} from './studio.mjs';

test.use({locale:'en-US', viewport:{width:1440, height:900}});

const runtimeBase = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
const runtimeAssets = ['pyodide.mjs', 'pyodide.asm.js', 'pyodide.asm.wasm', 'pyodide-lock.json', 'python_stdlib.zip'];
const lab = page => page.locator('#lab');
const calculate = page => lab(page).getByRole('button', {name:'Calculate in Python'});

async function openCalculator(page) {
  await page.goto('/hydrostatic');
  // The project engine loads from Studio itself. The checks below count only what the calculation requests.
  await expect(page.getByRole('button', {name:'Open project'})).toBeEnabled({timeout:30000});
}

test('shared Python hydrostatic model executes locally in Chromium and reuses the warm runtime', async ({page, baseURL}) => {
  const requests = [];
  const failedAssets = [];
  const studioOrigin = new URL(baseURL).origin;
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http')) {
      requests.push({url, method:request.method(), body:request.postData()});
    }
  });
  page.on('requestfailed', request => {
    if (request.url().startsWith(runtimeBase)) failedAssets.push(request.failure()?.errorText);
  });
  page.on('response', response => {
    if (response.url().startsWith(runtimeBase) && response.status() >= 400) {
      failedAssets.push(new URL(response.url()).pathname + ' HTTP ' + response.status());
    }
  });
  const releaseFirstAsset = Promise.withResolvers();
  await page.route(runtimeBase + 'pyodide.mjs', async route => {
    await releaseFirstAsset.promise;
    await route.continue();
  });
  await openCalculator(page);
  const height = lab(page).getByLabel('Height (m)');
  const contrast = lab(page).getByLabel('Water − hydrocarbon density (kg/m³)');
  const output = lab(page).locator('output');
  expect(requests.filter(request => request.url.origin !== studioOrigin)).toEqual([]);
  const requestStart = requests.length;
  try {
    await calculate(page).click();
    await expect(lab(page).getByRole('status')).toHaveText('Loading / calculating…');
    await expect(height).toBeDisabled();
    await expect(contrast).toBeDisabled();
  } finally {
    releaseFirstAsset.resolve();
  }
  const error = lab(page).getByRole('alert');
  await expect(output.or(error)).toBeVisible({timeout:70000});
  expect(await error.allTextContents(), 'Runtime asset failures: ' + failedAssets.join(', ')).toEqual([]);
  await expect(output).toContainText('19.6133 kPa (19,613.3 Pa)');
  const coldRequests = requests.slice(requestStart);
  expect(coldRequests.some(request => request.url.href === runtimeBase + 'pyodide.mjs')).toBe(true);
  for (const {url, method, body} of coldRequests) {
    expect(runtimeAssets.map(asset => runtimeBase + asset)).toContain(url.href);
    expect(method).toBe('GET');
    expect(body).toBeNull();
  }
  const warmStart = requests.length;
  await height.fill('100');
  await calculate(page).click();
  await expect(output).toContainText('196.133 kPa (196,133 Pa)');
  expect(requests).toHaveLength(warmStart);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', {name:'Switch to dark theme'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await openObject(page, 'Capillary Lab');
  await expect(output).toBeHidden();
  await openCatalog(page);
  await page.getByRole('button', {name:'Open: Hydrostatic pressure', exact:true}).click();
  await expect(height).toHaveValue('100');
  await expect(output).toBeVisible();
  const restoredStart = requests.length;

  await height.fill('1e308');
  await contrast.fill('1e308');
  await calculate(page).click();
  await expect(output).toHaveCount(0);
  await expect(lab(page).getByRole('alert')).toHaveText('Calculated pressure is not finite.');
  await page.getByRole('combobox', {name:'Language'}).selectOption('ru');
  await expect(lab(page).getByRole('alert')).toHaveText('Результат расчёта давления выходит за пределы числового диапазона.');
  await expect(lab(page).getByLabel('Высота (м)')).toBeVisible();
  await lab(page).getByLabel('Высота (м)').fill('0');
  await lab(page).getByRole('button', {name:'Рассчитать в Python'}).click();
  await expect(output).toContainText('0 kPa (0 Pa)');
  await expect(lab(page).getByRole('alert')).toHaveCount(0);
  expect(requests).toHaveLength(restoredStart);
});

for (const asset of ['pyodide.mjs', 'pyodide.asm.js', 'pyodide-lock.json']) {
  test('hydrostatic calculation retries after a failed ' + asset + ' request in the same page', async ({page}) => {
    let attempts = 0;
    await page.route(runtimeBase + '**', route => {
      if (new URL(route.request().url()).pathname.endsWith('/' + asset) && ++attempts === 1) {
        return route.abort('failed');
      }
      return route.continue();
    });
    await openCalculator(page);
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);
    await calculate(page).click();
    const error = lab(page).getByRole('alert');
    // Other runtime assets can still be loading from the CDN after the injected failure.
    await expect(error).toHaveText('The Python calculation could not run. Try again.', {timeout:30000});
    await expect(lab(page).locator('output')).toHaveCount(0);
    await calculate(page).click();
    await expect(lab(page).locator('output')).toContainText('19.6133 kPa', {timeout:70000});
    await expect(error).toHaveCount(0);
    expect(attempts).toBe(2);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
  });
}
