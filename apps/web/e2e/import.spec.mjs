import {readFile} from 'node:fs/promises';
import {expect, test} from '@playwright/test';

const core = new URL('fixtures/core-24.csv', import.meta.url).pathname;
const importer = page => page.locator('#local-import');
const csv = (name, text) => ({name, mimeType: 'text/csv', buffer: Buffer.isBuffer(text) ? text : Buffer.from(text)});
async function open(page, file, language = 'en') {
  await page.goto('/import');
  await page.getByLabel(/^(Language|Язык)$/).selectOption(language);
  await importer(page).locator('input[type=file]').setInputFiles(file);
}
async function drop(page, name, text) {
  const transfer = await page.evaluateHandle(([name, text]) => {
    const data = new DataTransfer();
    data.items.add(new File([text], name));
    return data;
  }, [name, text]);
  await importer(page).dispatchEvent('dragover', {dataTransfer: transfer});
  await expect(importer(page)).toHaveClass(/import-dragging/);
  await importer(page).dispatchEvent('drop', {dataTransfer: transfer});
}

for (const [width, height] of [[1440, 900], [1280, 720]]) {
  test(`columns and the main action stay visible at ${width}×${height}`, async ({page}, info) => {
    await page.setViewportSize({width, height});
    await open(page, core);
    const source = importer(page), confirm = source.getByRole('button', {name: 'Confirm and build chart'});
    const table = source.getByRole('region', {name: 'Imported columns'});
    const unit = source.getByLabel('Кпр source unit');
    for (const target of [unit, confirm]) await expect(target).toBeInViewport({ratio: 1});
    await table.evaluate(element => {element.scrollTop = element.scrollHeight; element.scrollLeft = element.scrollWidth;});
    expect(await table.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await expect(source.getByLabel('Литотип quantity')).toBeInViewport({ratio: 1});
    await expect(confirm).toBeInViewport({ratio: 1});
    expect(await page.evaluate(() => [scrollY, document.documentElement.scrollWidth - innerWidth])).toEqual([0, 0]);
    await page.screenshot({path: info.outputPath(`import-${width}.png`)});
  });
}

test('keyboard review counts the points that the workspace and the project draw', async ({page}) => {
  await open(page, core);
  const source = importer(page), confirm = source.getByRole('button', {name: 'Confirm and build chart'});
  await expect(source.getByLabel('Глубина, м source unit')).toHaveValue('m');
  await expect(source.getByLabel('Porosity (%) source unit')).toHaveValue('%');
  await expect(source.getByText('from the header')).toHaveCount(2);
  const unit = source.getByLabel('Кпр source unit');
  await expect(unit).toHaveValue('');
  await expect(confirm).toBeDisabled();
  const missing = source.getByRole('status').getByRole('button', {name: 'Кпр'});
  await missing.focus();
  await page.keyboard.press('Enter');
  await expect(unit).toBeFocused();
  await unit.selectOption('mD');
  const outcome = source.locator('.import-outcome');
  await expect(outcome).toContainText('Points on the chart: 22 of 24');
  await expect(outcome).toContainText('log scale');
  await expect(outcome).toContainText('Missing values — 1, Invalid values — 1');
  await source.getByText('Cells to check: 2').click();
  await source.getByRole('button', {name: 'Row 6 · Кпр'}).click();
  await expect(source.locator('.import-target')).toContainText('н/д');
  await confirm.focus();
  await page.keyboard.press('Enter');
  const session = page.getByTestId('dock-workspace');
  await expect(session.locator('.chart-status')).toContainText('22 valid pairs; 2 excluded; 22 plotted.');
  await expect(session.getByRole('img', {name: /^Crossplot of Porosity .*Кпр/})).toBeVisible();
  await session.getByText(/^Excluded pairs \(2\)/).click();
  await expect(session.getByText(/Missing values — 1, Invalid values — 1/)).toBeVisible();

  await page.addScriptTag({content: 'window.showSaveFilePicker=undefined'});
  await page.getByRole('button', {name: 'Create project from dataset'}).click({timeout: 30000});
  const dock = page.getByTestId('project-dock');
  await expect(dock.locator('.chart-status')).toContainText('22 valid pairs');
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Export project'}).click();
  const path = await (await download).path();
  expect((await readFile(path)).subarray(8, 12).toString()).toBe('DUCK');
  await page.getByRole('button', {name: 'Close project'}).click();
  await expect(dock).toBeHidden();
  // Closing stays busy until the project storage is removed.
  await expect(page.getByRole('button', {name: 'Open project'})).toBeEnabled();
  await page.getByTestId('project-file-input').setInputFiles(path);
  await expect(dock.locator('.chart-status')).toContainText('22 valid pairs', {timeout: 30000});
  await expect(dock.getByLabel('X field')).toHaveValue('3');
  await expect(dock.getByLabel('Y field')).toHaveValue('4');
});

test('dropped files replace the draft only when they can be read', async ({page}) => {
  await open(page, csv('first.csv', 'a;b\n1;2'));
  const source = importer(page);
  await source.getByRole('button', {name: 'Add table only'}).click();
  await drop(page, 'well.las', '~Version');
  await expect(source.getByRole('alert')).toContainText('CSV, TSV or XLSX');
  await expect(source.getByRole('button', {name: 'Explore first.csv'})).toBeEnabled();
  await expect(source.getByRole('heading', {name: 'Check the columns'})).toBeVisible();
  await drop(page, 'second.csv', 'phi_pct,k_md\n18.2,0\n12,3');
  await expect(source.getByRole('alert')).toHaveCount(0);
  await expect(source.getByRole('heading', {name: 'Check the columns'})).toBeFocused();
  await expect(source.locator('.import-file')).toContainText('second.csv');
  await expect(source.getByRole('button', {name: 'Explore first.csv'})).toBeEnabled();
});

test('a value outside the unit is a warning and zero permeability needs a linear scale', async ({page}) => {
  await open(page, csv('range.csv', 'Porosity (fraction);Perm (mD)\n23.4;5\n0.2;0\n0.1;10'));
  const source = importer(page);
  await expect(source.getByRole('note')).toContainText('Outside the physical range: 1');
  await expect(source.locator('.import-outcome')).toContainText('Points on the chart: 1 of 3');
  await source.getByRole('button', {name: 'Confirm and build chart'}).click();
  const dock = page.getByTestId('dock-workspace');
  await expect(dock.locator('.chart-status')).toContainText('1 valid pairs; 2 excluded');
  await dock.getByRole('checkbox', {name: /Log₁₀ Y/}).uncheck();
  await expect(dock.locator('.chart-status')).toContainText('2 valid pairs; 1 excluded');
});

test('ambiguous numbers and separators wait for an answer', async ({page}) => {
  await open(page, csv('number.csv', 'a;b\n1,234;x\n2,345;y'));
  const source = importer(page);
  await expect(source.getByText('Choose the decimal separator')).toBeVisible();
  await expect(source.getByRole('button', {name: 'Confirm and build chart'})).toHaveCount(0);
  await expect(source.getByText('“1,234” is the number 1.234')).toBeVisible();
  await source.getByRole('button', {name: 'Comma (,)'}).click();
  await expect(source.getByText('1.234 … 2.345')).toBeVisible();
  await source.locator('input[type=file]').setInputFiles(csv('split.csv', 'a,b;c\n1,2;3'));
  await expect(source.getByText(/several ways/)).toBeVisible();
  await source.getByRole('button', {name: 'Semicolon (;)'}).click();
  await expect(source.locator('.import-file')).toContainText('1 row · 2 columns');
  await source.locator('input[type=file]').setInputFiles(csv('single.csv', 'abc\n1'));
  await expect(source.getByText('Only one column was found. Check the field separator.')).toBeVisible();
});

test('Windows-1251 and a language switch keep the reviewed draft', async ({page}) => {
  const bytes = Buffer.from([...'Пористость, %;Кпр, мД\n18,2;120\n'].map(char => {
    const code = char.codePointAt(0);
    return code >= 0x410 && code <= 0x44f ? code - 0x350 : code;
  }));
  await open(page, csv('cp1251.csv', bytes));
  const source = importer(page);
  await expect(source.getByLabel('Encoding')).toHaveValue('windows-1251');
  await expect(source.getByText(/Windows-1251 is an assumption/)).toBeVisible();
  await expect(source.getByLabel('Пористость, % source unit')).toHaveValue('%');
  await source.getByLabel('Кпр, мД source unit').selectOption('D');
  await page.getByLabel('Language').selectOption('ru');
  await expect(source.getByRole('heading', {name: 'Проверьте столбцы'})).toBeVisible();
  await expect(source.getByLabel('Кпр, мД исходная единица')).toHaveValue('D');
  await expect(source.getByLabel('Десятичный разделитель')).toHaveValue(',');
  await expect(source.getByRole('cell', {name: '18,2'})).toBeVisible();
});

test('a damaged quote is explained in Russian', async ({page}) => {
  await open(page, csv('quote.csv', 'a;b\n1;"2\n3;4'), 'ru');
  await expect(importer(page).getByRole('alert')).toContainText('Кавычка, открытая в записи 2, считая заголовок, не закрыта. Исправьте файл или выберите другой.');
});

test('a table without quantities offers axes and stays available as a table', async ({page}) => {
  await open(page, csv('plain.csv', 'name;u;v\nA;1;2\nB;3;4'));
  await expect(importer(page).locator('.import-outcome')).toContainText('No chart axes yet');
  await importer(page).getByRole('button', {name: 'Confirm and build chart'}).click();
  const dock = page.getByTestId('dock-workspace');
  await expect(dock.getByText('Choose the chart axes')).toBeVisible();
  // Dockview keeps its own empty live region.
  await expect(dock.getByRole('alert').filter({hasText: /\S/})).toHaveCount(0);
  await dock.getByRole('button', {name: 'Add tab'}).click();
  await page.getByRole('menuitem', {name: 'Table', exact: true}).click();
  await expect(dock.getByText('2 / 2 rows')).toBeVisible();
  await dock.getByRole('tab', {name: /Crossplot 1/}).click();
  await dock.getByLabel('X axis').selectOption({label: 'u'});
  await dock.getByLabel('Y axis').selectOption({label: 'v'});
  await dock.getByRole('button', {name: 'Build chart'}).click();
  await expect(dock.locator('.chart-status')).toContainText('2 valid pairs');
});

test('the axes are chosen above the chart and the default log scale follows them', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 720});
  await open(page, core);
  await importer(page).getByLabel('Кпр source unit').selectOption('mD');
  await importer(page).getByRole('button', {name: 'Confirm and build chart'}).click();
  const plot = page.getByTestId('dock-panel-crossplot').filter({visible: true});
  const y = plot.getByLabel('Y axis'), log = plot.getByRole('checkbox', {name: /Log₁₀ Y/});
  await expect(y).toBeInViewport({ratio: 1});
  await expect(log).toBeChecked();
  await y.selectOption({label: 'Плотность, г/см3'});
  await expect(log).not.toBeChecked();
  await expect(plot.getByRole('img', {name: /Crossplot of Porosity .* and Плотность/})).toBeVisible();
  await expect(plot.locator('.chart-status')).toContainText('23 valid pairs');
  await y.selectOption({label: 'Кпр'});
  await expect(log).toBeChecked();
  await log.uncheck();
  await y.selectOption({label: 'Глубина, м'});
  await y.selectOption({label: 'Кпр'});
  await expect(log).not.toBeChecked();
});

test('analysis of a dataset asks before leaving an open project and offers the way back', async ({page}) => {
  test.setTimeout(60000);
  await page.goto('/import');
  const source = page.locator('#local-import');
  for (const [name, last] of [['first.csv', 20], ['second.csv', 30]]) {
    await source.getByLabel('Local data file').setInputFiles({name, mimeType: 'text/csv', buffer: Buffer.from('a;b\n1;10\n2;' + last)});
    await source.getByRole('button', {name: 'Add table only', exact: true}).click();
  }
  await source.getByRole('button', {name: 'Explore first.csv'}).click();
  await expect(page.getByRole('button', {name: 'Create project from dataset'})).toBeEnabled({timeout: 30000});
  await page.getByRole('button', {name: 'Create project from dataset'}).click();
  await expect(page.getByLabel('Workspace dataset')).toBeHidden({timeout: 30000});

  await page.getByRole('navigation', {name: 'Modules'}).getByRole('link', {name: 'Import', exact: true}).click();
  page.once('dialog', dialog => void dialog.dismiss());
  await source.getByRole('button', {name: 'Explore second.csv'}).click();
  await expect(page).toHaveURL(/\/import$/);
  page.once('dialog', dialog => void dialog.accept());
  await source.getByRole('button', {name: 'Explore second.csv'}).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByLabel('Workspace dataset').locator('option:checked')).toHaveText('second.csv (Local)');
  await page.getByRole('button', {name: 'Return to current project'}).click();
  await expect(page.getByLabel('Workspace dataset')).toBeHidden();
});
