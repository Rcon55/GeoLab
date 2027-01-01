import {expect, test} from '@playwright/test';
import {click, lines, mark, open, plot, tracks} from './picking.mjs';

// The first mark makes an object, and its controls must not push the tracks away from the pointer.
for (const width of [1280, 1360, 1440, 1600]) test(`tracks stay under the pointer at ${width} px`, async ({page}) => {
  await open(page);
  await page.setViewportSize({width, height: 848});
  await mark(page);
  const place = async () => {const {y, height} = await plot(page).boundingBox(); return [y, height];};
  await plot(page).scrollIntoViewIfNeeded();
  let before = await place();
  await click(page, 1020);
  await expect(lines(page)).toHaveCount(1);
  expect(await place()).toEqual(before);
  await click(page, 1070);
  await expect(lines(page)).toHaveCount(2);
  expect(await place()).toEqual(before);
  await tracks(page).getByRole('button', {name: 'Stratigraphy', exact: true}).click();
  await tracks(page).getByLabel('Horizon', {exact: true}).selectOption('upper-triassic');
  await plot(page).scrollIntoViewIfNeeded();
  before = await place();
  await click(page, 1030);
  await expect(tracks(page).locator('.strata-unit')).toHaveCount(1);
  expect(await place()).toEqual(before);
  await click(page, 1060);
  await expect(tracks(page).locator('.pick-message')).toContainText('moved from');
  expect(await place()).toEqual(before);
});

// The canvas follows the plot a frame later. Until then it must not make the panel scroll, or the tracks jump.
test('a tool never makes the panel scroll, even for a frame', async ({page}) => {
  await open(page);
  await page.setViewportSize({width: 1440, height: 848});
  await expect.poll(() => plot(page).evaluate(item => Math.abs(item.querySelector('canvas:not(.track-under)').clientHeight - item.clientHeight))).toBeLessThan(2);
  const [before, after, extra] = await tracks(page).evaluate(async panel => {
    const plot = panel.querySelector('.track-plot'), content = panel.querySelector('.dock-panel-content'), before = plot.clientHeight;
    [...panel.querySelectorAll('button')].find(item => item.textContent === 'Bed boundaries').click();
    await null; // React draws before the next frame.
    return [before, plot.clientHeight, content.scrollHeight - content.clientHeight];
  });
  expect(after).toBeLessThan(before);
  expect(extra).toBe(0);
});
