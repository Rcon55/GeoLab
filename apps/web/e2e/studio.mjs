import {expect} from '@playwright/test';

/** The object panel. Import is a link in it, everything else is an object of the tree. */
export const panel = page => page.getByRole('complementary', {name: /^(Objects|Объекты)$/});
// The screen of a dataset has the same name and stands below it.
export const object = (page, name) => panel(page).getByRole('treeitem', {name, exact: true}).first();
export const screenObject = (page, name) => panel(page).locator('.object-screen').getByRole('treeitem', {name, exact: true});
export const openedObject = page => panel(page).getByRole('treeitem', {selected: true});
export const openImport = page => panel(page).getByRole('link', {name: /^(Import|Импорт)$/}).click();
export const openObject = (page, name) => object(page, name).click();
/** Opens the charts of a dataset from the import page, where a click in the tree opens its table. */
export const exploreDataset = (page, name) => page.locator('#local-import').getByRole('button', {name: new RegExp('^(Explore|Анализировать) ' + name.replaceAll('.', '\\.') + '$')}).click();
/** Datasets opened earlier stay mounted, so the visible workspace is the one to check. */
export const sessionDock = page => page.getByTestId('dock-workspace').filter({visible: true});
/** Settings belong to one chart and open inside its tab. */
export const settingsButton = scope => scope.getByRole('button', {name: 'Chart settings', exact: true});
export const chartSettings = scope => scope.getByRole('complementary', {name: 'Chart settings'});
export async function openSettings(scope) {
  await settingsButton(scope).click();
  return chartSettings(scope);
}
/** A menu item of an object in the tree. An open project with the same name comes first. */
export async function objectAction(page, name, action) {
  await panel(page).locator('.object-row:not(.object-screen)').getByRole('button', {name: 'Actions: ' + name, exact: true}).last().click();
  await page.getByRole('menuitem', {name: action, exact: true}).click();
}
/** Opens a submenu of the menu on the page and chooses an item in it. */
export async function submenuItem(page, menu, name) {
  // Under a menu that still moves the pointer would leave the item.
  await page.waitForTimeout(200);
  await page.getByRole('menuitem').filter({has: page.locator('.bp6-submenu-icon')}).filter({hasText: menu}).last().hover();
  await expect(page.getByRole('menu')).toHaveCount(2);
  // The submenu is placed while it opens.
  await page.waitForTimeout(200);
  await page.getByRole('menu').last().getByRole('menuitem', {name, exact: true}).click();
}
export const saveButton = page => page.getByRole('button', {name: 'Save project', exact: true});

/** Saves and, when Studio lists what the file leaves out, agrees to it. */
export async function saveProject(page, {review = false} = {}) {
  await saveButton(page).click({timeout: 30000});
  if (review) await page.getByRole('button', {name: 'Choose a file and save'}).click();
}

/** The first save creates the project. The native dialog is replaced by a file in private browser storage. */
export async function createProject(page) {
  await page.evaluate(() => {
    if (!String(window.showSaveFilePicker).includes('[native code]')) return;
    window.showSaveFilePicker = async () => (await navigator.storage.getDirectory())
      .getFileHandle('created.geolab.duckdb', {create: true});
  });
  await saveProject(page, {review: true});
  await expect(page.locator('.project-area > [role=status]')).toHaveText(/^(Project saved\.|Project file is ready\.)/, {timeout: 60000});
}

export async function closeProject(page) {
  await panel(page).locator('.object-project').getByRole('button', {name: /^(Actions|Действия): /}).click();
  await page.getByRole('menuitem', {name: 'Close project'}).click();
}
