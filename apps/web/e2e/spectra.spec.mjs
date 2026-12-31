import {expect, test} from '@playwright/test';
import {object, objectAction, openImport, openSettings, sessionDock} from './studio.mjs';

/** Synthetic cumulative columns: 2001 depths every 0.1 m, five bins. 1050–1060 m is missing, 1100 m is zero. */
const bins = depth => {
  if (depth === 1100) return [0, 0, 0, 0, 0];
  const center = 2 + 1.5 * Math.sin(depth / 9);
  return [0, 1, 2, 3, 4].map(i => Math.round(80 * Math.exp(-((i - center) ** 2))) / 10);
};
const rows = Array.from({length: 2001}, (_, i) => {
  const depth = Math.round((1000 + i / 10) * 10) / 10, missing = depth >= 1050 && depth <= 1060;
  let sum = 0;
  const cumulative = bins(depth).map(value => (sum = Math.round((sum + value) * 10) / 10));
  return [depth, 60, ...(missing ? cumulative.map(() => '-999.25') : cumulative), sum, (10 ** (1.2 + Math.sin(depth / 9))).toFixed(2)].join(' ');
});
const las = ['~Version', 'VERS. 2.0 :', 'WRAP. NO :', '~Well', 'NULL. -999.25 :', 'WELL. NMR well :', '~Curve', 'DEPT.M :', 'GR.GAPI :',
  'PC1.pu :', 'PC2.pu :', 'PC3.pu :', 'PC4.pu :', 'PC5.pu :', 'TPHI.pu : Total porosity', 'T2LM.ms :', '~A', ...rows].join('\n');
const review = page => page.getByTestId('las-import');
const tracks = page => sessionDock(page).getByTestId('dock-panel-tracks').filter({visible: true});
const plot = page => tracks(page).getByRole('application');
const heading = (page, name) => tracks(page).locator('.track-headings').getByRole('group', {name});
async function openReview(page) {
  await page.goto('/import');
  await page.locator('#local-import input[type=file]').setInputFiles({name: 'nmr.las', mimeType: 'text/plain', buffer: Buffer.from(las)});
  await expect(review(page)).toContainText('PC1–PC5 have consecutive numbers');
}
async function fill(form, edges = '1 3 10 30 300') {
  await expect(form.getByRole('button', {name: 'Build spectrum'})).toBeDisabled();
  await form.getByLabel('Total porosity for the check').selectOption({label: 'TPHI · Total porosity'});
  await form.getByLabel(/^Cumulative/).check();
  await form.getByLabel('T2 boundaries, ms').fill(edges);
  await form.getByRole('button', {name: 'Build spectrum'}).click();
}
async function pointAt(page, depth, from = 1000, to = 1200) {
  const box = await plot(page).boundingBox();
  await page.mouse.move(box.x + 200, box.y + 8 + (box.height - 16) * (depth - from) / (to - from));
}

test('a spectrum is checked, built and read at the cursor', async ({page}, info) => {
  await page.setViewportSize({width: 1440, height: 1000});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openReview(page);
  await review(page).getByRole('button', {name: 'Check and build'}).click();
  const form = page.getByRole('form', {name: 'NMR spectrum'});
  await expect(form).toContainText('The values never decrease from column to column.');
  await fill(form, '1 3 2 30 300');
  await expect(form.getByRole('alert')).toHaveText('Boundaries increase from the shortest time to the longest.');
  await expect(form.getByRole('row', {name: /Last column/})).toHaveText('Last column00');
  await page.screenshot({path: info.outputPath('form.png')});
  await form.getByLabel('T2 boundaries, ms').fill('1 3 10 30 300');
  await form.getByRole('button', {name: 'Build spectrum'}).click();
  await expect(review(page)).toContainText('Spectrum PC');
  await review(page).getByRole('button', {name: 'Add and open the logs'}).click();

  const own = heading(page, 'Track 2');
  await expect(own).toContainText('T2, ms');
  await expect(tracks(page)).toContainText('a typical recorded one');
  const settings = await openSettings(tracks(page));
  await settings.getByLabel('Add to track 2').selectOption({label: 'T2LM [ms]'});
  await expect(settings.getByLabel('Add to track 2').getByRole('option', {name: /GR/})).toHaveCount(0);
  await expect(own).toContainText('T2LM');
  await tracks(page).getByRole('button', {name: 'Chart settings', exact: true}).click();

  await tracks(page).getByLabel('From, m').fill('1099');
  await tracks(page).getByLabel('To, m').fill('1101');
  await tracks(page).getByRole('button', {name: 'Show interval'}).click();
  await expect(tracks(page)).not.toContainText('a typical recorded one');
  await page.screenshot({path: info.outputPath('zoom.png')});
  await pointAt(page, 1100.01, 1099, 1101);
  await expect(own).toContainText('Σ 0 pu @ 1,100');
  await pointAt(page, 1099.52, 1099, 1101);
  await expect(own).toContainText('@ 1,099.5');
  await tracks(page).getByText('Spectrum in numbers').click();
  const numbers = tracks(page).getByRole('region', {name: 'Spectrum in numbers: PC'});
  await expect(numbers.getByRole('row').first()).toHaveText('T2, ms< 11–33–1010–3030–300');
  await expect(numbers.getByRole('row').nth(1)).toHaveText('pu' + bins(1099.5).map(String).join(''));

  await tracks(page).getByRole('button', {name: 'Whole well'}).click();
  await pointAt(page, 1055);
  await expect(own).toContainText('no value');
  await page.screenshot({path: info.outputPath('light.png')});
  // Missing, zero and recorded depths have different colors under the chart.
  const colors = await tracks(page).locator('.track-under').evaluate(canvas => {
    const context = canvas.getContext('2d'), ratio = devicePixelRatio, height = canvas.height / ratio - 16;
    const row = depth => [...context.getImageData((canvas.width / ratio * .75) * ratio, (8 + height * (depth - 1000) / 200) * ratio, 12, 12).data].join();
    return [row(1055), row(1120)];
  });
  expect(new Set(colors).size).toBe(2);

  await page.getByLabel('Language').selectOption('ru');
  await expect(heading(page, 'Трек 2')).toContainText('T2, мс');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.setViewportSize({width: 1200, height: 800});
  await expect.poll(() => plot(page).evaluate(element => {
    const under = element.querySelector('.track-under'), panel = element.closest('.dock-panel');
    return Math.abs(under.width / devicePixelRatio - element.clientWidth) < 2 && element.getBoundingClientRect().right <= panel.getBoundingClientRect().right;
  })).toBe(true);
  await plot(page).focus();
  await page.keyboard.press('ArrowDown');
  await expect(heading(page, 'Трек 2')).toContainText('@ 1 057');
  await page.screenshot({path: info.outputPath('dark.png')});
  expect(errors).toEqual([]);
});

test('a declined spectrum leaves ordinary curves and can be built later', async ({page}) => {
  await openReview(page);
  await review(page).getByRole('button', {name: 'Not a spectrum'}).click();
  await expect(review(page).getByRole('button', {name: 'Check and build'})).toHaveCount(0);
  await review(page).getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(plot(page)).toBeVisible();
  await expect(tracks(page)).not.toContainText('Spectrum');
  // The spectrum gets its track although the tracks are closed when it is built.
  const closeTracks = () => page.getByRole('button', {name: 'Close Depth tracks 1'}).click();
  await closeTracks();
  await objectAction(page, 'NMR well', 'Build an NMR spectrum…');
  const form = page.getByRole('dialog').getByRole('form', {name: 'NMR spectrum'});
  await fill(form, '');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(heading(page, 'Track 2')).toContainText('Bin number, T2 is not known');
  const settings = await openSettings(tracks(page));
  await expect(settings).toContainText('curves in milliseconds cannot be shown here');
  await expect(settings.getByLabel('Add to track 2')).toHaveCount(0);
  await expect(settings.getByLabel('Amplitude: PC').getByRole('option', {name: 'Per decade of T2'})).toBeDisabled();
  await settings.getByLabel('Amplitude at this height: PC').fill('0');
  await expect(settings.getByRole('alert')).toHaveText('Enter a number above zero.');
  await settings.getByLabel('Amplitude at this height: PC').fill('4');
  await settings.getByLabel('Curve height: PC').selectOption('70');
  await expect(heading(page, 'Track 2')).toContainText('Height of the bar: 4 pu');
  await settings.getByLabel('Display: PC').selectOption('map');
  await expect(tracks(page)).toContainText('highest value of each bin');
  await settings.getByLabel('Highest color: PC').fill('0');
  await expect(settings.getByRole('alert')).toHaveText('The second number is larger than the first.');
  await settings.getByLabel('Highest color: PC').fill('0.5');
  await expect(heading(page, 'Track 2')).toContainText('outside the colors');
  await closeTracks();
  await object(page, 'NMR well').click();
  await expect(settings.getByLabel('Display: PC')).toHaveValue('map');
  await expect(settings.getByLabel('Highest color: PC')).toHaveValue('0.5');

  await object(page, 'NMR well').press('ArrowRight');
  await expect(object(page, 'PC1')).toBeVisible();
  await objectAction(page, 'PC', 'Remove spectrum');
  await expect(heading(page, /^Track/)).toHaveCount(1);
  await expect(object(page, 'PC1')).toBeVisible();

  // A track that the user removed does not come back.
  await objectAction(page, 'NMR well', 'Build an NMR spectrum…');
  await fill(form, '');
  await expect(heading(page, /^Track/)).toHaveCount(2);
  await settings.getByRole('button', {name: 'Remove track'}).last().click();
  await expect(heading(page, /^Track/)).toHaveCount(1);
  await closeTracks();
  await object(page, 'NMR well').click();
  await expect(heading(page, /^Track/)).toHaveCount(1);
});

test('a project says that spectra stay out of the file', async ({page}) => {
  test.slow();
  await openReview(page);
  await review(page).getByRole('button', {name: 'Check and build'}).click();
  await fill(page.getByRole('form', {name: 'NMR spectrum'}));
  await review(page).getByRole('button', {name: 'Add and open the logs'}).click();
  await openImport(page);
  await page.locator('#local-import input[type=file]').setInputFiles({name: 'core.csv', mimeType: 'text/csv', buffer: Buffer.from('Sample;A;B\nx;1;2\ny;2;3')});
  await page.getByRole('button', {name: 'Confirm and build chart'}).click();
  await page.getByRole('button', {name: 'Save project', exact: true}).click({timeout: 30000});
  await expect(page.getByRole('dialog')).toContainText('NMR spectra');
});
