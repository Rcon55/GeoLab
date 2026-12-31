import {readFileSync} from 'node:fs';
import {expect, test} from '@playwright/test';
import {chosenFile, object, objectAction, openFile, openImport, openSettings, projectLine, projectStatus, replaceDialog, sessionDock} from './studio.mjs';

/** Synthetic image: 6000 rows of 12 points from 2000 m every 0.01 m. A stripe of 900 turns with the tool. */
const content = readFileSync(new URL('../../../tests/fixtures/borehole_image.geolab-image', import.meta.url));
const file = (buffer = content) => ({name: 'image.geolab-image', mimeType: 'application/octet-stream', buffer});
const las = ['~Version', 'VERS. 2.0 :', 'WRAP. NO :', '~Well', 'NULL. -999.25 :', 'WELL. synthetic :', '~Curve', 'DEPT.M :', 'GR.GAPI :', '~A',
  ...Array.from({length: 101}, (_, i) => `${1980 + i} ${50 + i % 20}`)].join('\n');
const chosen = page => page.locator('#local-import .import-choose input[type=file]');
const review = page => page.getByTestId('image-import');
const tracks = page => sessionDock(page).getByTestId('dock-panel-tracks').filter({visible: true});
const plot = page => tracks(page).getByRole('application');
const heading = (page, name) => tracks(page).locator('.track-headings').getByRole('group', {name});
async function show(page, from, to) {
  await tracks(page).getByLabel('From, m').fill(String(from));
  await tracks(page).getByLabel('To, m').fill(String(to));
  await tracks(page).getByRole('button', {name: 'Show interval'}).click();
}
/** Colors of one row of the image at twelve points across the only track. */
const colors = (page, share = .5) => tracks(page).locator('.track-under').evaluate((canvas, share) => {
  const context = canvas.getContext('2d'), ratio = devicePixelRatio, inner = canvas.width / ratio - 64 - 6, y = 8 + (canvas.height / ratio - 16) * share;
  return Array.from({length: 12}, (_, point) => context.getImageData((64 + inner * (point + .5) / 12) * ratio, y * ratio, 1, 1).data.slice(0, 3).join());
}, share);
const brightest = list => list.map((color, point) => [color.split(',').reduce((sum, part) => sum + Number(part), 0), point]).sort((a, b) => b[0] - a[0])[0][1];

test('an image is checked, opened alone, turned and read at the cursor', async ({page}, info) => {
  await page.setViewportSize({width: 1440, height: 900});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/import');
  await chosen(page).setInputFiles(file());
  await expect(review(page)).toContainText('2,000–2,059.99 m, 6,000 rows of 12 points');
  await expect(review(page)).toContainText('rows without it: 20');
  await review(page).getByRole('button', {name: 'Cancel'}).click();
  await expect(object(page, 'Synthetic')).toHaveCount(0);
  await chosen(page).setInputFiles(file());
  await review(page).getByRole('button', {name: 'Add and open the image'}).click();
  const own = heading(page, 'Track 1');
  await expect(own).toContainText('average of');
  await expect(own).toContainText('Angle from the mark of the tool');
  await expect(tracks(page).locator('.tracks-status')).not.toContainText('Every sample is drawn.');

  await show(page, 2044.5, 2045.5);
  await expect(own).toContainText('every row');
  const box = await plot(page).boundingBox(), inner = box.width - 64 - 6;
  // Row 4500: the bearing is 180 degrees, so the stripe was recorded at point 9.
  await page.mouse.move(box.x + 64 + inner * 9.5 / 12, box.y + 8 + (box.height - 16) * .5);
  await expect(own).toContainText('900 mV @ 2,045');
  await expect(own).toContainText('From the mark of the tool: 270°');
  expect(brightest(await colors(page))).toBe(9);

  const settings = await openSettings(tracks(page));
  await settings.getByLabel('Turn rows: IMG').selectOption('1');
  await expect(own).toContainText('north is not confirmed');
  await settings.getByLabel('Bearing is counted from: IMG').selectOption('magnetic');
  await expect(own).toContainText('north is not confirmed');
  await settings.getByLabel('Points seen from above run: IMG').selectOption('clockwise');
  await expect(own).toContainText('NESWN');
  await expect(own).toContainText('Direction from magnetic north');
  await settings.getByLabel('Colors: IMG').selectOption('window');
  await expect(own).toContainText('Colors follow a window of 2 m');
  await settings.getByLabel('Colors: IMG').selectOption('manual');
  await settings.getByLabel('Lowest color: IMG').fill('9999');
  await expect(settings.getByRole('alert')).toHaveText('The second number is larger than the first.');
  await settings.getByLabel('Lowest color: IMG').fill('0');
  await tracks(page).getByRole('button', {name: 'Chart settings', exact: true}).click();
  await expect.poll(async () => brightest(await colors(page))).toBe(3);
  await page.mouse.move(box.x + 64 + inner * 3.5 / 12, box.y + 8 + (box.height - 16) * .5);
  await expect(own).toContainText('900 mV @ 2,045');
  await expect(own).toContainText('270° · turned: 90°');
  await plot(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(own).toContainText('turned: 120°');

  // The whole image keeps the stripe straight, because averages were turned before averaging.
  await tracks(page).getByRole('button', {name: 'Whole well'}).click();
  await expect(own).not.toContainText('reading…');
  for (const share of [.2, .5, .8]) expect(brightest(await colors(page, share))).toBe(3);
  await page.screenshot({path: info.outputPath('light.png')});
  await page.getByLabel('Language').selectOption('ru');
  await expect(heading(page, 'Трек 1')).toContainText('СВЮЗС');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.setViewportSize({width: 1200, height: 800});
  await expect.poll(() => tracks(page).locator('.track-under').evaluate(canvas => Math.abs(canvas.width / devicePixelRatio - canvas.parentElement.clientWidth) < 2)).toBe(true);
  await page.screenshot({path: info.outputPath('dark.png')});
  expect(errors).toEqual([]);
});

test('an image joins an open well next to its curves, and a project asks for its file again', async ({page}) => {
  await page.goto('/import');
  await chosen(page).setInputFiles({name: 'well.las', mimeType: 'text/plain', buffer: Buffer.from(las)});
  await page.getByTestId('las-import').getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(heading(page, /^Track/)).toHaveCount(1);
  await openImport(page);
  await chosen(page).setInputFiles(file());
  // The names differ only in letter case.
  await expect(review(page).getByLabel('Show with').locator('option:checked')).toHaveText('synthetic');
  await review(page).getByRole('button', {name: 'Add and open the image'}).click();
  await expect(heading(page, 'Track 2')).toContainText('IMG');
  await expect(tracks(page).getByLabel('To, m')).toHaveValue('2080');
  await object(page, 'synthetic').press('ArrowRight');
  await expect(object(page, 'IMG')).toBeVisible();
  // The project keeps the description. The image itself is chosen again on the device.
  await replaceDialog(page);
  await page.getByRole('button', {name: 'Save project', exact: true}).click({timeout: 30000});
  await expect(page.getByRole('dialog')).toContainText('Files of borehole images');
  await page.getByRole('button', {name: 'Choose a file and save'}).click();
  await expect(projectStatus(page)).toHaveText('Project saved.', {timeout: 30000});
  await openFile(page, await chosenFile(page));
  const ask = tracks(page).getByRole('alert');
  await expect(ask).toContainText('The project does not hold the image file. Choose it on this device.', {timeout: 30000});
  await expect(tracks(page).getByLabel('To, m')).toHaveValue('2080');
  const other = Buffer.from(content);
  other[other.indexOf('"IMG"') + 1] = 'X'.charCodeAt(0);
  await ask.getByLabel('Choose the image file again').setInputFiles(file(other));
  await expect(ask).toContainText('This is another file.');
  await ask.getByLabel('Choose the image file again').setInputFiles(file());
  await expect(ask).toHaveCount(0);
  await expect(projectLine(page)).not.toContainText('Not saved');
  await show(page, 2010, 2011);
  await expect.poll(async () => new Set(await colors(page)).size).toBeGreaterThan(3);
  await object(page, 'synthetic').press('ArrowRight');
  await objectAction(page, 'IMG', 'Remove image');
  await expect(heading(page, /^Track/)).toHaveCount(1);
});

test('a damaged part is marked and a foreign file is refused', async ({page}) => {
  await page.goto('/import');
  await chosen(page).setInputFiles(file(Buffer.from('not an image')));
  await expect(review(page).getByRole('alert')).toContainText('This is not a borehole image file.');
  await review(page).getByRole('button', {name: 'Close'}).click();
  const broken = Buffer.from(content), name = Buffer.from('rows/0/recorded/1');
  broken[broken.indexOf(name) + name.length + 40] ^= 255;
  await chosen(page).setInputFiles(file(broken));
  await review(page).getByRole('button', {name: 'Add and open the image'}).click();
  await expect(tracks(page).getByRole('alert')).toHaveCount(0);
  await show(page, 2010, 2011);
  await expect(tracks(page).getByRole('alert')).toHaveText('IMG: A part of the file is damaged: 2,010.2–2,020.5 m.');
  const [above, below] = [await colors(page, .1), await colors(page, .9)];
  expect(new Set(below)).toEqual(new Set(['194,47,75']));
  expect(new Set(above).size).toBeGreaterThan(3);
});
