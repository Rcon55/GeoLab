import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import russian from '../src/ru.ts';
import {fillMessage} from '../src/messages.ts';

const source = new URL('../src/', import.meta.url);
const files = readdirSync(source, {recursive: true}).filter(name => /\.tsx?$/.test(name) && !name.startsWith('ru.'));
const literal = `'((?:[^'\\\\\\n]|\\\\.)+)'|"((?:[^"\\\\\\n]|\\\\.)+)"`;

/** Direct messages, both branches of a condition, and errors shown to the user by the import screen. */
function messages(name) {
  const text = readFileSync(new URL(name, source), 'utf8');
  const found = [];
  for (const [call] of text.matchAll(new RegExp(`\\bt\\((?:[^()'"]*\\?)?(?:${literal})(?::(?:${literal}))?`, 'g')))
    for (const match of call.matchAll(new RegExp(literal, 'g'))) found.push(match[1] ?? match[2]);
  if (name.startsWith('import') || name === 'LocalImport.tsx') {
    for (const match of text.matchAll(/(?:new Error\(|text:|^ {2}(?:'[a-z-]+'|[a-z]+):)'([^']{12,})'/gm)) found.push(match[1]);
  }
  return found.map(value => value.trim()).filter(value => /[a-z]/i.test(value));
}

test('every interface message has a Russian translation', () => {
  const missing = files.flatMap(name => messages(name).filter(key => !Object.hasOwn(russian, key)).map(key => name + ': ' + key));
  assert.deepEqual([...new Set(missing)], []);
});

test('translations keep the placeholders of the English template', () => {
  const placeholders = value => (value.match(/\{\w+\}/g) ?? []).sort();
  for (const [english, translated] of Object.entries(russian)) assert.deepEqual(placeholders(translated), placeholders(english), english);
  assert.equal(fillMessage('Row {row}: {value}', {row: 2, value: '$&'}), 'Row 2: $&');
  assert.equal(fillMessage('Row {row}'), 'Row {row}');
});
