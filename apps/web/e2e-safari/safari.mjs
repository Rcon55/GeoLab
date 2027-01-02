// Runs the project and table file workflow in the installed Safari through safaridriver.
// Requires macOS and a built Studio: sudo safaridriver --enable && node e2e-safari/safari.mjs
import {spawn} from 'node:child_process';
import {mkdir, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const evidence = join(root, 'test-results');
const downloads = join(homedir(), 'Downloads');
const studio = 'http://127.0.0.1:4183';
const driver = 'http://127.0.0.1:4445';
const filePort = 4184;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const processes = [
  spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4183', '--strictPort'], {cwd: root, stdio: 'inherit'}),
  spawn('safaridriver', ['-p', '4445'], {stdio: 'inherit'}),
];
let session;
/** What the page received from the pointer, for a failed step. */
const gestures = [];

async function until(label, check, timeout = 30000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      if (error.message.includes('invalid session id')) throw new Error('Safari ended the session: ' + label, {cause: error});
      last = error;
    }
    await wait(200);
  }
  throw new Error('Timed out: ' + label, {cause: last});
}

/** Safari ends the session without a reason when its page process stops. macOS keeps a report of it. */
async function crashReports() {
  const folder = join(homedir(), 'Library/Logs/DiagnosticReports');
  await wait(5000);
  for (const name of await readdir(folder).catch(() => [])) {
    if (!name.endsWith('.ips') || Date.now() - (await stat(join(folder, name))).mtimeMs > 600000) continue;
    const text = await readFile(join(folder, name), 'utf8');
    console.error('Crash report', name);
    try {
      const report = JSON.parse(text.slice(text.indexOf('\n')));
      console.error(JSON.stringify({exception: report.exception, termination: report.termination, asi: report.asi}));
      for (const frame of (report.threads?.find(thread => thread.triggered)?.frames ?? []).slice(0, 25)) console.error('  ', frame.symbol ?? frame.imageOffset);
    } catch {console.error(text.slice(0, 3000));}
  }
}

async function command(method, path, body) {
  const response = await fetch(driver + path, {method, headers: {'content-type': 'application/json'},
    ...(method === 'POST' && {body: JSON.stringify(body ?? {})})});
  const {value} = await response.json();
  if (!response.ok) throw new Error(path + ': ' + JSON.stringify(value));
  return value;
}

const run = (script, ...args) => command('POST', session + '/execute/sync', {script, args});
const text = selector => run('return document.querySelector(arguments[0])?.innerText ?? ""', selector);

async function click(name, scope = 'body') {
  let failure;
  // A menu slides in. Safari clicks the place where the item was, so a moving menu can miss the click.
  if (scope === '[role=menu]') await until('still menu', () => run(`const menu = document.querySelector('[role=menu]');
    return !!menu && !menu.closest('.bp6-overlay').getAnimations({subtree: true}).some(({playState}) => playState === 'running');`));
  // A dialog grows while it opens, so a click can miss its button as well.
  if (scope === '.bp6-dialog') {
    let last;
    await until('still dialog', async () => {
      const place = await run(`const box = document.querySelector('.bp6-dialog')?.getBoundingClientRect(); return box && [box.x, box.y, box.width, box.height].join();`);
      const still = !!place && place === last;
      last = place;
      return still;
    });
  }
  await until('button ' + name, async () => {
    const element = await run(`
      const button = [...document.querySelectorAll(arguments[1])].flatMap(node => [...node.querySelectorAll('button,[role=menuitem]')])
        .find(node => !node.disabled && [node.innerText.trim(), node.getAttribute('aria-label')].includes(arguments[0]));
      button?.scrollIntoView({block: 'center'});
      return button;`, name, scope);
    if (!element) return false;
    try {await command('POST', session + '/element/' + Object.values(element)[0] + '/click');}
    catch (error) {
      // React can replace the button between the two requests. The click has not happened then.
      if (error.message.includes('stale element reference')) return false;
      failure = error;
    }
    return true;
  });
  if (failure) throw failure;
}

/** Sets a form control the way typing or choosing does, so that React sees the change. */
async function fill(selector, value) {
  await until('control ' + selector, () => run('return !!document.querySelector(arguments[0])', selector));
  await run(`const node = document.querySelector(arguments[0]);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, arguments[1]);
    node.dispatchEvent(new Event(node.localName === 'select' ? 'change' : 'input', {bubbles: true}));`, selector, value);
}

/** The first column is porosity in percent. */
async function addSubset(name, operator, bound) {
  await click('Actions: cp1251.csv', '.object-tree');
  await click('New subset', '[role=menu]');
  const form = 'form[aria-label="New subset"] ';
  await fill(form + '.dock-controls input', name);
  await click('Add filter', 'form[aria-label="New subset"]');
  await fill(form + '.explorer-controls label:nth-of-type(2) select', operator);
  await fill(form + '.explorer-controls input[inputmode=decimal]', bound);
  await click('Create subset');
  await until('subset ' + name, async () => await checked(name) === 'true');
}

const treeitem = `[...document.querySelectorAll('[role=treeitem]')].find(node => node.querySelector('.object-name').innerText === arguments[0])`;
const checked = name => run(`return ${treeitem}?.getAttribute('aria-checked')`, name);
async function check(name) {
  const box = await run(`return ${treeitem}.querySelector('.object-check')`, name);
  await command('POST', session + '/element/' + Object.values(box)[0] + '/click');
}

async function downloaded(name) {
  const path = join(downloads, name);
  await until('download ' + name, async () => (await stat(path)).size > 0);
  return path;
}

async function workflow() {
  const names = ['project.geolab.duckdb', 'geolab-table.csv', 'geolab-table-manifest.json'];
  for (const name of names) {
    if (await stat(join(downloads, name)).catch(() => undefined)) throw new Error('Move the existing file first: ' + join(downloads, name));
  }
  await until('Studio server', async () => (await fetch(studio)).ok);
  const created = await until('Safari session', () => command('POST', '/session', {capabilities: {alwaysMatch: {browserName: 'safari'}}}));
  session = '/session/' + created.sessionId;
  console.log('Safari ' + created.capabilities.browserVersion);
  await command('POST', session + '/window/rect', {width: 1440, height: 900});
  await command('POST', session + '/url', {url: studio + '/import'});
  console.log('capabilities', await run(`return {storage: !!navigator.storage?.getDirectory, picker: !!window.showSaveFilePicker,
    createWritable: !!globalThis.FileSystemFileHandle?.prototype.createWritable}`));

  await click('Try synthetic data', '#local-import');
  await click('Confirm and build chart', '#local-import');
  let stage = '';
  const plotted = () => until('φ–k chart', async () => {
    const next = await text('.project-area');
    if (next !== stage) console.log(new Date().toISOString(), JSON.stringify(stage = next));
    return (await text('[data-testid=dock-workspace] .chart-status')).includes('9 valid pairs');
  });
  await plotted();
  const status = message => until('project status: ' + message, async () => {
    const alert = await text('.project-area > [role=alert]');
    if (alert) throw new Error(alert);
    return (await text('.project-area > [role=status]')).startsWith(message);
  });
  await click('Save project');
  await status('Project file is ready');
  const project = await readFile(await downloaded(names[0]));
  if (project.subarray(8, 12).toString() !== 'DUCK') throw new Error('The exported project is not a DuckDB file.');
  console.log('project exported', project.length);

  const files = createServer((_, response) => response.writeHead(200, {'access-control-allow-origin': studio}).end(project));
  await new Promise(resolve => files.listen(filePort, '127.0.0.1', resolve));
  try {
    // A new page keeps nothing of the session, so everything comes from the file.
    for (let round = 1; round <= 2; round++) {
      console.log('round', round);
      await command('POST', session + '/url', {url: studio + '/import'});
      await until('open project button', () => run(`return [...document.querySelectorAll('.project-toolbar button')]
        .some(button => button.getAttribute('aria-label') === 'Open project' && !button.disabled)`));
      await run(`fetch(arguments[0]).then(response => response.arrayBuffer()).then(bytes => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], 'project.geolab.duckdb'));
        const input = document.querySelector('[data-testid=project-file-input]');
        input.files = transfer.files;
        input.dispatchEvent(new Event('change', {bubbles: true}));
      });`, 'http://127.0.0.1:' + filePort);
      await plotted();
    }
  } finally {files.closeAllConnections(); files.close();}
  const openNode = name => run(`${treeitem}.click()`, name);
  await openNode('Synthetic core sample');
  await until('project rows', async () => (await text('[data-testid=dock-panel-table]')).includes('9 / 9 rows'));
  console.log('project reopened with the same chart and rows');

  await click('Export table', '[data-testid=dock-panel-table]');
  await until('export dialog', () => run(`const select = [...document.querySelectorAll('[role=dialog] select')].find(node => [...node.options].some(option => option.value === 'traced'));
    if (!select) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'traced');
    select.dispatchEvent(new Event('change', {bubbles: true}));
    return true;`));
  await click('Export table', '[role=dialog]');
  const csv = await readFile(await downloaded(names[1]), 'utf8');
  if (csv.trim().split('\n').length !== 10) throw new Error('Unexpected table export: ' + csv.slice(0, 200));
  JSON.parse(await readFile(await downloaded(names[2]), 'utf8'));
  console.log('table and manifest exported');
  for (const name of names) await rm(join(downloads, name));

  // A Windows-1251 file goes from recognition to the first chart in the dark theme.
  await command('POST', session + '/url', {url: studio + '/import'});
  await click('Switch to dark theme');
  const bytes = [...'Пористость, %;Кпр, мД\n18,2;120\n12,5;0\n21,4;350\n'].map(char => {
    const code = char.codePointAt(0);
    return code >= 0x410 && code <= 0x44f ? code - 0x350 : code;
  });
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(arguments[0])], 'cp1251.csv'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`, bytes);
  await until('expected points', async () => (await text('.import-outcome')).includes('Points on the chart: 2 of 3'));
  if (!(await text('.import-format')).includes('Windows-1251 is an assumption')) throw new Error('The encoding is not reported.');
  await click('Confirm and build chart', '#local-import');
  await until('imported chart', async () => (await text('[data-testid=dock-workspace] .chart-status')).includes('2 valid pairs; 1 excluded'));
  console.log('Windows-1251 file imported and plotted');

  // Two subsets, an own set of the second chart beside the first one, and a category.
  await addSubset('Tight', 'gte', '15');
  await addSubset('Good', 'gte', '20');
  // The right chart is marked, because both columns contain the same buttons.
  const counts = () => run(`return [...document.querySelectorAll('[data-testid=dock-panel-crossplot]')].filter(node => getComputedStyle(node).visibility === 'visible' && node.offsetParent)
    .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
    .map((node, index) => {node.toggleAttribute('data-right', index > 0); return node;}).map(node => node.querySelector('[role=group][aria-label="Chart data"] [role=status]').innerText.trim())`);
  const charts = expected => until('charts with ' + expected, async () => JSON.stringify(await counts()) === JSON.stringify(expected));
  await check('Good');
  await charts(['2 of 3 records']);
  await click('Add tab', '[data-testid=dock-workspace]');
  await click('Crossplot', '[role=menu]');
  await until('second crossplot', () => run('return !!document.querySelector(\'[aria-label="Tab actions: Crossplot 2"]\')'));
  await click('Tab actions: Crossplot 2');
  await click('Place on the right');
  await charts(['2 of 3 records', '2 of 3 records']);
  const right = '[data-testid=dock-panel-crossplot][data-right]';
  await click('Own set', right);
  await check('Tight');
  await check('Good');
  await charts(['2 of 3 records', '1 of 3 records']);
  await click('Chart settings', right);
  await click('Select all plotted rows', right);
  await click('Close chart settings', right);
  await click('Assign category', right);
  await fill('form[aria-label="New category"] input:not([type=color])', 'Reservoir');
  // A click on a form that still moves can miss its button.
  await until('still form', () => run(`return !document.querySelector('form[aria-label="New category"]').closest('.bp6-overlay').getAnimations({subtree: true}).some(({playState}) => playState === 'running')`));
  await click('Create and assign');
  await until('category in the tree', async () => await checked('Reservoir') === 'true');
  await check('Reservoir');
  await until('gray category', async () => await checked('Reservoir') === 'false');
  await charts(['2 of 3 records', '1 of 3 records']);
  console.log('two charts keep different sets, the category is off');

  // A closed chart stays in the tree and returns with its own set. A deleted one returns after undo.
  await click('Close Crossplot 2');
  await charts(['2 of 3 records']);
  await openNode('Crossplot 2');
  await charts(['1 of 3 records']);
  await click('Actions: Crossplot 2', '.object-tree');
  await click('Delete', '[role=menu]');
  await charts(['2 of 3 records']);
  await click('Undo', '.object-undo');
  await charts(['1 of 3 records']);
  await openNode('cp1251.csv');
  await until('table of the dataset', () => run(`return !![...document.querySelectorAll('[data-testid=dock-panel-table]')].find(node => getComputedStyle(node).visibility === 'visible')`));
  console.log('a closed and a deleted chart return with their own set');
  // Charts of two datasets stand on one screen. A closed one returns to it.
  await run(`document.querySelector('.object-panel a[href="/import"]').click()`);
  await until('import page', () => run(`return !!document.querySelector('#local-import')?.offsetWidth`));
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File(['a;b\\n1;2\\n3;4\\n5;6\\n7;8'], 'second.csv'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`);
  await click('Confirm and build chart', '#local-import');
  await until('chart of the second table', () => run(`return !!${treeitem}`, 'Crossplot 3'));
  /** A submenu opens when the pointer enters its item and closes when a menu that still moves slips away from it. */
  const put = async (chart, place) => {
    await until('closed menus', () => run('return !document.querySelector(\'[role=menu]\')'));
    await click('Actions: ' + chart, '.object-tree');
    await until('submenu', async () => {
      await command('POST', session + '/actions', {actions: [{type: 'pointer', id: 'mouse', actions: [{type: 'pointerMove', duration: 0, x: 1, y: 1}]}]});
      await click('Put on a screen', '[role=menu]');
      await wait(400);
      return run(`return !!document.querySelector('[role=menu] [role=menu]')`);
    });
    await until('submenu item ' + place, () => run(`const item = [...document.querySelectorAll('[role=menu] [role=menu] [role=menuitem]')].find(node => node.innerText.trim() === arguments[0]);
      item?.click();
      return !!item;`, place));
  };
  await put('Crossplot 3', 'New screen');
  await until('new screen', async () => (await run(`return [...document.querySelectorAll('.workspace-heading h2')].find(node => node.offsetWidth)?.innerText`)) === 'Screen 1');
  await put('Crossplot 1', 'Screen 1');
  await until('both charts in the menu', () => run('return !!document.querySelector(\'.source-workspace:not([hidden]) [aria-label="Tab actions: Crossplot 1"]\')'));
  await click('Tab actions: Crossplot 1', '.source-workspace:not([hidden])');
  await click('Place below', '[role=menu]');
  await charts(['4 of 4 records', '3 of 3 records']);
  await click('Close Crossplot 3', '.source-workspace:not([hidden])');
  await charts(['3 of 3 records']);
  await openNode('Crossplot 3');
  await charts(['4 of 4 records']);
  console.log('two datasets on one screen');

  // A J-function model calculates in the Python worker, and its button draws a chart.
  const samples = ['sample;phi;k;pc;sw', ...[[20, 200], [15, 20], [10, 2]].flatMap(([phi, k], sample) =>
    [1, 0.7, 0.4, 0.2].map((sw, step) => [`S${sample + 1}`, phi, k, (2 ** step * 30 * Math.sqrt(phi / k)).toFixed(3), sw * 100].join(';')))].join('\n');
  await run(`document.querySelector('.object-panel a[href="/import"]').click()`);
  await until('import page', () => run(`return !!document.querySelector('#local-import input[type=file]')`));
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File([arguments[0]], 'samples.csv'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`, samples);
  const select = (label, value, scope) => until('choice ' + label, () => run(`const node = [...document.querySelectorAll(arguments[2] + ' select')].find(node => node.offsetWidth &&
      (node.getAttribute('aria-label') ?? document.querySelector('label[for="' + node.id + '"]')?.innerText ?? node.closest('label')?.firstChild.textContent) === arguments[0]);
    if (![...node?.options ?? []].some(option => option.value === arguments[1])) return false;
    node.value = arguments[1];
    node.dispatchEvent(new Event('change', {bubbles: true}));
    return true;`, label, value, scope));
  for (const [column, quantity, unit] of [['phi', 'porosity_fraction', '%'], ['k', 'absolute_permeability_m2', 'mD'], ['pc', 'capillary_pressure_pa', 'kPa'], ['sw', 'water_saturation_fraction', '%']]) {
    await select(column + ' quantity', quantity, '#local-import');
    await select(column + ' source unit', unit, '#local-import');
  }
  await click('Confirm and build chart', '#local-import');
  await charts(['12 of 12 records']);
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('model catalog', () => run(`const button = document.querySelector('button[aria-label="Create: J-function"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const page = '[data-testid=dock-panel-model]';
  await select('Fluids', 'air-water', page);
  await until('confirmed conditions', () => run(`const box = [...document.querySelectorAll(arguments[0] + ' .check')].find(node => node.innerText.includes('The conditions fit'))?.querySelector('input');
    box?.click();
    return !!box;`, page));
  await until('fitted forms', () => run(`return document.querySelectorAll(arguments[0] + ' .model-fits > tbody > tr').length === 3`, page), 60000);
  await click('J and saturation', page);
  await until('chart of the model', async () => (await text('.dock-panel[aria-label="J and saturation · J-function 1"]')).includes('Calculated by the model: J-function 1 · 12 rows'));
  await click('Check the prediction', page);
  await until('prediction for new core', () => run(`return document.querySelectorAll(arguments[0] + ' .model-prediction > tbody > tr').length === 3`, page), 60000);
  console.log('model calculated, drawn and checked on left out samples');

  const fillModel = async (page, fields, confirm = true) => {
    for (const [label, value] of fields) await until(label, () => run(`const [page, name, value] = arguments;
      const field = document.getElementById([...document.querySelectorAll(page + ' label[for]')].find(label => label.textContent === name)?.htmlFor);
      if (!field) return false;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
      field.dispatchEvent(new Event(field.matches('select') ? 'change' : 'input', {bubbles: true}));
      return true;`, page, label, value));
    if (confirm) await until('confirmed values', () => run(`const box = document.querySelector(arguments[0] + ' .check input');
      box?.click();
      return !!box;`, page));
  };
  // The same table divided by FZI. Every step repeats the sample, which is not a conflict.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('permeability in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Permeability by FZI"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const core = '.dock-panel[aria-label="Permeability by FZI 1"]';
  await until('page of the permeability', () => run(`return !!document.querySelector(arguments[0] + ' .model-limits input')`, core));
  await fillModel(core, [['Limits of FZI, µm', '2']]);
  await until('classes', () => run(`return document.querySelectorAll(arguments[0] + ' .model-classes tbody tr').length === 4`, core), 60000);
  await click('Permeability and porosity', core);
  await until('chart of the classes', async () => (await text('.dock-panel[aria-label="Permeability and porosity · Permeability by FZI 1"]')).includes('3 rows'));
  await click('Make subsets by classes', core);
  await until('subsets by classes', async () => (await text(core)).includes('The subsets match the classes.'));
  console.log('core divided by FZI and drawn');

  // Shale volume reads a LAS file. Its depth plot draws a calculated curve beside the one of the file.
  const las = ['~Version', 'VERS. 2.0 : version', 'WRAP. NO : one line', '~Well', 'NULL. -999.25 : null', 'WELL. Synthetic 1 : well', '~Curve', 'DEPT.M : Depth', 'GR.GAPI : Gamma ray', 'RHOB.G/CC : Bulk density', 'RT.OHMM : Deep resistivity', 'TPHI.PU : NMR porosity', 'BVI.PU : Bound fluid', 'T2LM.MS : Mean T2', '~A',
    ...Array.from({length: 201}, (_, i) => `${1000 + i / 2} ${(80 - 60 * Math.cos(i / 20)).toFixed(2)} ${(2.35 + .05 * Math.sin(i / 9)).toFixed(3)} ${(4 + 2 * Math.sin(i / 15)).toFixed(3)} ${(20 + 3 * Math.sin(i / 9)).toFixed(2)} ${(6 + 2 * Math.cos(i / 20)).toFixed(2)} ${(40 + 20 * Math.sin(i / 9)).toFixed(1)}`)].join('\n');
  await run(`document.querySelector('.object-panel a[href="/import"]').click()`);
  await until('import page again', () => run(`return !!document.querySelector('#local-import input[type=file]')?.closest('#local-import').offsetWidth`));
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File([arguments[0]], 'well.las'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`, las);
  await click('Add and open the logs', '[data-testid=las-import]');
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('shale volume in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Shale volume"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const shale = '.dock-panel[aria-label="Shale volume 1"]';
  await click('Use as the lines', shale);
  await until('confirmed lines', () => run(`const box = [...document.querySelectorAll(arguments[0] + ' .check')].find(node => node.innerText.includes('The lines fit'))?.querySelector('input');
    box?.click();
    return !!box;`, shale));
  await until('shale volume', () => run(`return document.querySelectorAll(arguments[0] + ' .model-shale tbody td').length === 3`, shale), 60000);
  await click('Depth plot', shale);
  await until('depth plot of the model', async () => (await text('.dock-panel[aria-label="Depth plot · Shale volume 1"]')).includes('Calculated by the model: Shale volume 1'));
  console.log('shale volume calculated and drawn');

  // Porosity takes the result of the shale volume model.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('porosity in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Density porosity"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const porosity = '.dock-panel[aria-label="Density porosity 1"]';
  // Safari leaves the options of a select out of innerText.
  await until('page of the porosity', () => run(`return [...document.querySelectorAll(arguments[0] + ' select')].some(field => field.selectedOptions[0]?.textContent === 'Model: Shale volume 1')`, porosity));
  await fillModel(porosity, [['Rock', 'sandstone'], ['Fluid', 'fresh'], ['Shale density, g/cm³', '2.45']]);
  await until('porosity', () => run(`return document.querySelectorAll(arguments[0] + ' .model-porosity tbody td').length === 8`, porosity), 60000);
  await click('Depth plot', porosity);
  await until('depth plot of the porosity', async () => (await text('.dock-panel[aria-label="Depth plot · Density porosity 1"]')).includes('PHIE'));
  console.log('porosity calculated after shale volume and drawn');

  // Own formulas are calculated at once from a curve of the file and a result of a model.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('calculation in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Curve calculation"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const formulas = '.dock-panel[aria-label="Curve calculation 1"]';
  await until('text of the formulas', () => run(`const field = document.querySelector(arguments[0] + ' textarea');
    if (!field) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, 'phi = (2.65 - RHOB) / 1.65\\nsum = phi + Vsh');
    field.dispatchEvent(new Event('input', {bubbles: true}));
    return true;`, formulas));
  await until('curves by own formulas', () => run(`return [...document.querySelectorAll(arguments[0] + ' [data-testid=formula-results] tbody tr')].map(row => row.cells[3].textContent).join()`, formulas).then(found => found === '201,201'));
  await click('Depth plot', formulas);
  await until('depth plot of own formulas', async () => (await text('.dock-panel[aria-label="Depth plot · Curve calculation 1"]')).includes('phi'));
  console.log('curves calculated by own formulas and drawn');

  // Water saturation takes both results.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('water saturation in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Water saturation"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const saturation = '.dock-panel[aria-label="Water saturation 1"]';
  await until('page of the saturation', () => run(`return [...document.querySelectorAll(arguments[0] + ' select')].some(field => field.selectedOptions[0]?.textContent === 'Model: Density porosity 1')`, saturation));
  await fillModel(saturation, [['Equation', 'simandoux'], ['Water resistivity Rw, Ω·m', '0.07'], ['Shale resistivity, Ω·m', '3']]);
  await until('saturation', () => run(`return document.querySelectorAll(arguments[0] + ' .model-saturation tbody td').length === 4`, saturation), 60000);
  await click('Pickett plot', saturation);
  await until('Pickett plot', () => run(`return !!document.querySelector('.dock-panel[aria-label="Pickett plot · Water saturation 1"] canvas')`));
  console.log('saturation calculated after porosity and drawn');

  // Permeability along the log takes a class of core and the same porosity.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('permeability along the log in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Permeability along the log"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const flow = '.dock-panel[aria-label="Permeability along the log 1"]';
  const rock = await until('classes of core', () => run(`return [...document.querySelectorAll(arguments[0] + ' option')].find(option => option.textContent.startsWith('FZI '))?.value`, flow));
  await fillModel(flow, [['Class of the rock', rock]]);
  await until('permeability', () => run(`return document.querySelectorAll(arguments[0] + ' .model-flow tbody td').length === 4`, flow), 60000);
  await click('Depth plot', flow);
  await until('depth plot of the permeability', async () => (await text('.dock-panel[aria-label="Depth plot · Permeability along the log 1"]')).includes('PERM_OUT'));
  console.log('permeability along the log calculated and drawn');

  // The NMR curves of the same file give another permeability.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('permeability by NMR in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Permeability by Timur and Coates"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const nmr = '.dock-panel[aria-label="Permeability by Timur and Coates 1"]';
  await until('curves of NMR', () => run(`return [...document.querySelectorAll(arguments[0] + ' select')].some(field => field.selectedOptions[0]?.textContent === 'BVI, PU')`, nmr));
  await fillModel(nmr, [['Which porosity', 'total'], ['Usual values', 'sandstone']]);
  await until('permeability by NMR', () => run(`return document.querySelectorAll(arguments[0] + ' .model-flow tbody td').length === 12`, nmr), 60000);
  await click('Depth plot', nmr);
  await until('depth plot of NMR', async () => (await text('.dock-panel[aria-label="Depth plot · Permeability by Timur and Coates 1"]')).includes('PERM_TC'));
  console.log('permeability by NMR calculated and drawn');

  // SDR reads the same file, and its page compares it with the first model.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('SDR in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Permeability by SDR"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const sdr = '.dock-panel[aria-label="Permeability by SDR 2"]';
  await until('curve of mean T2', () => run(`return [...document.querySelectorAll(arguments[0] + ' select')].some(field => field.selectedOptions[0]?.textContent === 'T2LM, MS')`, sdr));
  await fillModel(sdr, [['Which porosity', 'total'], ['Usual values', 'sandstone']]);
  await until('permeability by SDR', () => run(`return document.querySelectorAll(arguments[0] + ' .model-flow tbody td').length === 12`, sdr), 60000);
  await click('Compare with: Permeability by Timur and Coates 1', sdr);
  await until('two permeabilities on one chart', async () => (await text('.dock-panel[aria-label="Compare with: Permeability by Timur and Coates 1 · Permeability by SDR 2"]')).includes('201 rows'));
  console.log('permeability by SDR calculated and compared');

  // Gamma ray and density are enough for the volumes.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('joint model in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Joint log interpretation"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const joint = '.dock-panel[aria-label="Joint log interpretation 1"]';
  // Without resistivity the only box on the page confirms the values.
  await fillModel(joint, [['Resistivity curve', '0'], ['Rock: usual values', 'sandstone'], ['Fluid: usual values', 'fresh']], false);
  for (const [label, value] of [['Rock: Gamma ray', '20'], ['Shale: Gamma ray', '140'], ['Shale: Density', '2.45']]) await until(label, () => run(`const field = document.querySelector(arguments[0] + ' input[aria-label="' + arguments[1] + '"]');
    if (!field) return false;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, arguments[2]);
    field.dispatchEvent(new Event('input', {bubbles: true}));
    return true;`, joint, label, value));
  await until('confirmed joint model', () => run(`const box = [...document.querySelectorAll(arguments[0] + ' label.check')].find(label => label.textContent.includes('The values fit this interval'))?.querySelector('input');
    if (!box) return false;
    if (!box.checked) box.click();
    return box.checked;`, joint));
  await until('volumes', () => run(`return document.querySelectorAll(arguments[0] + ' .model-volumes tbody tr').length === 2`, joint), 60000);
  await click('Plot of volumes', joint);
  await until('plot of volumes', async () => (await text('.dock-panel[aria-label="Plot of volumes · Joint log interpretation 1"]')).includes('VROCK'));
  console.log('joint model of logs calculated and drawn');

  // A chain creates the three models at once. Numbers are set on their pages and confirmed on the page of the chain.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('chain in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Log interpretation"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const chain = '.dock-panel[aria-label="Log interpretation 1"]';
  for (const [name, title, fields] of [['Shale volume', 'Shale volume 2', [['Clean line, gAPI', '20'], ['Shale line, gAPI', '140']]],
    ['Porosity', 'Density porosity 2', [['Matrix density, g/cm³', '2.65'], ['Fluid density, g/cm³', '1'], ['Shale density, g/cm³', '2.45']]], ['Water saturation', 'Water saturation 2', [['Water resistivity Rw, Ω·m', '0.07']]]]) {
    await until('step ' + name, () => run(`const button = document.querySelector(arguments[0] + ' button[aria-label="Open the model: ' + arguments[1] + '"]');
      if (!button?.offsetWidth) return false;
      button.click();
      return true;`, chain, name));
    await fillModel(`.dock-panel[aria-label="${title}"]`, fields, false);
    await click('Change in the chain', `.dock-panel[aria-label="${title}"]`);
    await until('confirmed step ' + name, () => run(`const box = document.querySelector(arguments[0] + ' [role=group][aria-label="' + arguments[1] + '"] .check input:not([disabled]):not(:checked)');
      if (!box?.offsetParent) return false;
      box.click();
      return true;`, chain, name));
  }
  await until('result of the chain', () => run(`return document.querySelectorAll(arguments[0] + ' .chain-result tbody tr').length === 3`, chain), 60000);
  await click('Depth plot of the chain', chain);
  await until('depth plot of the chain', async () => (await text('.dock-panel[aria-label="Depth plot of the chain · Log interpretation 1"]')).includes('PHIE'));
  console.log('chain of three models calculated and drawn');
  await click('Make a copy', chain);
  const variant = '.dock-panel[aria-label="Log interpretation 2"]';
  await until('result of the copy', () => run(`return document.querySelectorAll(arguments[0] + ' .chain-result tbody tr').length === 3`, variant));
  await click('Compare with: Log interpretation 1', variant);
  await until('two chains on one plot', () => run(`return document.querySelectorAll('.dock-panel[aria-label="Compare with: Log interpretation 1 · Log interpretation 2"] .track-chain').length === 6`));
  console.log('chain copied and compared');

  // Relative permeability is drawn from typed parameters, without measurements.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('relative permeability in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Relative permeability by Corey"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const corey = '.dock-panel[aria-label="Relative permeability by Corey 1"]';
  await until('parameters by hand', () => run(`const choice = document.querySelectorAll(arguments[0] + ' input[type=radio]')[1];
    choice?.click();
    return !!choice;`, corey));
  await fillModel(corey, [['Pair of phases', 'water-oil'], ['Residual saturation: water, %', '20'], ['Residual saturation: oil, %', '25'], ['End of the curve: water', '0.3'],
    ['End of the curve: oil', '1'], ['Exponent n: water', '3'], ['Exponent n: oil', '2']], false);
  await until('curves by Corey', () => run(`return [...document.querySelectorAll(arguments[0] + ' .model-charts button')].some(button => !button.disabled)`, corey), 60000);
  await click('Relative permeability', corey);
  await until('chart of relative permeability', async () => (await text('.dock-panel[aria-label="Relative permeability · Relative permeability by Corey 1"]')).includes('210 rows'));
  console.log('relative permeability calculated and drawn');

  // LET has three parameters for each phase.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('LET in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Relative permeability by LET"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const flexible = '.dock-panel[aria-label="Relative permeability by LET 2"]';
  await until('parameters of LET by hand', () => run(`const choice = document.querySelectorAll(arguments[0] + ' input[type=radio]')[1];
    choice?.click();
    return !!choice;`, flexible));
  await fillModel(flexible, [['Pair of phases', 'water-oil'], ['Residual saturation: water, %', '20'], ['Residual saturation: oil, %', '25'], ['End of the curve: water', '0.3'], ['End of the curve: oil', '1'],
    ['L: water', '3'], ['E: water', '4'], ['T: water', '1.5'], ['L: oil', '2'], ['E: oil', '1'], ['T: oil', '2']], false);
  await until('curves by LET', () => run(`return [...document.querySelectorAll(arguments[0] + ' .model-charts button')].some(button => !button.disabled)`, flexible), 60000);
  await click('Relative permeability', flexible);
  await until('chart of LET', async () => (await text('.dock-panel[aria-label="Relative permeability · Relative permeability by LET 2"]')).includes('210 rows'));
  console.log('relative permeability by LET calculated and drawn');

  // Two measured samples share one curve, and each of them is predicted by the other.
  const kr = ['plug;sw;krw;kro', ...[['A', 3], ['B', 3.4]].flatMap(([name, n]) => [0, .2, .4, .6, .8, 1].map(share =>
    [name, 20 + 50 * share, (.4 * share ** n).toPrecision(6), (.9 * (1 - share) ** 2).toPrecision(6)].join(';')))].join('\n');
  await run(`document.querySelector('.object-panel a[href="/import"]').click()`);
  await until('import page for kr', () => run(`return !!document.querySelector('#local-import')?.offsetWidth`));
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File([arguments[0]], 'kr.csv'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`, kr);
  // The previous file has a column with the same name and stays on the page while this one is read.
  await until('columns of kr', async () => (await text('#local-import .import-file')).includes('kr.csv'));
  for (const [column, quantity, unit] of [['sw', 'water_saturation_fraction', '%'], ['krw', 'relative_permeability_fraction', 'fraction'], ['kro', 'relative_permeability_fraction', 'fraction']]) {
    await select(column + ' quantity', quantity, '#local-import');
    await select(column + ' source unit', unit, '#local-import');
  }
  await click('Confirm and build chart', '#local-import');
  await until('kr in the tree', () => run(`return !!${treeitem}`, 'kr.csv'));
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('Corey in the catalog again', () => run(`const button = document.querySelector('button[aria-label="Create: Relative permeability by Corey"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  const measured = '.dock-panel[aria-label="Relative permeability by Corey 3"]';
  await fillModel(measured, [['Pair of phases', 'water-oil'], ['Saturation in the data', '1'], ['Values are divided by', 'absolute']], false);
  await click('Take all from the last points', measured);
  for (const label of ['The phases and the end points fit my data', 'Fit one curve to all samples']) await until(label, () => run(`const box = [...document.querySelectorAll(arguments[0] + ' label.check')].find(label => label.textContent === arguments[1])?.querySelector('input');
    if (box && !box.checked) box.click();
    return !!box;`, measured, label));
  await until('common curves', () => run(`return document.querySelectorAll(arguments[0] + ' .model-common tbody tr').length === 2`, measured), 60000);
  await click('Common curve of the samples', measured);
  await until('chart of the common curve', async () => (await text('.dock-panel[aria-label="Common curve of the samples · Relative permeability by Corey 3"]')).includes('16 rows'));
  console.log('common curve of relative permeability calculated and drawn');

  // Core of a rock with C of 20 gives this number back.
  const plugs = ['depth;k', ...Array.from({length: 8}, (_, index) => {
    const i = 10 + index * 25, porosity = Number((20 + 3 * Math.sin(i / 9)).toFixed(2)), bound = Number((6 + 2 * Math.cos(i / 20)).toFixed(2));
    return `${1000 + i / 2};${((porosity / 20) ** 4 * ((porosity - bound) / bound) ** 2).toPrecision(5)}`;
  })].join('\n');
  await run(`document.querySelector('.object-panel a[href="/import"]').click()`);
  await until('import page for core', () => run(`return !!document.querySelector('#local-import')?.offsetWidth`));
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File([arguments[0]], 'plugs.csv'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`, plugs);
  for (const [column, quantity, unit] of [['depth', 'depth_m', 'm'], ['k', 'absolute_permeability_m2', 'mD']]) {
    await select(column + ' quantity', quantity, '#local-import');
    await select(column + ' source unit', unit, '#local-import');
  }
  await click('Confirm and build chart', '#local-import');
  await until('core in the tree', () => run(`return !!${treeitem}`, 'plugs.csv'));
  await openNode('Permeability by Timur and Coates 1');
  await click('Choose core', nmr);
  await select('Core dataset', await until('core for the model', () => run(`return [...document.querySelectorAll(arguments[0] + ' .track-link option')].find(option => option.textContent === 'plugs.csv')?.value`, nmr)), nmr + ' .track-link');
  await select('Well column', '', nmr + ' .track-link');
  await click('Confirm and show core', nmr);
  await click('Apply C = 20', nmr);
  await until('coefficient from core', async () => (await text(nmr)).includes('C is fitted to core: plugs.csv, samples: 8.'));
  await click('Permeability and core', nmr);
  await until('core against the curve', async () => (await text('.dock-panel[aria-label="Permeability and core · Permeability by Timur and Coates 1"]')).includes('8 rows'));
  console.log('coefficient fitted to core and applied');
  await openNode('Crossplot 3');
  await charts(['4 of 4 records']);

  // Leaving the page without saving keeps a copy of the work in browser storage.
  await wait(3500);
  await command('POST', session + '/url', {url: studio + '/import'});
  await click('Restore', '.project-recovery');
  await charts(['4 of 4 records']);
  if (await run(`return !${treeitem}`, 'Crossplot 2')) throw new Error('The restored tree misses a chart.');
  if (!(await text('.object-panel')).includes('Not saved')) throw new Error('The restored work is not marked as unsaved.');
  console.log('unsaved work restored after leaving the page');

  // A LAS file is read in a worker and drawn as depth tracks.
  await command('POST', session + '/url', {url: studio + '/import'});
  await until('import page', () => run(`return !!document.querySelector('#local-import input[type=file]')`));
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File([arguments[0]], 'well.las'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`,
  ['~V', 'VERS. 2.0 :', 'WRAP. NO :', '~W', 'NULL. -999.25 :', 'WELL. Synthetic :', '~C', 'DEPT.M :', 'GR.GAPI :', 'RT.OHMM :', '~A',
    ...Array.from({length: 2000}, (_, index) => `${1000 + index / 10} ${60 + index % 50} ${index % 9 ? 10 : -999.25}`)].join('\n'));
  await click('Add and open the logs', '#local-import');
  const canvas = await until('depth tracks', () => run(`const canvas = document.querySelector('[data-testid=dock-panel-tracks] .track-canvas canvas');
    return canvas?.width > 0 && {width: canvas.width, height: canvas.height, ratio: devicePixelRatio, window: [innerWidth, innerHeight]};`));
  console.log('track canvas', canvas);
  if (canvas.height > canvas.window[1] * canvas.ratio) throw new Error('The tracks outgrow the window.');
  // Safari on the CI machine paints nothing, text included, so this run checks readings and not pixels.
  await run(`document.querySelector('[data-testid=dock-panel-tracks] .track-plot').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}));`);
  // The cursor starts in the middle of 1000–1199.9 m and moves by 1 % of the interval: the reading at 1101.9 m is 79.
  await until('cursor reading', async () => (await text('[data-testid=dock-panel-tracks] .track-legend')).includes('79 @ 1,101.9'));
  if (!(await text('[data-testid=dock-panel-tracks]')).includes('RT')) throw new Error('The resistivity track is missing.');
  console.log('LAS file imported and read at the cursor');

  // Bed boundaries are added, dragged and merged by a real pointer.
  const own = '[data-testid=dock-panel-tracks]';
  await click('Bed boundaries', own);
  const box = await run(`const plot = document.querySelector(arguments[0] + ' .track-plot');
    plot.scrollIntoView({block: 'center'});
    const {left, top, width, height} = plot.getBoundingClientRect();
    return {x: Math.round(left + width * .6), column: Math.round(left + 100), top, height};`, own);
  const point = (type, rest = {}) => ({type, ...rest}), to = (x, share, duration = 0) => point('pointerMove', {duration, x, y: Math.round(box.top + 8 + share * (box.height - 16)), origin: 'viewport'});
  /** Safari sometimes stands still for about 16 s, and a gesture can be lost then. It is repeated only when the page did not receive it. */
  const pointer = async actions => {
    const last = actions.findLast(({type}) => type === 'pointerMove');
    for (let attempt = 1; ; attempt++) {
      await run(`window.gesture = [];
        window.noteGesture ??= ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => window.addEventListener(type,
          event => window.gesture.push([type, Math.round(event.clientX), Math.round(event.clientY), event.buttons, event.target.closest?.('[data-testid]')?.dataset.testid]), true)) ?? true;`);
      const start = Date.now();
      await command('POST', session + '/actions', {actions: [{type: 'pointer', id: 'mouse', parameters: {pointerType: 'mouse'}, actions}]});
      const seen = await run('return window.gesture'), time = Date.now() - start;
      const whole = seen.some(([type]) => type === 'pointerdown') && seen.some(([type, x, y]) => type === 'pointerup' && Math.abs(x - last.x) <= 1 && Math.abs(y - last.y) <= 1);
      if (time > 3000 || !whole) console.log('gesture', {time, whole, attempt, seen: JSON.stringify(seen)});
      gestures.push(JSON.stringify(seen));
      if (whole) return;
      await command('DELETE', session + '/actions');
      if (attempt === 3) throw new Error('Safari did not deliver a gesture to the page.');
    }
  };
  const down = point('pointerDown', {button: 0}), up = point('pointerUp', {button: 0});
  const boundaries = () => run(`return [...document.querySelectorAll(arguments[0] + ' .pick-line:not(.pick-ghost)')].map(line => Number(line.dataset.depth))`, own);
  for (const share of [.2, .5, .8]) await pointer([to(box.x, share), down, up]);
  await until('three boundaries', async () => (await boundaries()).length === 3);
  const placeOf = depth => (depth - 1000) / 199.9, [upper, middle, lower] = await boundaries();
  await pointer([to(box.x, placeOf(middle)), down, to(box.x, placeOf(middle) - .05, 100), to(box.x, placeOf(middle) - .12, 200), up]);
  await until('a moved boundary', async () => {const now = await boundaries(); return now[0] === upper && now[2] === lower && middle - now[1] > 10;});
  const moved = (await boundaries())[1];
  await pointer([to(box.column, placeOf((upper + moved) / 2)), down, up]);
  await until('the list of rocks', () => run('return !!document.querySelector(".rock-list")'));
  await run(`[...document.querySelectorAll('.rock-list [role=option] > *')].find(item => item.textContent === 'Sandstone').click()`);
  await until('a rock in the column', () => run(`return document.querySelector(arguments[0] + ' .pick-bed')?.dataset.rock === 'sandstone'`, own));
  await pointer([to(box.x, placeOf(moved)), down, to(box.x, placeOf(moved) + .1, 100), to(box.x, placeOf(lower), 200), up]);
  await until('merged boundaries', async () => (await boundaries()).length === 2);
  console.log('bed boundaries added, dragged and merged');

  // A reading moves to the sides.
  await click('Readings', own);
  await click('GR', own);
  const line = kind => run(`const path = document.querySelector(arguments[0] + ' .reading-' + arguments[1]);
    if (!path) return null;
    path.closest('.track-plot').scrollIntoView({block: 'center'});
    const [x, y, end] = path.getAttribute('d').slice(1).split(/[ VM]/).map(Number), {left, top} = path.ownerSVGElement.getBoundingClientRect();
    return {x: Math.round(left + x), y: Math.round(top + (y + end) / 2)};`, own, kind);
  await until('a reading', () => line('taken'));
  const taken = await line('taken'), side = (by, duration = 0) => point('pointerMove', {duration, x: taken.x + by, y: taken.y, origin: 'viewport'});
  await pointer([side(0), down, side(-10, 100), side(-25, 200), up]);
  await until('a reading moved by hand', async () => {const now = await line('manual'); return now && Math.abs(now.x - taken.x + 25) <= 2;});
  console.log('a reading moved by hand');

  // A tie moves a curve along the well.
  await click('Depth match', own);
  await click('GR', own);
  const tie = () => run(`const path = document.querySelector(arguments[0] + ' .match-tie:not(.match-ghost)'), layer = document.querySelector('[data-testid=match-layer]');
    if (!layer) return null;
    layer.scrollIntoView({block: 'center'});
    const {left, top, width, height} = layer.getBoundingClientRect();
    return {x: Math.round(left + width * .6), top, height, count: path ? 1 : 0, shift: Number(path?.dataset.shift ?? 0)};`, own);
  await until('the layer of the match', tie);
  const area = await tie(), down2 = (share, duration = 0) => point('pointerMove', {duration, x: area.x, y: Math.round(area.top + 8 + share * (area.height - 16)), origin: 'viewport'});
  await pointer([down2(.4), down, up]);
  await until('a tie', async () => (await tie()).count === 1);
  await pointer([down2(.4), down, down2(.44, 100), down2(.5, 200), up]);
  // A tenth of 199.9 m, as precise as a pixel.
  await until('a moved tie', async () => Math.abs((await tie()).shift - 20) < 1.5);
  await until('a label of the shift', async () => (await text(own + ' .track-legend')).includes('Shifted by +'));
  console.log('a curve matched by a tie');

  // The top of a horizon is put by a click and dragged.
  await click('Stratigraphy', own);
  await select('Horizon', 'upper-triassic', own);
  const top = () => run(`const layer = document.querySelector(arguments[0] + ' [data-testid=strata-layer]'), line = layer?.querySelector('.strata-top:not(.strata-ghost)');
    if (!layer) return null;
    layer.scrollIntoView({block: 'center'});
    const box = layer.getBoundingClientRect();
    return {x: Math.round(box.left + box.width * .6), top: box.top, height: box.height, depth: line ? Number(line.dataset.depth) : null};`, own);
  await until('the layer of the tops', top);
  const ages = await top(), toTop = (share, duration = 0) => point('pointerMove', {duration, x: ages.x, y: Math.round(ages.top + 8 + share * (ages.height - 16)), origin: 'viewport'});
  await pointer([toTop(.3), down, up]);
  await until('a top', async () => (await top()).depth !== null);
  const first = await top(), share = .3;
  await pointer([toTop(share), down, toTop(share + .05, 100), toTop(share + .2, 200), up]);
  // A fifth of 199.9 m. The curve may attract both places by a metre.
  await until('a moved top', async () => Math.abs((await top()).depth - first.depth - 40) < 3.5);
  await until('the column of ages', () => run(`return document.querySelector(arguments[0] + ' .strata-unit')?.dataset.unit === 'upper-triassic'`, own));
  await click('View', own);
  console.log('the top of a horizon put and dragged');

  // A model reads the value of the bed that was moved by hand above.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('shale volume by beds in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Shale volume"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  await until('readings as the source', () => run(`const option = [...document.querySelectorAll(arguments[0] + ' option')].find(item => item.textContent.startsWith('Readings: '));
    if (!option) return false;
    const field = option.closest('select');
    field.value = option.value;
    field.dispatchEvent(new Event('change', {bubbles: true}));
    return true;`, shale));
  await until('a value set by hand in the model', async () => (await text(shale + ' [data-testid=model-beds]')).includes('Values set by hand: 1.'));
  await fillModel(shale, [['Clean line, gAPI', '10'], ['Shale line, gAPI', '200']]);
  await until('shale volume by beds', async () => (await text(shale)).includes('Calculated beds: 1.'), 60000);
  await click('Depth plot', shale);
  await until('depth plot by beds', async () => (await text('.dock-panel[aria-label="Depth plot · Shale volume 1"]')).includes('One value for a bed'));
  console.log('shale volume calculated by beds and drawn');

  // A function of a bed takes the only division of the file at once.
  await run(`document.querySelector('button[aria-label="New model"]').click()`);
  await until('calculation by beds in the catalog', () => run(`const button = document.querySelector('button[aria-label="Create: Curve calculation"]');
    if (!button?.offsetWidth) return false;
    button.click();
    return true;`));
  await until('text of the function of a bed', () => run(`const field = document.querySelector(arguments[0] + ' textarea');
    if (!field) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, 'bed = mean(GR)');
    field.dispatchEvent(new Event('input', {bubbles: true}));
    return true;`, formulas));
  await until('a curve by beds', () => run(`return Number(document.querySelector(arguments[0] + ' [data-testid=formula-results] tbody tr')?.cells[3].textContent.replaceAll(',', '')) > 0`, formulas));
  await until('depths outside beds', async () => (await text(formulas + ' [data-testid=formula-results]')).includes('Outside beds'));
  console.log('curve by beds calculated by own formulas');

  // A borehole image is read by parts from the chosen file.
  const image = await readFile(fileURLToPath(new URL('../../../tests/fixtures/borehole_image.geolab-image', import.meta.url)), 'base64');
  await command('POST', session + '/url', {url: studio + '/import'});
  await until('import page', () => run(`return !!document.querySelector('#local-import input[type=file]')`));
  await run(`const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(atob(arguments[0]), letter => letter.charCodeAt(0))], 'well.geolab-image'));
    const input = document.querySelector('#local-import input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));`, image);
  await click('Add and open the image', '#local-import');
  await until('image track', () => run(`return document.querySelector('[data-testid=dock-panel-tracks] .track-under')?.width > 0`));
  await run(`document.querySelector('[data-testid=dock-panel-tracks] .track-plot').dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowDown', bubbles: true}));`);
  // Row 3060 of the image, point 6 of 12. The number is the recorded one, not the average on the screen.
  await until('image reading', async () => (await text('[data-testid=dock-panel-tracks] .track-legend')).includes('256 mV @ 2,030.'));
  console.log('borehole image imported and read at the cursor');

  // A set of names goes to private storage through a worker, because Safari cannot stream into it.
  const openDictionary = async () => {
    await command('POST', session + '/url', {url: studio + '/dictionary'});
    await until('dictionary page', () => run(`return !!document.querySelector('.dictionary-head button:enabled')`));
  };
  const mnemonic = () => run(`return document.querySelector('.dictionary-mine')?.textContent ?? ''`);
  await openDictionary();
  await click('New set', '.dictionary-head');
  await click('Save', '.bp6-dialog');
  await until('new set', () => run(`return !document.querySelector('.bp6-dialog') && !!document.querySelector('.dictionary-add')`));
  await fill('.dictionary-add input', 'GR_OWN');
  await click('Add', '.dictionary-add');
  await until('own mnemonic', async () => (await mnemonic()).includes('GR_OWN'));
  await run(`navigator.locks.request('geolab-dictionaries', () => {window.written = true;});`);
  await until('saved set', () => run('return window.written === true'));
  await openDictionary();
  await until('set after a reload', async () => (await mnemonic()).includes('GR_OWN'));
  console.log('set of names kept after leaving the page');
}

try {
  await workflow();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
  await crashReports();
  console.error('Last gestures:', gestures.slice(-3).join('\n'));
  console.error('Downloads:', await readdir(downloads).catch(String));
  if (session) {
    for (const part of ['.project-area', '.object-tree', '[role=menu]', '[role=alert]', '.bp6-dialog', '.dictionary']) console.error(part, JSON.stringify(await text(part).catch(String)));
    await mkdir(evidence, {recursive: true});
    await command('GET', session + '/screenshot').then(data => writeFile(join(evidence, 'safari.png'), data, 'base64'), console.error);
  }
} finally {
  if (session) await command('DELETE', session).catch(() => {});
  for (const child of processes) child.kill();
}
