import {expect} from '@playwright/test';
import {sessionDock} from './studio.mjs';

/** Synthetic well: 1001 depths every 0.1 m from 1000 to 1100 m. Gamma ray steps at 1020, 1050 and 1070 m. */
const rows = Array.from({length: 1001}, (_, i) => {
  const at = i / 10;
  return [(1000 + at).toFixed(1), (at < 20 ? 110 : at < 50 ? 35 : at < 70 ? 90 : 40) + 3 * Math.sin(i), (2.4 + .1 * Math.sin(i / 50)).toFixed(4), (10 ** (1 + Math.sin(i / 90))).toFixed(4)].join(' ');
});
const las = ['~Version', 'VERS. 2.0 : version', 'WRAP. NO : one line', '~Well', 'NULL. -999.25 : null', 'WELL. Synthetic 1 : well',
  '~Curve', 'DEPT.M : Measured depth', 'GR.GAPI : Gamma ray', 'RHOB.G/CC : Bulk density', 'RT.OHMM : Resistivity', '~A', ...rows].join('\n');
export const tracks = page => sessionDock(page).getByTestId('dock-panel-tracks').filter({visible: true});
export const plot = page => tracks(page).getByRole('application');
export const lines = page => tracks(page).locator('.pick-line:not(.pick-ghost)');
export const depths = page => lines(page).evaluateAll(items => items.map(item => Number(item.dataset.depth)));
export const rockOf = page => tracks(page).locator('.pick-bed').evaluateAll(items => items.map(item => item.dataset.rock));
export const undo = page => tracks(page).getByRole('button', {name: 'Undo', exact: true});
export async function open(page) {
  await page.setViewportSize({width: 1280, height: 720});
  await page.goto('/import');
  await page.locator('#local-import input[type=file]').setInputFiles({name: 'well.las', mimeType: 'application/octet-stream', buffer: Buffer.from(las)});
  await page.getByTestId('las-import').getByRole('button', {name: 'Add and open the logs'}).click();
  await expect(plot(page)).toBeVisible();
}
export const table = page => tracks(page).getByText(/^Bed table/).click();
export const mark = page => tracks(page).getByRole('button', {name: 'Bed boundaries'}).click();
/** Page position of a depth, in the middle of the tracks or in the lithology column. */
export async function at(page, depth, column = false) {
  await plot(page).scrollIntoViewIfNeeded();
  const box = await plot(page).boundingBox(), from = Number(await tracks(page).getByLabel('From, m').inputValue()), to = Number(await tracks(page).getByLabel('To, m').inputValue());
  return [box.x + (column ? 64 + 30 : box.width * .6), box.y + 8 + (depth - from) / (to - from) * (box.height - 16)];
}
export const click = async (page, depth, column) => page.mouse.click(...await at(page, depth, column));
export async function drag(page, from, to, {release = true} = {}) {
  await page.mouse.move(...await at(page, from));
  await page.mouse.down();
  await page.mouse.move(...await at(page, (from + to) / 2), {steps: 4});
  await page.mouse.move(...await at(page, to), {steps: 4});
  if (release) await page.mouse.up();
}
export const near = (values, wanted, by = .35) => {
  expect(values).toHaveLength(wanted.length);
  values.forEach((value, index) => expect(Math.abs(value - wanted[index]), `${value} at ${wanted[index]}`).toBeLessThan(by));
};
