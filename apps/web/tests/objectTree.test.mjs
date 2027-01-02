import {test} from 'node:test';
import assert from 'node:assert/strict';
import {objectTree, searchTree, visibleRows} from '../src/objects/nodes.ts';
import {isRemoved, pageAt, redirect, redirectedUrl} from '../src/routes.ts';

const table = (id, name, headers, units) => ({id, name, decimal: ',', units, table: {headers, rows: [headers.map(() => '1')]}});
const published = {id: 'public:["core","1"]', name: 'Core · 1', release: {}, data: {
  samples: [{sample_id: 'a'}], experiments: [{}, {}], results: [{}, {}, {}], conditions: [], fluids: []}};
const label = node => node.name;
const find = (nodes, id) => nodes.flatMap(node => [node, ...node.children]).find(node => node.id === id) ??
  (nodes.length ? find(nodes.flatMap(node => node.children), id) : undefined);

test('an empty session keeps the tools and has no objects in Data', () => {
  const tree = objectTree({datasets: [], publicDatasets: []});
  assert.deepEqual(tree.map(node => [node.name, node.children.length]), [['Data', 0], ['Screens', 1], ['Models', 0], ['Dictionaries', 0]]);
});

test('local tables list their fields and never guess a unit', () => {
  const tree = objectTree({publicDatasets: [], datasets: [
    table('t1', 'core.csv', ['phi', 'note'], {0: {quantity: 'porosity_fraction', unit: '%'}}),
    table('t2', 'core.csv', ['phi']),
  ]});
  const [first, second] = tree[0].children;
  assert.deepEqual(first.action, {type: 'dataset', id: 't1'});
  assert.deepEqual(first.children.map(({name, quantity, unit}) => [name, quantity, unit]), [['phi', 'porosity_fraction', '%'], ['note', undefined, undefined]]);
  assert.ok(first.children.every(node => !node.action));
  // Equal names stay separate objects.
  assert.equal(first.name, second.name);
  const ids = visibleRows(tree, () => true).map(row => row.node.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('a published dataset opens each of its tables, empty ones included', () => {
  const [node] = objectTree({datasets: [], publicDatasets: [published]})[0].children;
  assert.equal(node.count, 3);
  assert.deepEqual(node.children.map(child => [child.name, child.count]), [['samples', 1], ['experiments', 2], ['results', 3], ['conditions', 0], ['fluids', 0]]);
  assert.deepEqual(node.children[3].action, {type: 'records', id: published.id, section: 'conditions'});
});

test('a well lists its curves with units, repeated names included', () => {
  const curve = (position, name, unit) => ({position, name, unit, description: '', values: new Float64Array(1)});
  const well = {id: 'log:1', name: 'W-1', quantities: {1: 'gamma_ray_gapi'}, spectra: [], images: [], logs: {curves: [curve(1, 'GR', 'GAPI'), curve(2, 'GR', '')]}};
  const [node] = objectTree({datasets: [], publicDatasets: [], logs: [well]})[0].children;
  assert.deepEqual([node.kind, node.count, node.action], ['log', 2, {type: 'dataset', id: 'log:1'}]);
  assert.deepEqual(node.children.map(({name, unit, quantity}) => [name, unit, quantity]), [['GR', 'GAPI', 'gamma_ray_gapi'], ['GR', undefined, undefined]]);
  assert.notEqual(node.children[0].id, node.children[1].id);
});

test('an open project comes first with its reported units', () => {
  const source = {kind: 'local', id: 't1', name: 'core.csv', decimal: ',', observations: false, columns: [
    {name: 'k', reportedUnit: 'mD', mapping: {quantity: 'absolute_permeability_m2', inputUnit: 'mD', analysisUnit: 'm2'}},
    {name: 'x', reportedUnit: null, mapping: null}]};
  const data = objectTree({datasets: [table('t1', 'core.csv', ['k', 'x'])], publicDatasets: [], project: {source, unsaved: true}})[0].children;
  assert.deepEqual(data.map(node => node.kind), ['project', 'local']);
  assert.equal(data[0].unsaved, true);
  assert.deepEqual(data[0].children.map(node => node.unit), ['mD', undefined]);
});

test('search keeps parents of a match and leaves the original tree alone', () => {
  const tree = objectTree({datasets: [table('t1', 'core.csv', ['Пористость', 'k']), table('t2', 'log.csv', ['gr'])], publicDatasets: []});
  const found = searchTree(tree, ' порист ', label);
  assert.deepEqual(visibleRows(found.nodes, node => found.open.has(node.id)).map(row => [row.node.name, row.level]), [['Data', 1], ['core.csv', 2], ['Пористость', 3]]);
  // An object found by its own name keeps its fields.
  assert.equal(find(searchTree(tree, 'log', label).nodes, 'dataset:t2').children.length, 1);
  assert.deepEqual(searchTree(tree, 'nothing', label).nodes, []);
  assert.equal(searchTree(tree, '', label).open.size, 0);
  assert.equal(find(tree, 'dataset:t1').children.length, 2);
});

test('subsets and categories appear with their first object and keep equal names apart', () => {
  const datasets = [table('t1', 'core.csv', ['phi'])];
  const subsets = [{id: 's1', sourceId: 't1', name: 'Pay', color: '#111111'}, {id: 's2', sourceId: 'gone', name: 'Pay', color: '#222222'}];
  const categories = [{id: 'c1', name: 'Tight', color: '#333333'}, {id: 'c2', name: 'Empty', color: '#444444'}];
  const tree = objectTree({datasets, publicDatasets: [], subsets, categories, assigned: new Map([['a', 'c1'], ['b', 'c1']])});
  assert.deepEqual(tree.map(label), ['Data', 'Subsets', 'Categories', 'Screens', 'Models', 'Dictionaries']);
  assert.deepEqual(tree[1].children.map(({id, color, source}) => [id, color, source]),
    [['subset:s1', '#111111', 'core.csv'], ['subset:s2', '#222222', undefined]]);
  assert.deepEqual(tree[1].children[0].action, {type: 'subset', id: 's1', sourceId: 't1'});
  assert.deepEqual(tree[2].children.map(node => [node.name, node.count]), [['Tight', 2], ['Empty', 0]]);
  assert.deepEqual(objectTree({datasets, publicDatasets: [], subsets}).map(label), ['Data', 'Subsets', 'Screens', 'Models', 'Dictionaries']);
});

test('old addresses lead to their replacement and keep the query', () => {
  const at = (pathname, hash = '') => ({pathname, hash});
  assert.equal(redirect(at('/workspace')), undefined);
  assert.equal(redirect(at('/')), '/workspace');
  assert.equal(redirect(at('/', '#data')), '/import#sources');
  assert.equal(redirect(at('/datasets/')), '/import#sources');
  assert.equal(pageAt(at('/datasets')), '/import');
  assert.equal(pageAt(at('/hydrostatic/')), '/hydrostatic');
  assert.equal(pageAt(at('/models')), '/models');
  assert.equal(pageAt(at('/dictionary')), '/dictionary');
  assert.equal(pageAt(at('/constructor')), null);
  assert.equal(isRemoved(at('/manager')), true);
  assert.equal(isRemoved(at('/datasets')), false);
  assert.equal(redirectedUrl('/import#sources', '?lang=ru'), '/import?lang=ru#sources');
});
