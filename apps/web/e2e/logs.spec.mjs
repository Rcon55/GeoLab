import {expect, test} from '@playwright/test';
import {object, objectAction, openedObject, openImport, openObject, openSettings, reopenSession, screenObject, sessionDock} from './studio.mjs';

/** Synthetic well: 4001 depths every 0.1 m from 1000 to 1400 m. */
const rows = Array.from({length: 4001}, (_, i) => {
  const depth = (1000 + i / 10).toFixed(1), bad = i > 2000 && i < 2200;
  return [depth, (60 + 40 * Math.sin(i / 90)).toFixed(3), i === 1234 ? '9.000' : (2.4 + .1 * Math.sin(i / 50)).toFixed(4),
    (18 + 6 * Math.cos(i / 50)).toFixed(3), bad ? '-999.25' : (10 ** (1 + Math.sin(i / 200))).toFixed(4), '7'].join(' ');
});
const las = (well, data = rows) => ['~Version', 'VERS. 2.0 : version', 'WRAP. NO : one line', '~Well', 'NULL. -999.25 : null', `WELL. ${well} : well`,
  '~Curve', 'DEPT.M : Measured depth', 'GR.GAPI : Gamma ray', 'RHOB.G/CC : Bulk density', 'NPHI.PU : Neutron', 'RT.OHMM : Resistivity', 'FLAG.weird : Flag', '~A', ...data].join('\n');
const file = (name, text) => ({name, mimeType: 'application/octet-stream', buffer: Buffer.from(text)});
const importer = page => page.locator('#local-import');
const chosen = page => importer(page).locator('input[type=file]');
const review = page => page.getByTestId('las-import');
const tracks = page => sessionDock(page).getByTestId('dock-panel-tracks').filter({visible: true});
const plot = page => tracks(page).getByRole('application');
async function openWell(page, name = 'well.las', text = las('Synthetic 1')) {
  await page.goto('/import');
  await chosen(page).setInputFiles(file(name, text));
  await review(page).getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(plot(page)).toBeVisible();
}
/** Three core points, then one of another well. Permeability of the third is missing. */
const core = 'Sample;Well;Depth (m);Porosity;Permeability\nA;S-1;1100;12;5\nB;S-1;1200;18;50\nC;S-1;1300;22;\nD;S-2;1200;30;900';
async function addCore(page) {
  await openImport(page);
  const source = importer(page);
  await chosen(page).setInputFiles(file('core.csv', core));
  for (const [name, quantity, unit] of [['Depth (m)', 'depth_m', 'm'], ['Porosity', 'porosity_fraction', '%'], ['Permeability', 'absolute_permeability_m2', 'mD']]) {
    await source.getByLabel(name + ' quantity').selectOption(quantity);
    await source.getByLabel(name + ' source unit').selectOption(unit);
  }
  await source.getByRole('button', {name: 'Confirm and build chart'}).click();
  await expect(sessionDock(page).getByTestId('dock-panel-crossplot')).toBeVisible();
}
async function linkCore(page) {
  await tracks(page).getByRole('button', {name: 'Show core'}).click();
  const form = tracks(page).getByRole('form', {name: 'Core of this well'});
  await expect(form).toContainText('Well in the log file: Synthetic 1');
  await expect(form.getByRole('button', {name: 'Confirm and show core'})).toBeDisabled();
  await form.getByLabel('Well in the core dataset').selectOption('S-1');
  await form.getByRole('button', {name: 'Confirm and show core'}).click();
}

test('a LAS file is reviewed, opened as a well and leaves nothing behind when cancelled', async ({page, baseURL}) => {
  const requests = [];
  page.on('request', request => {if (!request.url().startsWith(baseURL) && !/^(blob|data):/.test(request.url())) requests.push(request.url());});
  await page.goto('/import');
  await chosen(page).setInputFiles(file('well.las', las('Synthetic 1')));
  const draft = review(page);
  await expect(draft).toContainText('Synthetic 1 · 1,000–1,400 m, 4,001 depths, 5 curves');
  const line = name => draft.getByRole('row').filter({has: page.getByRole('rowheader', {name, exact: true})});
  await expect(line('GR').getByRole('combobox')).toHaveValue('gamma_ray_gapi');
  await expect(line('RT')).toContainText('3,802');
  await expect(line('FLAG')).toContainText('Unit not recognized');
  await draft.getByRole('button', {name: 'Cancel'}).click();
  await expect(object(page, 'Synthetic 1')).toHaveCount(0);

  await chosen(page).setInputFiles(file('well.las', las('Synthetic 1')));
  await draft.getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(openedObject(page)).toHaveAccessibleName('Depth tracks 1');
  await expect(plot(page)).toBeVisible();
  await openImport(page);
  const available = page.locator('.explorer-block').filter({hasText: 'Available datasets'});
  await expect(available).toContainText('Well logs');
  page.once('dialog', dialog => void dialog.accept());
  await available.getByRole('button', {name: 'Remove Synthetic 1'}).click();
  await expect(object(page, 'Synthetic 1')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('a damaged LAS file names the line and adds nothing', async ({page}) => {
  await page.goto('/import');
  await chosen(page).setInputFiles(file('bad.las', las('Bad', ['1 2 3 4 5 6', '2 2 3 x 5 6'])));
  await expect(review(page).getByRole('alert')).toHaveText('Line 16: A data value is not a number.');
  await expect(review(page).getByRole('button', {name: 'Add and open the logs'})).toHaveCount(0);
  await review(page).getByRole('button', {name: 'Close'}).click();
  await expect(importer(page).getByText('Drop a CSV, TSV, Excel or LAS file here')).toBeVisible();
});

test('tracks keep peaks, read samples and move by mouse, keys and fields', async ({page}, info) => {
  await page.setViewportSize({width: 1440, height: 900});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openWell(page);
  const panel = tracks(page), from = panel.getByLabel('From, m'), to = panel.getByLabel('To, m');
  await expect(panel.getByRole('group', {name: /^Track/})).toHaveCount(3);
  await expect(panel.getByRole('group', {name: 'Track 3'})).toContainText('1 outside the scale');
  await expect(panel).toContainText('Each pixel shows the lowest and highest sample');
  await page.screenshot({path: info.outputPath('tracks.png')});

  await from.fill('1123');
  await to.fill('1124');
  await to.press('Enter');
  await expect(panel).toContainText('Every sample is drawn.');
  const box = await plot(page).boundingBox();
  // 1123.4 m is the peak of the density curve.
  await page.mouse.move(box.x + 200, box.y + 8 + (box.height - 16) * .4);
  await expect(panel.getByTestId('track-cursor')).toHaveText(/^1,123\.(39|40|41)$/);
  await expect(panel.getByRole('group', {name: 'Track 3'})).toContainText('9 @ 1,123.4');

  await panel.getByRole('button', {name: 'Whole well'}).click();
  await expect(from).toHaveValue('1000');
  await page.mouse.move(box.x + 200, box.y + 8 + (box.height - 16) * .25);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 8 + (box.height - 16) * .5, {steps: 5});
  await page.mouse.up();
  expect(Number(await from.inputValue())).toBeCloseTo(1100, -1);
  expect(Number(await to.inputValue())).toBeCloseTo(1200, -1);
  const before = Number(await from.inputValue());
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => Number(await from.inputValue())).toBeGreaterThan(before);
  await plot(page).focus();
  await page.keyboard.press('Home');
  await expect(to).toHaveValue('1400');
  await page.keyboard.press('+');
  await expect(to).not.toHaveValue('1400');
  await page.keyboard.press('PageDown');
  await expect(to).toHaveValue('1400');
  const cursor = await panel.getByTestId('track-cursor').textContent();
  await page.keyboard.press('ArrowUp');
  await expect(panel.getByTestId('track-cursor')).not.toHaveText(cursor);
  expect(errors).toEqual([]);
});

test('track settings change unit, scale and contents', async ({page}) => {
  await openWell(page);
  const panel = tracks(page), settings = await openSettings(panel);
  // The settings inside the tab repeat the names of the tracks.
  const heading = name => panel.locator('.track-headings').getByRole('group', {name});
  await settings.getByLabel('Unit: RHOB').selectOption('kg/m³');
  await expect(settings.getByLabel('Left edge: RHOB')).toHaveValue('1950');
  await expect(heading('Track 3')).toContainText('kg/m³');
  await settings.getByLabel('Left edge: RT').fill('0');
  await expect(settings.getByRole('alert')).toHaveText('A logarithmic scale needs two different positive numbers.');
  await settings.getByLabel('Left edge: RT').fill('1');
  await expect(settings.getByRole('alert')).toHaveCount(0);
  await settings.getByRole('button', {name: 'Add track'}).click();
  await expect(heading('Track 4')).toContainText('Empty track');
  await settings.getByLabel('Add to track 4').selectOption({label: 'FLAG [weird]'});
  await expect(heading('Track 4')).toContainText('FLAG');
  await settings.getByRole('button', {name: 'Remove track'}).first().click();
  await expect(heading(/^Track/)).toHaveCount(3);

  // Language and theme keep the interval and the tracks.
  await panel.getByLabel('From, m').fill('1100');
  await panel.getByRole('button', {name: 'Show interval'}).click();
  await page.getByLabel('Language').selectOption('ru');
  await expect(panel.getByLabel('От, м')).toHaveValue('1100');
  await expect(heading('Трек 3')).toContainText('FLAG');
  await expect(panel).not.toContainText('Drag to');
});

test('core joins only after confirmation and shares its selection with a crossplot', async ({page}, info) => {
  await page.setViewportSize({width: 1440, height: 900});
  await openWell(page);
  await addCore(page);
  await openObject(page, 'Synthetic 1');
  await linkCore(page);
  const panel = tracks(page);
  await expect(panel).toContainText('No depth shift is applied');
  await expect(panel.getByRole('group', {name: 'Track 4'})).toContainText('3 core points');
  await expect(panel.getByRole('group', {name: 'Track 5'})).toContainText('2 core points');
  await page.screenshot({path: info.outputPath('core.png')});

  // The same tracks next to a crossplot of the core dataset.
  await openObject(page, 'core.csv');
  const dock = sessionDock(page);
  await dock.getByRole('button', {name: 'Add tab'}).click();
  await page.getByRole('menuitem', {name: 'Depth tracks', exact: true}).click();
  await linkCore(page);
  const box = await plot(page).boundingBox(), width = (box.width - 64) / 5;
  // Sample B, 1200 m, 18 %. Its porosity scale runs from 11.5 to 22.5.
  const scale = await panel.getByRole('group', {name: 'Track 4'}).locator('.track-scale-text span').allTextContents();
  const [left, right] = [Number(scale[0]), Number(scale[2])];
  await page.mouse.click(box.x + 64 + 3 * width + (width - 6) * (18 - left) / (right - left), box.y + 8 + (box.height - 16) * .5);
  await expect(panel.getByText('1 selected rows')).toBeVisible();
  await page.screenshot({path: info.outputPath('selected.png')});
  await dock.getByRole('tab', {name: /Crossplot 1/}).click();
  await expect(dock.getByTestId('dock-panel-crossplot').getByTestId('linked-plot-count')).toContainText('1 selected points visible');

  // A checked subset narrows core points on this screen. The screen of the well has its own checkboxes.
  await objectAction(page, 'core.csv', 'New subset');
  const editor = dock.getByRole('form', {name: 'New subset'});
  await editor.getByLabel('Subset name').fill('Good rock');
  await editor.getByLabel('Filter field').selectOption({label: 'Porosity [%]'});
  await editor.getByLabel('Operator').selectOption('gte');
  await editor.getByLabel('Number', {exact: true}).fill('15');
  await editor.getByRole('button', {name: 'Create subset'}).click();
  await dock.getByRole('tab', {name: /Depth tracks/}).click();
  await expect(object(page, 'Good rock')).toBeChecked();
  await expect(panel).toContainText('Core: Good rock');
  await expect(panel.getByRole('group', {name: 'Track 4'})).toContainText('2 core points');
  await screenObject(page, 'Synthetic 1').click();
  await expect(object(page, 'Good rock')).not.toBeChecked();
  await expect(panel.getByRole('group', {name: 'Track 4'})).toContainText('3 core points');
  await object(page, 'Good rock').press(' ');
  await expect(panel.getByRole('group', {name: 'Track 4'})).toContainText('2 core points');
  await page.screenshot({path: info.outputPath('subset.png')});

  // Closed tracks keep their interval and their core dataset.
  await panel.getByLabel('From, m').fill('1100');
  await panel.getByRole('button', {name: 'Show interval'}).click();
  await sessionDock(page).getByRole('button', {name: 'Close Depth tracks 1'}).click();
  await expect(panel).toHaveCount(0);
  await openObject(page, 'Synthetic 1');
  await expect(panel.getByLabel('From, m')).toHaveValue('1100');
  await expect(panel).toContainText('Core: Good rock');
});

test('a project returns curves, gaps, tracks and their core', async ({page}, info) => {
  test.slow();
  await openWell(page);
  await addCore(page);
  await openObject(page, 'Synthetic 1');
  await linkCore(page);
  await expect(tracks(page).getByRole('group', {name: 'Track 4'})).toContainText('3 core points');
  await tracks(page).getByLabel('From, m').fill('1100');
  await tracks(page).getByRole('button', {name: 'Show interval'}).click();
  const headings = () => tracks(page).locator('.track-headings').innerText();
  const before = await headings();
  await reopenSession(page);
  await expect(tracks(page).getByLabel('From, m')).toHaveValue('1100');
  await expect(tracks(page).getByRole('group', {name: 'Track 4'})).toContainText('3 core points');
  expect(await headings()).toBe(before);
  await page.screenshot({path: info.outputPath('reopened.png')});
  await object(page, 'Synthetic 1').press('ArrowRight');
  // 199 samples of RT are missing.
  await expect(object(page, 'RT')).toHaveAccessibleDescription(/Ω|OHMM/i);
});

test('core and curves of another file are read by beds', async ({page}) => {
  await openWell(page);
  await openImport(page);
  await chosen(page).setInputFiles(file('second.las', las('Synthetic 2')));
  await review(page).getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(object(page, 'Synthetic 2')).toBeVisible();
  await addCore(page);
  await openObject(page, 'Depth tracks 1');
  await linkCore(page);
  const own = tracks(page), cell = name => own.locator('.bed-reading').filter({has: page.getByLabel(name, {exact: true})});
  await own.getByRole('button', {name: 'Readings', exact: true}).click();
  await expect(own).toContainText('Mark bed boundaries first.');
  await own.getByText(/^Bed table/).click();
  for (const depth of ['1050', '1250', '1350']) {
    await own.getByLabel('New boundary, m').fill(depth);
    await own.getByRole('button', {name: 'Add boundary'}).click();
  }
  // Two core points in the first bed and one without permeability in the second.
  await own.getByRole('button', {name: 'Core: Porosity', exact: true}).click();
  await own.getByRole('button', {name: 'Core: Permeability', exact: true}).click();
  await expect(own.getByLabel('Way to read: Core: Permeability')).toHaveValue('geometric');
  await expect(own.locator('.bed-reading output')).toHaveText(['15', '15.8114', '22', '—']);
  await expect(own.locator('.bed-reading').last()).toContainText('No samples to read in the bed.');

  // Curves of another file are read only after the word of a person.
  await own.getByRole('button', {name: 'Chart settings', exact: true}).click();
  const add = page.getByRole('complementary', {name: 'Chart settings'}).getByLabel('Add to track 1'), option = await add.locator('optgroup[label="Synthetic 2"] option').first().getAttribute('value');
  await add.selectOption(option);
  await own.getByRole('button', {name: 'Chart settings', exact: true}).click();
  const foreign = own.locator('.track-legend').filter({hasText: 'Synthetic 2'}).getByRole('button');
  page.once('dialog', dialog => {expect(dialog.message()).toContain('Curves of another file: Synthetic 2.'); void dialog.dismiss();});
  await foreign.click();
  await expect(cell('GR (Synthetic 2): 1')).toHaveCount(0);
  page.once('dialog', dialog => void dialog.accept());
  await foreign.click();
  await expect(own.getByLabel('GR (Synthetic 2): 1', {exact: true})).not.toHaveValue('');
  // The values stay when the file leaves, and the table says what happened.
  await own.getByLabel('GR (Synthetic 2): 1', {exact: true}).fill('55');
  await own.getByLabel('GR (Synthetic 2): 1', {exact: true}).press('Enter');
  page.once('dialog', dialog => void dialog.accept());
  await objectAction(page, 'Synthetic 2', 'Remove');
  await expect(own.getByLabel('GR (Synthetic 2): 1', {exact: true})).toHaveValue('55');
  await expect(cell('GR (Synthetic 2): 2')).toContainText('The curve is not in the session any more.');
});
