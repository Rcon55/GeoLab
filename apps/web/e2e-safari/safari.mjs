// Runs the project and table file workflow in the installed Safari through safaridriver.
// Requires macOS and a built Studio: sudo safaridriver --enable && node e2e-safari/safari.mjs
import {spawn} from 'node:child_process';
import {mkdir, readFile, readdir, rm, stat, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';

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

async function until(label, check, timeout = 30000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {last = error;}
    await wait(200);
  }
  throw new Error('Timed out: ' + label, {cause: last});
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
  const element = await until('button ' + name, () => run(`
    const button = [...document.querySelectorAll(arguments[1])].flatMap(node => [...node.querySelectorAll('button,[role=menuitem]')])
      .find(node => !node.disabled && [node.innerText.trim(), node.getAttribute('aria-label')].includes(arguments[0]));
    button?.scrollIntoView({block: 'center'});
    return button;`, name, scope));
  await command('POST', session + '/element/' + Object.values(element)[0] + '/click');
}

/** Counts clearly blue pixels of an 8-bit PNG without interlacing. The first curve of a track is blue. */
function bluePixels(png) {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20), channels = {2: 3, 6: 4}[png[25]], parts = [];
  if (png[24] !== 8 || !channels) throw new Error('Unexpected PNG format.');
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const data = inflateSync(Buffer.concat(parts)), stride = width * channels;
  let count = 0, above = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1), filter = data[start], row = new Uint8Array(data.subarray(start + 1, start + 1 + stride));
    for (let x = 0; x < stride; x++) {
      const a = x < channels ? 0 : row[x - channels], b = above[x], c = x < channels ? 0 : above[x - channels];
      const [da, db, dc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      row[x] += [0, a, b, (a + b) >> 1, da <= db && da <= dc ? a : db <= dc ? b : c][filter];
    }
    for (let x = 0; x < stride; x += channels) if (row[x + 2] - row[x] > 70) count++;
    above = row;
  }
  return count;
}

async function projectReady() {
  await until('open project', async () => {
    const alert = await text('.project-area > [role=alert]');
    if (alert) throw new Error(alert);
    return run('return !!document.querySelector("[data-testid=project-dock]")');
  });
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
  // The first save creates the project and writes its file.
  const saved = () => until('save status', async () => {
    const alert = await text('.project-area > [role=alert]');
    if (alert) throw new Error(alert);
    return (await text('.project-area > [role=status]')).includes('Project file is ready');
  });
  await click('Save project');
  await click('Choose a file and save');
  await projectReady();
  const plotted = () => until('φ–k chart', async () => (await text('[data-testid=project-dock] .chart-status')).includes('9 valid pairs'));
  await plotted();
  console.log('project created and plotted');

  await saved();
  const project = await readFile(await downloaded(names[0]));
  if (project.subarray(8, 12).toString() !== 'DUCK') throw new Error('The exported project is not a DuckDB file.');
  console.log('project exported', project.length);

  await click('Actions: Synthetic core sample', '.object-project');
  await click('Close project');
  await until('closed project', () => run(`return !document.querySelector("[data-testid=project-dock]") &&
    [...document.querySelectorAll('.project-toolbar button')].some(button => button.getAttribute('aria-label') === 'Open project' && !button.disabled)`));
  const files = createServer((_, response) => response.writeHead(200, {'access-control-allow-origin': studio}).end(project));
  await new Promise(resolve => files.listen(filePort, '127.0.0.1', resolve));
  try {
    await run(`fetch(arguments[0]).then(response => response.arrayBuffer()).then(bytes => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], 'project.geolab.duckdb'));
      const input = document.querySelector('[data-testid=project-file-input]');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', {bubbles: true}));
    });`, 'http://127.0.0.1:' + filePort);
    await projectReady();
  } finally {files.closeAllConnections(); files.close();}
  await plotted();
  await click('Add tab', '[data-testid=project-dock]');
  await click('Table');
  await until('project rows', async () => (await text('[data-testid=project-panel-table]')).includes('9 / 9 rows'));
  console.log('project reopened with the same chart and rows');

  await click('Export table', '[data-testid=project-panel-table]');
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

  await wait(1500);
  const probe = async label => {
    console.log(label, await run(`const found = [];
      for (const canvas of [...document.querySelectorAll('canvas')]) {
        let pixels; try {pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.filter(Boolean).length;} catch (error) {pixels = String(error);}
        found.push([canvas.width, canvas.height, pixels]);
      }
      let fresh; try {const c = document.createElement('canvas').getContext('2d'); c.fillRect(0, 0, 9, 9); fresh = c.getImageData(0, 0, 9, 9).data[3];} catch (error) {fresh = String(error);}
      return {found, fresh};`));
    console.log('SHOT ' + label + ' ' + await command('GET', session + '/screenshot'));
  };
  await probe('crossplot');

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
  const canvas = await until('depth tracks', () => run(`const canvas = document.querySelector('[data-testid=dock-panel-tracks] canvas');
    return canvas?.width > 0 && {width: canvas.width, height: canvas.height, ratio: devicePixelRatio, window: [innerWidth, innerHeight]};`));
  console.log('track canvas', canvas);
  if (canvas.height > canvas.window[1] * canvas.ratio) throw new Error('The tracks outgrow the window.');
  await wait(1500);
  await probe('tracks');
  // Safari on the CI machine refuses to read canvas pixels from a page, so the curve is looked for in a screenshot.
  const plot = Object.values(await run('return document.querySelector("[data-testid=dock-panel-tracks] .track-canvas")'))[0];
  await until('drawn curve', async () => {
    const curve = bluePixels(Buffer.from(await command('GET', session + '/element/' + plot + '/screenshot'), 'base64'));
    if (curve < 500) throw new Error('Blue pixels: ' + curve);
    console.log('curve pixels', curve);
    return true;
  });
  if (!(await text('[data-testid=dock-panel-tracks]')).includes('RT')) throw new Error('The resistivity track is missing.');
  console.log('LAS file imported and drawn');
}

try {
  await workflow();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
  console.error('Downloads:', await readdir(downloads).catch(String));
  if (session) {
    console.error(await text('.project-area').catch(String));
    await mkdir(evidence, {recursive: true});
    await command('GET', session + '/screenshot').then(data => writeFile(join(evidence, 'safari.png'), data, 'base64'), console.error);
  }
} finally {
  if (session) await command('DELETE', session).catch(() => {});
  for (const child of processes) child.kill();
}
