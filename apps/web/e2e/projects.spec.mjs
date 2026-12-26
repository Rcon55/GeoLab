import {copyFile, mkdtemp, readdir, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {chromium, expect, test} from '@playwright/test';

const nativeTestDriver = fileURLToPath(new URL('./project_interchange.py', import.meta.url));
const nativePython = process.env.GEOLAB_PROJECT_PYTHON;
const runFile = promisify(execFile);
const runNative = (...args) => runFile(nativePython, [nativeTestDriver, ...args]);

async function projectPage(page) {
  await page.goto('/workspace');
  await expect(page.getByRole('button', {name: 'Open project'})).toBeEnabled({timeout: 30000});
}

async function useLocalTestDestination(page) {
  await page.evaluate(() => {
    window.showSaveFilePicker = async () => (await navigator.storage.getDirectory())
      .getFileHandle('exported.geolab.duckdb', {create: true});
    const original = Blob.prototype.arrayBuffer;
    window.maxProjectChunk = 0;
    Blob.prototype.arrayBuffer = function () {
      window.maxProjectChunk = Math.max(window.maxProjectChunk, this.size);
      return original.call(this);
    };
  });
}

async function expectExport(page) {
  const area = page.locator('.project-area');
  await expect.poll(async () => {
    const error = await area.locator(':scope > [role=alert]').allTextContents();
    if (error.length) throw new Error(error.join('\n'));
    return area.locator(':scope > [role=status]').textContent();
  }, {timeout:60000}).toBe('Project exported.');
}

test('exchanges project files between Studio and the native Core adapter', async ({page, browser}) => {
  test.skip(!nativePython, 'Set GEOLAB_PROJECT_PYTHON to the locked Research Python interpreter.');
  const directory = await mkdtemp(join(tmpdir(), 'geolab-project-interchange-'));
  const nativePath = join(directory, 'native.geolab.duckdb');
  const publicPath = join(directory, 'public.geolab.duckdb');
  try {
    await runNative('create', nativePath, publicPath);
    await projectPage(page);
    await page.getByTestId('project-file-input').setInputFiles(nativePath);
    await page.getByText('Analytical field mappings', {exact:true}).click();
    const mappings = page.locator('.project-mappings');
    const applyMapping = mappings.getByRole('button', {name:'Apply field mapping'});
    // Rebuild the typed values in Studio before the native reader verifies the export.
    for (const [field, unit] of [['0', 'bar'], ['1', 'psi'], ['2', '%']]) {
      await mappings.getByLabel('Source field', {exact:true}).selectOption(field);
      await expect(mappings.getByLabel('Source unit', {exact:true})).toHaveValue(unit);
      await applyMapping.click();
      await expect(applyMapping).toBeEnabled();
    }
    const dock = page.getByTestId('project-dock');
    await expect(dock.getByRole('tab')).toHaveCount(0);
    await dock.getByRole('button', {name:'Add tab'}).click();
    await page.getByRole('menuitem', {name:'Table'}).click();
    const table = page.getByTestId('project-panel-table');
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(table.locator('tbody tr').first()).toHaveAttribute('data-row-id', '11');
    await table.getByLabel('Minimum').fill('100000');
    await table.getByRole('button', {name:'Apply settings'}).click();
    await expect(table.locator('tbody tr')).toHaveCount(1);
    await useLocalTestDestination(page);
    await page.getByRole('button', {name:'Export project'}).click();
    await expectExport(page);
    const studioPath = join(directory, 'studio.geolab.duckdb');
    const bytes = await page.evaluate(async () => {
      const directory = await navigator.storage.getDirectory();
      const file = await (await directory.getFileHandle('exported.geolab.duckdb')).getFile();
      return Array.from(new Uint8Array(await file.arrayBuffer()));
    });
    await writeFile(studioPath, Buffer.from(bytes));
    const copiedPath = join(directory, 'core-export.geolab.duckdb');
    await runNative('copy', studioPath, copiedPath);

    const fresh = await browser.newPage({locale:'en-US'});
    try {
      await projectPage(fresh);
      await fresh.getByTestId('project-file-input').setInputFiles(copiedPath);
      const restored = fresh.getByTestId('project-panel-table');
      await expect(restored.getByLabel('Minimum')).toHaveValue('100000');
      await expect(restored.locator('tbody tr')).toHaveCount(1);
      await expect(restored.locator('tbody tr').first()).toHaveAttribute('data-row-id', '11');
      await expect(restored.getByRole('cell', {name:'1,5', exact:true})).toBeVisible();
      const requested = [];
      fresh.on('request', request => requested.push(request.url()));
      await fresh.getByTestId('project-file-input').setInputFiles(publicPath);
      await expect(fresh.getByRole('button', {name:'Load pinned release'})).toBeEnabled();
      await expect(fresh.locator('.project-area')).toContainText('synthetic/capillary · 2026.1');
      await expect(restored).toBeVisible();
      expect(requested.filter(url => url.startsWith('http'))).toEqual([]);
    } finally {await fresh.close();}
  } finally {await rm(directory, {recursive:true, force:true});}
});

test('creates, maps, exports and restores a local project', async ({page, browser},testInfo) => {
  await page.goto('/import');
  const importer = page.locator('#local-import');
  await importer.getByLabel('Local data file').setInputFiles({
    name: 'synthetic.csv', mimeType: 'text/csv', buffer: Buffer.from('Sample;Pressure [bar]\nA;1,5\nB;0\nC;\nD;invalid'),
  });
  await importer.getByRole('button', {name: 'Add to available data', exact: true}).click();
  await page.getByRole('navigation', {name: 'Modules'}).getByRole('link', {name: 'Workspace'}).click();
  await expect(page.getByRole('button', {name: 'Create project from dataset'})).toBeEnabled({timeout: 30000});
  await page.getByRole('button', {name: 'Create project from dataset'}).click();
  const dock = page.getByTestId('project-dock');
  await expect(dock).toBeVisible();
  await page.getByText('Analytical field mappings', {exact: true}).click();
  const mappings = page.locator('.project-mappings');
  await mappings.getByLabel('Source field', {exact: true}).selectOption('1');
  await mappings.getByLabel('Quantity', {exact: true}).selectOption('pressure_pa');
  await mappings.getByLabel('Source unit', {exact: true}).selectOption('bar');
  await mappings.getByRole('button', {name: 'Apply field mapping'}).click();
  await expect(mappings.getByRole('button', {name: 'Apply field mapping'})).toBeEnabled();
  await dock.getByRole('button', {name: 'Add tab'}).click();
  await page.getByRole('menuitem', {name: 'Table'}).click();
  const panel = page.getByTestId('project-panel-table');
  await expect(panel.locator('tbody tr')).toHaveCount(4);
  await panel.getByLabel('Analysis field').selectOption('1');
  await panel.getByLabel('Minimum').fill('0');
  await panel.getByLabel('Maximum').fill('150000');
  await panel.getByRole('button', {name: 'Apply settings'}).click();
  await expect(panel.locator('tbody tr')).toHaveCount(2);
  await expect(panel.getByRole('cell', {name: '1,5', exact: true})).toBeVisible();
  await panel.getByRole('checkbox', {name: 'Select row 1'}).check();
  const separator = dock.getByRole('separator', {name: 'Resize workspace vertically'});
  await separator.press('ArrowDown');
  const height = await separator.getAttribute('aria-valuenow');
  await page.getByRole('button', {name: 'Switch to dark theme'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('navigation', {name: 'Modules'}).getByRole('link', {name: 'Import'}).click();
  await page.getByRole('navigation', {name: 'Modules'}).getByRole('link', {name: 'Workspace'}).click();
  await expect(panel.getByLabel('Minimum')).toHaveValue('0');
  await useLocalTestDestination(page);
  const requests = [];
  page.on('request', request => {if (request.url().startsWith('http')) requests.push(request.url());});
  await page.getByRole('button', {name: 'Export project'}).click();
  await expectExport(page);
  const bytes = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle('exported.geolab.duckdb');
    return Array.from(new Uint8Array(await (await handle.getFile()).arrayBuffer()));
  });
  const fresh = await browser.newPage({locale:'en-US'});
  try {
    await projectPage(fresh);
    const freshRequests = [];
    fresh.on('request', request => {if (request.url().startsWith('http')) freshRequests.push(request.url());});
    await fresh.getByTestId('project-file-input').setInputFiles({
      name: 'exported.geolab.duckdb', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes),
    });
    const restored = fresh.getByTestId('project-panel-table');
    await expect(restored.locator('tbody tr')).toHaveCount(2);
    await expect(restored.getByLabel('Analysis field').locator('option:checked')).toHaveText('Pressure [Pa]');
    await expect(restored.getByLabel('Minimum')).toHaveValue('0');
    await expect(restored.getByLabel('Maximum')).toHaveValue('150000');
    await expect(restored.getByRole('checkbox', {name: 'Select row 1'})).not.toBeChecked();
    await expect(fresh.getByTestId('project-dock').getByRole('separator')).toHaveAttribute('aria-valuenow', height);
    expect(requests).toEqual([]);
    expect(freshRequests).toEqual([]);
    await fresh.getByTestId('project-file-input').setInputFiles({
      name:'broken.geolab.duckdb', mimeType:'application/octet-stream', buffer:Buffer.from('broken'),
    });
    await expect(fresh.locator('.project-area > [role=alert]')).toBeVisible();
    await expect(restored.locator('tbody tr')).toHaveCount(2);
    const restoredDock = fresh.getByTestId('project-dock');
    const existingTabs = restoredDock.getByRole('tab');
    await expect(existingTabs).toHaveText(['Crossplot', 'Table']);
    await existingTabs.getByText('Crossplot', {exact:true}).click();
    const scatter=fresh.getByTestId('project-panel-crossplot');
    await scatter.getByLabel('X field').selectOption('1');
    await scatter.getByLabel('Y field').selectOption('1');
    await scatter.getByRole('button',{name:'Apply settings'}).click();
    const inspector=restoredDock.getByRole('complementary',{name:'Chart settings'});
    await inspector.getByRole('button',{name:'Restore chart settings'}).click();
    await inspector.getByRole('tab',{name:'Axes'}).click();
    const resize=inspector.getByRole('separator',{name:'Resize chart settings'});
    await resize.press('ArrowLeft');
    await expect(resize).toHaveAttribute('aria-valuenow','290');
    await inspector.getByRole('checkbox',{name:'X histogram'}).check();
    await expect.poll(async()=>{
      const alerts=await scatter.getByRole('alert').allTextContents();
      return alerts.length?alerts:await scatter.getByText('Marginal denominator 2').count();
    }).toBe(1);
    await inspector.getByRole('checkbox',{name:'X histogram'}).uncheck();
    await inspector.getByLabel('Y · Display unit').selectOption('kPa');
    await inspector.getByRole('tab',{name:'Links'}).click();
    const xLink=inspector.getByLabel('Link axis · Crossplot · X · Pressure [Pa]',{exact:true});
    await xLink.selectOption({label:'Crossplot · Y · Pressure [kPa]'});
    await inspector.getByRole('tab',{name:'Axes'}).click();
    await inspector.getByRole('textbox',{name:'X min',exact:true}).fill('1000');
    await inspector.getByRole('textbox',{name:'X max',exact:true}).fill('2000');
    await inspector.getByRole('button',{name:'Apply X',exact:true}).click();
    await expect(inspector.getByRole('textbox',{name:'Y min',exact:true})).toHaveValue('1');
    await expect(inspector.getByRole('textbox',{name:'Y max',exact:true})).toHaveValue('2');
    await fresh.screenshot({path:testInfo.outputPath('s04-linked-axes.png')});
    await inspector.getByRole('tab',{name:'Links'}).click();
    await xLink.selectOption('');
    await inspector.getByRole('tab',{name:'Axes'}).click();
    await inspector.getByRole('button',{name:'Auto both'}).click();
    await inspector.getByLabel('Y · Display unit').selectOption('Pa');
    await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
    await scatter.getByText('Measurement pairs',{exact:false}).click();
    await expect(scatter.locator('[data-pair="1:1"]')).toHaveCount(1);
    await scatter.locator('[data-pair="1:1"]').getByRole('button').press('Enter');
    const origin=fresh.getByRole('dialog',{name:'Original source measurements'});
    await expect(origin).toBeVisible();
    await expect(origin.getByRole('cell',{name:'1,5',exact:true})).toHaveCount(2);
    // Blueprint moves focus into the dialog on the next frame; Escape only works from there.
    await expect(fresh.locator('.bp6-portal :focus')).toHaveCount(1);
    await fresh.keyboard.press('Escape');
    await expect(origin).toBeHidden();
    await fresh.evaluate(()=>{
      window.pairExport='';
      window.showSaveFilePicker=async()=>({createWritable:async()=>({
        write:async data=>{window.pairExport+=new TextDecoder().decode(data);},
        close:async()=>{},abort:async()=>{window.pairExport='';},
      })});
    });
    await scatter.getByRole('button',{name:'Export crossplot pairs'}).click();
    await expect.poll(async()=>{
      const error=await scatter.getByRole('alert').allTextContents();
      return error.length?error:await fresh.evaluate(()=>window.pairExport.trim().split('\n').length);
    }).toBe(3);
    const exportedPairs=await fresh.evaluate(()=>window.pairExport.trim().split('\n').map(line=>JSON.parse(line)));
    expect(exportedPairs[0]).toMatchObject({type:'manifest',version:1,scope:'eligible-pairs'});
    expect(exportedPairs.slice(1)).toEqual(expect.arrayContaining([
      expect.objectContaining({type:'pair',x:150000,y:150000,rawX:'1,5',rawY:'1,5'}),
      expect.objectContaining({type:'pair',x:0,y:0,rawX:'0',rawY:'0'}),
    ]));
    await inspector.getByRole('button',{name:'Restore chart settings'}).click();
    await inspector.getByRole('checkbox',{name:'Log X',exact:true}).check();
    await fresh.evaluate(()=>{window.pairExport='';});
    await scatter.getByRole('button',{name:'Export crossplot pairs'}).click();
    await expect.poll(async()=>await fresh.evaluate(()=>window.pairExport.trim().split('\n').length)).toBe(2);
    const logPairs=await fresh.evaluate(()=>window.pairExport.trim().split('\n').map(line=>JSON.parse(line)));
    expect(logPairs).toEqual([
      expect.objectContaining({type:'manifest',x:expect.objectContaining({scale:'log'})}),
      expect.objectContaining({type:'pair',rawX:'1,5',rawY:'1,5'}),
    ]);
    await inspector.getByRole('checkbox',{name:'Log X',exact:true}).uncheck();
    await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
    await fresh.evaluate(()=>{
      window.pairExport='previous file';
      window.pairAbort=false;
      window.showSaveFilePicker=async()=>({createWritable:async()=>({
        write:()=>new Promise(resolve=>{window.releasePairWrite=resolve;}),
        close:async()=>{window.pairExport='overwritten';},
        abort:async()=>{window.pairAbort=true;},
      })});
    });
    await scatter.getByRole('button',{name:'Export crossplot pairs'}).click();
    await expect.poll(async()=>await fresh.evaluate(()=>typeof window.releasePairWrite)).toBe('function');
    await scatter.getByRole('button',{name:'Cancel export'}).click();
    await fresh.evaluate(()=>window.releasePairWrite());
    await expect.poll(async()=>await fresh.evaluate(()=>({aborted:window.pairAbort,contents:window.pairExport})))
      .toEqual({aborted:true,contents:'previous file'});
    const existingIds = await restoredDock.locator('[data-project-panel-id]').evaluateAll(
      tabs => tabs.map(tab => tab.dataset.projectPanelId));
    await restoredDock.getByRole('button', {name:'Add tab'}).click();
    await fresh.getByRole('menuitem', {name:'Table'}).click();
    await expect(restored.getByLabel('Minimum')).toHaveValue('');
    const tableTabs = restoredDock.getByRole('tab', {name:'Table'});
    const newId = await tableTabs.last().locator('[data-project-panel-id]').getAttribute('data-project-panel-id');
    expect(existingIds).not.toContain(newId);
    await tableTabs.first().click();
    await expect(restored.getByLabel('Minimum')).toHaveValue('0');
    await restoredDock.getByRole('button', {name:'Close Table'}).last().click();
    await restoredDock.getByRole('button', {name:'Close Table'}).click();
    await restoredDock.getByRole('button', {name:'Close Crossplot'}).click();
    await expect(existingTabs).toHaveCount(0);
    await expect(restoredDock.getByRole('button', {name:'Add tab'})).toBeVisible();
  } finally {await fresh.close();}
});

async function findExport(directory, size) {
  const files = await readdir(directory, {recursive: true, withFileTypes: true});
  for (const entry of files) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    if ((await stat(path)).size === size) return path;
  }
  throw new Error('The browser test destination did not contain the exported project.');
}

async function chromiumRss() {
  const status = new Map();
  await Promise.all((await readdir('/proc')).filter(name => /^\d+$/.test(name)).map(async pid => {
    try {
      const content = await readFile('/proc/' + pid + '/status', 'utf8');
      status.set(Number(pid), [Number(content.match(/^PPid:\s+(\d+)/m)?.[1]), Number(content.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0)]);
    } catch {}
  }));
  function isChild(pid) {
    while (pid > 1) {
      if (pid === process.pid) return true;
      pid = status.get(pid)?.[0] ?? 0;
    }
    return false;
  }
  return [...status].reduce((sum, [pid, [, rss]]) => sum + (pid !== process.pid && isChild(pid) ? rss : 0), 0);
}

test('round-trips the multi-GiB scientific project in desktop Chromium', async ({baseURL}) => {
  const path = process.env.GEOLAB_LARGE_PROJECT_FIXTURE;
  test.skip(!path, 'Set GEOLAB_LARGE_PROJECT_FIXTURE to a generated 3 GiB project.');
  test.setTimeout(180000);
  const size = (await stat(path)).size;
  expect(size).toBeGreaterThanOrEqual(3 * 2 ** 30);
  const directory = await mkdtemp(join(tmpdir(), 'geolab-project-browser-'));
  let peakRss = 0;
  const timer = setInterval(() => {void chromiumRss().then(rss => {peakRss = Math.max(peakRss, rss);}, () => {});}, 200);
  const profile = join(directory, 'export-profile');
  const expectedPairs = ['3:4', '1:2', '5:6', '14:15'];
  const metrics = {size, timingsMs: {}};
  const timed = async (name, work) => {
    const start = performance.now();
    await work();
    metrics.timingsMs[name] = Math.round(performance.now() - start);
  };
  async function inspect(page, restoring) {
    const dock = page.getByTestId('project-dock');
    const table = page.getByTestId('project-panel-table');
    if (restoring) await dock.getByRole('tab', {name: 'Table'}).click();
    await timed(restoring ? 'restoredPage' : 'firstPage', async () => {
      await expect(table.locator('tbody tr')).toHaveCount(50,{timeout:20000});
      await expect(table.getByRole('cell', {name: '1,5', exact: true})).toBeVisible();
    });
    await timed(restoring ? 'restoredFilter' : 'filter', async () => {
      if (!restoring) {
        await table.getByLabel('Minimum').fill('100000');
        await table.getByLabel('Maximum').fill('160000');
        await table.getByRole('button', {name: 'Apply settings'}).click();
      } else {
        await expect(table.getByLabel('Minimum')).toHaveValue('100000');
        await expect(table.getByLabel('Maximum')).toHaveValue('160000');
      }
      await expect(table.locator('tbody tr').first()).toHaveAttribute('data-row-id', '2');
    });
    await timed(restoring ? 'restoredHistogram' : 'histogram', async () => {
      await dock.getByRole('tab', {name: 'Histogram'}).click();
      await expect(page.getByTestId('project-histogram-count')).toHaveText('5500007');
    });
    for (const [name, kind] of [['Curve plot', 'curve'], ['Crossplot', 'crossplot']]) {
      await timed(restoring ? 'restored-' + kind : kind, async () => {
        await dock.getByRole('tab', {name}).click();
        const panel = page.getByTestId('project-panel-' + kind);
        await expect(panel.getByLabel('X method')).toHaveValue('M-A');
        await expect(panel.getByLabel('Y method')).toHaveValue('M-B');
        await expect(panel.getByLabel('Replicate pairing')).toHaveValue('same-label');
        // Disk-backed chart work is timed separately; allow slow local storage to complete.
        await expect(panel.getByRole('img', {name})).toBeVisible({timeout:20000});
        const pairs = panel.locator('[data-pair]');
        await expect(pairs).toHaveCount(4);
        expect(await pairs.evaluateAll(rows => rows.map(row => row.dataset.pair))).toEqual(expectedPairs);
        expect(await pairs.allTextContents()).toEqual([
          '3 → 4 · drainage · 1 · 0.4, 0', '1 → 2 · drainage · 2 · 0.35, 150000',
          '5 → 6 · drainage · 2 · 0.36, 160000', '14 → 15 · imbibition · 5 · 0.5, 50000',
        ]);
      });
    }
  }
  try {
    const initial = await chromium.launchPersistentContext(profile, {baseURL, locale:'en-US', viewport: {width: 1440, height: 900}});
    try {
      const page = initial.pages()[0];
      metrics.chromium = initial.browser()?.version();
      await projectPage(page);
      await useLocalTestDestination(page);
      await page.evaluate(() => {
        window.peakProjectOpfsBytes = 0;
        setInterval(async () => {
          const {usageDetails} = await navigator.storage.estimate();
          window.peakProjectOpfsBytes = Math.max(window.peakProjectOpfsBytes, usageDetails?.fileSystem ?? 0);
        }, 1000);
      });
      await timed('open', async () => {
        await page.getByTestId('project-file-input').setInputFiles(path);
        await expect(page.getByTestId('project-dock')).toBeVisible({timeout: 60000});
      });
      await inspect(page, false);
      await timed('export', async () => {
        await page.getByRole('button', {name: 'Export project'}).click();
        await expectExport(page);
      });
      metrics.exportedSize = await page.evaluate(async () => {
        const root = await navigator.storage.getDirectory();
        return (await (await root.getFileHandle('exported.geolab.duckdb')).getFile()).size;
      });
      metrics.opfsBytes = await page.evaluate(async () => (await navigator.storage.estimate()).usageDetails.fileSystem);
      metrics.peakOpfsBytes = Math.max(metrics.opfsBytes, await page.evaluate(() => window.peakProjectOpfsBytes));
      metrics.maxChunkBytes = await page.evaluate(() => window.maxProjectChunk);
      expect(metrics.maxChunkBytes).toBeLessThanOrEqual(8 * 1024 * 1024);
      await page.getByRole('button', {name: 'Close project'}).click();
      await expect(page.getByTestId('project-dock')).toHaveCount(0);
      await expect(page.getByText('Closing project…', {exact: true})).toHaveCount(0, {timeout:30000});
    } finally {await initial.close();}
    const exportedPath = join(directory, 'exported.geolab.duckdb');
    const studioExport = await findExport(join(profile, 'Default', 'File System'), metrics.exportedSize);
    if (nativePython) {
      const {stdout} = await runNative('copy', studioExport, exportedPath, '--large');
      metrics.native = JSON.parse(stdout);
    } else {
      await copyFile(studioExport, exportedPath);
    }
    const fresh = await chromium.launchPersistentContext(join(directory, 'fresh-profile'),
      {baseURL, locale:'en-US', viewport:{width:1440,height:900}});
    try {
      const page = fresh.pages()[0];
      await projectPage(page);
      await timed('reopen', async () => {
        await page.getByTestId('project-file-input').setInputFiles(exportedPath);
        await expect(page.getByTestId('project-panel-crossplot')).toBeVisible({timeout: 60000});
      });
      await inspect(page, true);
    } finally {await fresh.close();}
    console.log(JSON.stringify({...metrics, peakChromiumRssKiB: peakRss}, null, 2));
  } finally {
    clearInterval(timer);
    await rm(directory, {recursive: true, force: true});
  }
});
