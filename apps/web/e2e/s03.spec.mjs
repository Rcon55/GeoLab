import { test, expect } from '@playwright/test';

test('table range, prepared revision, exact export and undo preserve original measurements', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/import');
  const source = page.locator('#local-import');
  const data = [
    'sample;pressure;sw',
    ...Array.from(
      { length: 125 },
      (_, i) => `S${i + 1};${i === 0 ? '1,5' : i === 1 ? '0,1234567890123' : i};20`,
    ),
  ].join('\n');
  await source
    .getByLabel('Local data file')
    .setInputFiles({ name: 's03.csv', mimeType: 'text/csv', buffer: Buffer.from(data) });
  await source.getByRole('button', { name: 'Measurement quantities and source units' }).click();
  for (const [field, quantity, unit] of [
    ['pressure', 'pressure_pa', 'bar'],
    ['sw', 'water_saturation_fraction', '%'],
  ]) {
    await source.getByLabel(field + ' quantity').selectOption(quantity);
    await source.getByLabel(field + ' source unit').selectOption(unit);
  }
  await source.getByRole('button', { name: 'Open in workspace' }).click();
  const dock = page.getByTestId('dock-workspace');
  await dock.getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  const table = dock.getByTestId('dock-panel-table').filter({ visible: true });
  await expect(table.getByText('125 / 125 rows')).toBeVisible();
  await table.getByLabel('Rows per page').selectOption('20');
  await expect(table.locator('tbody tr')).toHaveCount(20);
  const cell = table.locator('[data-cell="0:1"]');
  await cell.click();
  await table.getByRole('button', { name: 'Correct cells' }).click();
  const dialog = page.getByRole('dialog', { name: 'Correct cells' });
  await dialog.getByLabel('New value').fill('1,25');
  await dialog.getByLabel('Author').fill('Fixture');
  await dialog.getByLabel('Reason').fill('Synthetic correction');
  await dialog.getByRole('button', { name: 'Confirm correction' }).click();
  await expect(cell).toContainText('1,25');
  await table.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(cell).toHaveText('1,5');
  await table.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(cell).toContainText('1,25');
  await table.getByRole('button', { name: 'Inspect source record 1', exact: true }).click();
  const origin = page.getByRole('dialog', { name: 'Original source measurements' });
  await expect(origin.getByRole('cell', { name: '1,5', exact: true })).toBeVisible();
  await origin.getByRole('button', { name: 'Close', exact: true }).last().click();
  const preparedPlot=dock.getByTestId('dock-panel-crossplot').filter({visible:true});
  await dock.getByRole('tab',{name:/Crossplot 1/}).click();
  await preparedPlot.getByText(/Displayed pairs/).click();
  const firstPair=preparedPlot.getByRole('button',{name:/Select pair/}).first();
  await expect(firstPair).toContainText('1.25, 20');
  await preparedPlot.getByRole('button',{name:'Next page'}).click();
  const onNextPage=preparedPlot.getByRole('button',{name:'Inspect source measurements'}).first();
  await onNextPage.press('Enter');
  await expect(origin.getByRole('cell',{name:'51',exact:true}).first()).toBeVisible();
  // Blueprint moves focus into the dialog on the next frame; Escape only works from there.
  await expect(page.locator('.bp6-portal :focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await preparedPlot.getByRole('button',{name:'Previous page'}).click();
  await preparedPlot.getByLabel('Input revision').selectOption('original');
  await expect(firstPair).toContainText('1.5, 20');
  await dock.getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:'Crossplot',exact:true}).click();
  await preparedPlot.getByText(/Displayed pairs/).click();
  await expect(firstPair).toContainText('1.25, 20');
  await dock.getByRole('tab',{name:/Crossplot 1/}).click();
  await expect(firstPair).toContainText('1.5, 20');
  await dock.getByRole('tab',{name:/Table 2/}).click();
  await table.getByLabel('Input revision').selectOption('original');
  await expect(cell).toHaveText('1,5');
  await table.getByLabel('Input revision').selectOption('');
  await expect(cell).toContainText('1,25');
  await table.getByLabel('Decimals').selectOption('2');
  await table.locator('[data-cell="0:1"]').click();
  await table.locator('[data-cell="0:1"]').press('Shift+ArrowDown');
  await expect(table.locator('[data-range="true"]')).toHaveCount(2);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copied = text;
        },
      },
    });
  });
  await table.getByRole('button', { name: 'Copy range' }).click();
  await expect.poll(() => page.evaluate(() => window.__copied)).toBe('1,25\n0,12');
  await page.evaluate(() => {
    window.__savedPicker=window.showSaveFilePicker;
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined });
  });
  await table.getByRole('button', { name: 'Export table' }).click();
  const exportDialog = page.getByRole('dialog', { name: 'Export table' });
  const downloads = [];
  page.on('download', (d) => downloads.push(d));
  await exportDialog.getByRole('button', { name: 'Export table' }).click();
  await expect.poll(() => downloads.length).toBe(2);
  const csv = downloads.find((d) => d.suggestedFilename().endsWith('.csv'));
  const stream = await csv.createReadStream();
  let text = '';
  for await (const chunk of stream) text += chunk;
  expect(text.split('\n').filter(Boolean)).toHaveLength(126);
  expect(text).toContain('0,1234567890123');
  expect(text).toContain('1,5');
  await page.evaluate(()=>Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:window.__savedPicker}));
  await page.screenshot({ path: test.info().outputPath('s03-light-1440.png') });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await page.getByLabel('Language').selectOption('ru');
  await expect(table.getByRole('button', { name: 'Отменить', exact: true })).toBeEnabled();
  await page.screenshot({ path: test.info().outputPath('s03-dark-1280.png') });
  await page.getByLabel('Язык').selectOption('en');
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Import', exact: true })
    .click();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page
    .locator('#local-import')
    .getByRole('button', { name: 'Remove s03.csv', exact: true })
    .click();
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Workspace', exact: true })
    .click();
  await expect(table.locator('[data-cell="0:1"]')).toContainText('1,25');
});

test('file-backed shared table filters and streams an exact full export', async ({ page }) => {
  await page.goto('/import');
  const source = page.locator('#local-import');
  await source
    .getByLabel('Local data file')
    .setInputFiles({
      name: 'disk.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('sample;pressure\nA;1,5\nB;0\nC;0,1234567890123\nD;bad'),
    });
  await source.getByRole('button', { name: 'Measurement quantities and source units' }).click();
  await source.getByLabel('pressure quantity').selectOption('pressure_pa');
  await source.getByLabel('pressure source unit').selectOption('bar');
  await source.getByRole('button', { name: 'Open in workspace' }).click();
  await page.getByRole('button', { name: 'Create project from dataset' }).click({ timeout: 30000 });
  const dock = page.getByTestId('project-dock');
  await dock.getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  const table = page.getByTestId('project-panel-table');
  await expect(table.getByText('4 / 4 rows')).toBeVisible();
  await table.getByRole('columnheader', { name: 'pressure' }).getByRole('button').click();
  await expect(table.locator('tbody tr').first()).toContainText('B');
  await table.getByRole('button', { name: 'Filters', exact: true }).click();
  await table.getByRole('button', { name: 'Add filter' }).click();
  await table.getByLabel('Filter field').selectOption('1');
  await table.getByLabel('Operator').selectOption('gte');
  await table.getByLabel('Filter value domain').selectOption('normalized');
  await table.getByLabel('Number', { exact: true }).fill('100000');
  await table.getByRole('button', { name: 'Apply filters' }).click();
  await expect(table.getByText('1 / 4 rows')).toBeVisible();
  await page.evaluate(() =>
    Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, value: undefined }),
  );
  await table.getByRole('button', { name: 'Export table' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export table' });
  await dialog.getByLabel('Full source').check();
  const downloads = [];
  page.on('download', (d) => downloads.push(d));
  await dialog.getByRole('button', { name: 'Export table' }).click();
  await expect.poll(() => downloads.length, { timeout: 20000 }).toBe(2);
  const csv = downloads.find((d) => d.suggestedFilename().endsWith('.csv'));
  let text = '';
  for await (const chunk of await csv.createReadStream()) text += chunk;
  expect(text.split('\n').filter(Boolean)).toHaveLength(5);
  expect(text).toContain('0,1234567890123');
  expect(text).toContain('invalid');
  page.once('dialog', (d) => d.dismiss());
  await page.getByRole('button', { name: 'Export project' }).click();
  await expect(table.getByText('1 / 4 rows')).toBeVisible();
  await page.evaluate(() => {
    window.__exportAborted = false;
    Object.defineProperty(window, 'showSaveFilePicker', {
      configurable: true,
      value: async () => ({
        createWritable: async () => ({
          write: async () => {
            throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
          },
          abort: async () => {
            window.__exportAborted = true;
          },
          close: async () => {
            throw Error('Must not close after failure');
          },
        }),
      }),
    });
  });
  await table.getByRole('button', { name: 'Export table' }).click();
  await dialog.getByRole('button', { name: 'Export table' }).click();
  await expect(table.getByRole('alert')).toContainText('Synthetic quota failure');
  await expect.poll(() => page.evaluate(() => window.__exportAborted)).toBeTruthy();
  await expect(table.getByText('1 / 4 rows')).toBeVisible();
  await table.getByRole('button',{name:'Clear filters'}).click();
  await table.getByRole('button',{name:'Add filter'}).click();
  await table.getByLabel('Filter field').selectOption('0');
  await table.getByLabel('Operator').selectOption('category');
  await table.getByLabel('Category values, one per line').fill('B\nC');
  await table.getByRole('button',{name:'Apply filters'}).click();
  await expect(table.getByText('2 / 4 rows')).toBeVisible();
  await expect(table.locator('tbody tr').first().getByRole('cell',{name:'B',exact:true})).toBeVisible();
  await table.getByLabel('Operator').selectOption('exact');
  await table.getByRole('textbox',{name:'Text',exact:true}).fill('C');
  await table.getByRole('button',{name:'Apply filters'}).click();
  await expect(table.getByText('1 / 4 rows')).toBeVisible();
  await expect(table.getByRole('cell',{name:'C',exact:true})).toBeVisible();
  await table.getByLabel('Operator').selectOption('contains');
  await table.getByRole('textbox',{name:'Text',exact:true}).fill('D');
  await table.getByRole('button',{name:'Apply filters'}).click();
  await expect(table.getByRole('cell',{name:'D',exact:true})).toBeVisible();
});

test('related RCA and SCAL keep six selected steps after a correction and undo', async ({
  page,
},testInfo) => {
  const started=performance.now();
  const { readFileSync } = await import('node:fs');
  const fixture = JSON.parse(
    readFileSync(new URL('../../../tests/fixtures/s02_identity.json', import.meta.url), 'utf8'),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/import');
  const source = page.locator('#local-import'),
    nav = page.getByRole('navigation', { name: 'Modules' });
  const load = async (data, name) =>
    source
      .getByLabel('Local data file')
      .setInputFiles({
        name,
        mimeType: 'text/csv',
        buffer: Buffer.from([data.headers, ...data.rows].map((r) => r.join(';')).join('\n')),
      });
  await load({...fixture.rca,rows:[...fixture.rca.rows,
    ['W3','K-018','20','0,001'],['W4','K-019','20','1000'],['W5','K-020','20','0'],
  ]}, 'RCA.csv');
  await source.getByRole('button', { name: 'Measurement quantities and source units' }).click();
  await source.getByLabel('k quantity').selectOption('absolute_permeability_m2');
  await source.getByLabel('k source unit').selectOption('mD');
  await source.getByRole('button', { name: 'Open in workspace' }).click();
  await nav.getByRole('link', { name: 'Import', exact: true }).click();
  await load(fixture.scal, 'SCAL.csv');
  await source.getByRole('button', { name: 'Add to available data' }).click();
  await nav.getByRole('link', { name: 'Workspace', exact: true }).click();
  await page.getByRole('button', { name: 'Link tables', exact: true }).click();
  const relation = page.getByRole('dialog');
  await relation.getByLabel('Related table').selectOption({ label: 'SCAL.csv' });
  await relation.getByLabel('Left key field 1').selectOption('0');
  await relation.getByLabel('Right key field 1').selectOption('0');
  await relation.getByRole('button', { name: 'Add key field' }).click();
  await relation.getByLabel('Left key field 2').selectOption('1');
  await relation.getByLabel('Right key field 2').selectOption('1');
  await relation.getByRole('button', { name: 'Preview relationship' }).click();
  await relation.getByRole('button', { name: 'Confirm relationship' }).click();
  const dock = page.getByTestId('dock-workspace');
  await dock.getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Table', exact: true }).click();
  const rca = dock.getByTestId('dock-panel-table').filter({ visible: true });
  await rca.getByRole('checkbox', { name: 'Select source row 1', exact: true }).check();
  await rca.locator('[data-cell="0:3"]').click();
  await rca.getByRole('button', { name: 'Correct cells' }).click();
  const dialog = page.getByRole('dialog', { name: 'Correct cells' });
  await dialog.getByLabel('New value').fill('90');
  await dialog.getByLabel('Author').fill('Fixture');
  await dialog.getByLabel('Reason').fill('Synthetic');
  await dialog.getByRole('button', { name: 'Confirm correction' }).click();
  await expect(rca.locator('[data-cell="0:3"]')).toContainText('90');
  await dock.getByRole('button', { name: 'Add tab' }).click();
  await page.getByRole('menuitem', { name: 'Table · SCAL.csv', exact: true }).click();
  const scal = dock.getByTestId('dock-panel-table').filter({ visible: true });
  await expect(scal.locator('tbody tr[data-selected=true]')).toHaveCount(6);
  await dock.getByRole('tab', { name: 'Table 2', exact: true }).click();
  await rca.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(rca.locator('[data-cell="0:3"]')).toHaveText('80');
  await dock.getByRole('tab', { name: 'Table 3', exact: true }).click();
  await expect(scal.locator('tbody tr[data-selected=true]')).toHaveCount(6);
  await page.getByRole('button',{name:'Map experimental curves'}).click();
  const mapping=page.getByRole('dialog',{name:'Map experimental curves'});
  for(const [label,index] of [['Experiment field',2],['Branch field',3],['Cycle field',4],['Step ID field',5],['Acquisition index field',6],['Replicate field',7],['Conditions field',8],['Capillary pressure field',9],['Saturation field',10]])await mapping.getByLabel(label,{exact:true}).selectOption(String(index));
  await mapping.getByLabel('Pressure source unit').selectOption('kPa');
  await mapping.getByLabel('Saturation source unit').selectOption('%');
  await mapping.getByLabel('Measurement method').fill('porous_plate');
  await mapping.getByLabel('Measurement origin').selectOption('synthetic');
  await mapping.getByLabel('Saturation phase').selectOption('water');
  await mapping.getByLabel('Saturation basis').selectOption('total');
  await mapping.getByLabel('Pressure phase A').selectOption('gas');
  await mapping.getByLabel('Pressure phase B').selectOption('water');
  await mapping.getByLabel('Pressure convention').selectOption('nonwetting_minus_wetting');
  await mapping.getByRole('button',{name:'Apply curve mapping'}).click();
  await scal.locator('[data-cell="0:0"]').click();
  await expect(scal.getByRole('button',{name:'Correct cells'})).toBeDisabled();
  await scal.locator('[data-cell="0:9"]').click();
  await scal.getByRole('button',{name:'Correct cells'}).click();
  await dialog.getByLabel('New value').fill('11');
  await dialog.getByLabel('Author').fill('Fixture');
  await dialog.getByLabel('Reason').fill('Synthetic pressure correction');
  await dialog.getByRole('button',{name:'Confirm correction'}).click();
  await expect(scal.locator('[data-cell="0:9"]')).toContainText('11');
  await dock.getByRole('button',{name:'Add tab'}).click();
  await page.getByRole('menuitem',{name:'Curve plot · SCAL.csv',exact:true}).click();
  const curve=dock.getByTestId('dock-panel-curve').filter({visible:true});
  await expect(curve.getByTestId('linked-curve-count')).toContainText('6 visible linked steps');
  await curve.getByRole('button',{name:'Inspect source measurements'}).click();
  const origin=page.getByRole('dialog',{name:'Original source measurements'});
  await expect(origin.getByRole('cell',{name:'10',exact:true})).toBeVisible();
  await origin.getByRole('button',{name:'Close',exact:true}).last().click();
  await dock.getByRole('tab',{name:'Table 3',exact:true}).click();
  await scal.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(scal.locator('[data-cell="0:9"]')).toHaveText('10');
  await dock.getByRole('tab',{name:'Crossplot 1',exact:true}).click();
  const chart=dock.getByTestId('dock-panel-crossplot').filter({visible:true});
  const inspector=dock.getByRole('complementary',{name:'Chart settings'});
  await inspector.getByRole('button',{name:'Restore chart settings'}).click();
  await inspector.getByRole('button',{name:'Follow active chart'}).click();
  await inspector.getByRole('button',{name:'Pin chart settings'}).click();
  await inspector.getByLabel('Y column',{exact:true}).selectOption('3');
  await inspector.getByRole('checkbox',{name:/Log₁₀ Y/}).check();
  await expect(chart.locator('.chart-status')).toContainText('4 valid pairs; 1 excluded');
  await expect(chart.getByTestId('linked-plot-count')).toContainText('1 selected points visible');
  await chart.getByRole('button',{name:'Inspect source measurements'}).click();
  await expect(origin.getByRole('cell',{name:'80',exact:true})).toBeVisible();
  // Blueprint moves focus into the dialog on the next frame; Escape only works from there.
  await expect(page.locator('.bp6-portal :focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(origin).toBeHidden();
  await inspector.getByRole('button',{name:'Minimize chart settings'}).click();
  await page.evaluate(()=>{
    window.s04RcaExport='';
    window.showSaveFilePicker=async()=>({createWritable:async()=>({
      write:async data=>{window.s04RcaExport+=new TextDecoder().decode(data);},
      close:async()=>{},abort:async()=>{},
    })});
  });
  await chart.getByRole('button',{name:'Export crossplot pairs'}).click();
  await expect.poll(async()=>await page.evaluate(()=>window.s04RcaExport.trim().split('\n').length)).toBe(5);
  const exported=await page.evaluate(()=>window.s04RcaExport.trim().split('\n').slice(1).map(line=>JSON.parse(line)));
  expect(exported.map(pair=>pair.y)).toEqual([80,3.2,.001,1000]);
  expect(exported.every(pair=>pair.measurements.length===2&&!!pair.rowRef)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('s04-rca-scal.png')});
  console.log(JSON.stringify({scenario:'S04 RCA/SCAL',durationMs:Math.round(performance.now()-started),exportedPairs:exported.length,linkedSteps:6}));
});

test('100k file table export streams bounded chunks and abort preserves the previous copy',async({page})=>{
 const fixture=process.env.GEOLAB_S03_100K;test.skip(!fixture,'Generate fixture with generate_project_fixture.py --rows 100000');
 await page.goto('/workspace');await expect(page.getByRole('button',{name:'Open project'})).toBeEnabled({timeout:30000});await page.getByTestId('project-file-input').setInputFiles(fixture);const table=page.getByTestId('project-panel-table');await expect(table.getByText('100000 / 100000 rows')).toBeVisible({timeout:30000});
 await page.evaluate(()=>{window.__exportStats={bytes:0,max:0,lines:0,closed:false,aborted:false,fail:false};Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:async()=>{const directory=await navigator.storage.getDirectory();const handle=await directory.getFileHandle('s03-table.csv',{create:true});return {createWritable:async()=>{const writer=await handle.createWritable();let chunks=0;return {write:async(data)=>{chunks++;if(window.__exportStats.fail&&chunks>1)throw new DOMException('Synthetic quota failure','QuotaExceededError');window.__exportStats.bytes+=data.length;window.__exportStats.max=Math.max(window.__exportStats.max,data.length);for(const byte of data)if(byte===10)window.__exportStats.lines++;await writer.write(data);},close:async()=>{await writer.close();window.__exportStats.closed=true;},abort:async()=>{await writer.abort();window.__exportStats.aborted=true;}};}};}});});
 const start=Date.now();await table.getByRole('button',{name:'Export table'}).click();await page.getByRole('dialog').getByLabel('Full source').check();await page.getByRole('dialog').getByRole('button',{name:'Export table'}).click();await expect.poll(()=>page.evaluate(()=>window.__exportStats.closed),{timeout:60000}).toBeTruthy();const stats=await page.evaluate(()=>window.__exportStats);expect(stats.lines).toBe(100001);expect(stats.max).toBeLessThanOrEqual(8*1024*1024);console.log(JSON.stringify({mode:'100k table export',durationMs:Date.now()-start,...stats}));
 const before=await page.evaluate(async()=>(await (await (await navigator.storage.getDirectory()).getFileHandle('s03-table.csv')).getFile()).size);expect(before).toBe(stats.bytes);
 await page.evaluate(()=>{window.__exportStats.fail=true;window.__exportStats.aborted=false;});await table.getByRole('button',{name:'Export table'}).click();await page.getByRole('dialog').getByRole('button',{name:'Export table'}).click();await expect(table.getByRole('alert')).toContainText('Synthetic quota failure',{timeout:60000});await expect.poll(()=>page.evaluate(()=>window.__exportStats.aborted)).toBeTruthy();const after=await page.evaluate(async()=>(await (await (await navigator.storage.getDirectory()).getFileHandle('s03-table.csv')).getFile()).size);expect(after).toBe(before);
});
