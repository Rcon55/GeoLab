/**
 * Formulas that a person writes over curves of one log.
 *
 * A formula is a text of lines `name = expression`. A line sees the lines above it. Every other
 * name is an input that the caller gives. The text reaches nothing else: no files, network or code.
 * `curve_formula.py` is the reference; both run on `tests/fixtures/curve_formula.json`.
 *
 * A missing number is NaN and stays missing. An operation without a finite real result gives a
 * missing number too, and never zero. Only `limit` keeps a value within bounds.
 *
 * `mean(x)` and the other functions of a bed read all samples of a bed by the rules of
 * `takeReading` and give this one value to every depth of the bed.
 */
import {takeReading} from './log_picking.ts';
import type {ReadingMethod} from './log_picking.ts';

export const languageVersion = 'curve-formula-1';
export const maxText = 20_000;
const maxLines = 200, maxNesting = 100;
export const depthName = 'depth';

/** English texts of mistakes. `{name}` is the word that the mistake is about. */
export const formulaMessages = {
  size: 'The formula is longer than 20,000 characters or 200 lines.',
  form: 'Write the line as: name = expression.',
  character: 'This character has no meaning in a formula.',
  number: 'The number is too large.',
  comma: 'A comma separates values of a function. Write a decimal number with a point.',
  end: 'The line is not finished.',
  unexpected: 'An operator is missing before this place, or something is extra here.',
  bracket: 'A closing bracket is missing.',
  function: 'There is no function {name}.',
  arguments: 'The function {name} takes another number of values.',
  call: '{name} is a function. Write its values in brackets.',
  nesting: 'Too many brackets inside each other.',
  reserved: 'The name {name} belongs to the language. Take another one.',
  repeated: 'There is already a line named {name}.',
  later: '{name} is calculated in this line or below. Move its line up or take another name.',
  broken: 'The line {name} has a mistake.',
} as const;
export type FormulaCode = keyof typeof formulaMessages;
/** A mistake with its place. Lines and columns start at one. */
export type FormulaError = {line: number; column: number; code: FormulaCode; name: string};
type Step = readonly ['number', number] | readonly ['name', string] | readonly ['negative'] | readonly ['operator', string] | readonly ['function', string, number] | readonly ['bed', ReadingMethod];
/** A line without mistakes. `inputs` also holds what the lines above need for it. */
export type FormulaLine = {name: string; line: number; steps: readonly Step[]; inputs: readonly string[]; /** The line itself has a function of a bed. */ beds: boolean};
export type Formula = {lines: readonly FormulaLine[]; /** Names that the caller has to give, in the order of their first use. */ inputs: readonly string[]; errors: readonly FormulaError[]};
export type CurveValues = {name: string; values: Float64Array; /** Depths where an input of the line has no value. */ missing: number; /** Depths where all inputs are known and the formula gives no value. */ failed: number; /** Depths without a value that lie in no bed, for lines that use functions of a bed. */ outside: number};
/** Beds that the functions of a bed read. Bounds go down and do not overlap, in metres. */
export type Beds = {bounds: readonly (readonly [top: number, base: number])[]; /** Samples closer to a boundary than this are not read. */ inset: number; /** Depths of inputs that a depth match has moved. Other inputs stand at the given depths. */ moved: ReadonlyMap<string, Float64Array>};

/** Fewest and most values, and the calculation. */
const functions = new Map<string, readonly [number, number, (...values: number[]) => number]>([
  ['sqrt', [1, 1, Math.sqrt]], ['ln', [1, 1, Math.log]], ['lg', [1, 1, Math.log10]], ['exp', [1, 1, Math.exp]], ['abs', [1, 1, Math.abs]],
  ['min', [2, 20, Math.min]], ['max', [2, 20, Math.max]],
  ['limit', [3, 3, (value, low, high) => low <= high ? Math.min(high, Math.max(low, value)) : NaN]],
  ['if', [3, 3, (condition, yes, no) => condition ? yes : no]],
]);
const operators = new Map<string, readonly [number, (a: number, b: number) => number]>([
  ['or', [1, (a, b) => +(a !== 0 || b !== 0)]], ['and', [2, (a, b) => +(a !== 0 && b !== 0)]],
  ['<', [3, (a, b) => +(a < b)]], ['<=', [3, (a, b) => +(a <= b)]], ['>', [3, (a, b) => +(a > b)]], ['>=', [3, (a, b) => +(a >= b)]], ['==', [3, (a, b) => +(a === b)]],
  ['+', [4, (a, b) => a + b]], ['-', [4, (a, b) => a - b]], ['*', [5, (a, b) => a * b]], ['/', [5, (a, b) => a / b]],
  ['^', [7, (a, b) => a ** b]],
]);
const unary = 6;
/** Functions of a bed and their ways to take a reading. Without brackets these words are free names. */
const bedFunctions = new Map<string, ReadingMethod>([['mean', 'mean'], ['median', 'median'], ['geomean', 'geometric'], ['low', 'minimum'], ['high', 'maximum']]);
export const functionNames = [...functions.keys()];
const reserved = new Set([...functionNames, 'and', 'or', depthName]);

const word = '[A-Za-zА-Яа-яЁё_][0-9A-Za-zА-Яа-яЁё_]*', space = ' \\t\\r\\u00a0';
const tokenForm = new RegExp(`((?:[0-9]+\\.?[0-9]*|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?)|(${word})|(<=|>=|==|[-+*/^<>(),−])`, 'y');
const startForm = new RegExp(`^[${space}]*(${word})[${space}]*=(?!=)`), spaceForm = new RegExp(`[${space}]`), tailForm = new RegExp(`[${space}]+$`);
const nameForm = new RegExp(`^${word}$`);
/** The name can stand in a formula for an input. */
export const isInputName = (name: string) => nameForm.test(name) && !reserved.has(name);

class Mistake extends Error {
  at: number; code: FormulaCode; about: string;
  constructor(at: number, code: FormulaCode, about = '') {super(code); this.at = at; this.code = code; this.about = about;}
}
type Token = {kind: 'number' | 'word' | 'sign' | 'end'; text: string; at: number};
function readTokens(text: string, start: number): Token[] {
  const found: Token[] = [];
  let at = start;
  while (at < text.length) {
    if (spaceForm.test(text[at])) {at++; continue;}
    tokenForm.lastIndex = at;
    const match = tokenForm.exec(text);
    if (!match) throw new Mistake(at, 'character');
    found.push({kind: match[1] !== undefined ? 'number' : match[2] !== undefined ? 'word' : 'sign', text: match[0].replace('−', '-'), at});
    at = tokenForm.lastIndex;
  }
  return [...found, {kind: 'end', text: '', at: text.length}];
}

/** Writes the steps of an expression in the order of calculation. */
function readExpression(tokens: readonly Token[]) {
  const steps: Step[] = [], names: Token[] = [];
  let place = 0, nesting = 0;
  const next = () => {const token = tokens[place]; if (token.kind !== 'end') place++; return token;};
  const after = (token: Token) => {if (token.kind !== 'end') throw new Mistake(token.at, token.text === ',' ? 'comma' : 'unexpected');};
  const close = () => {
    const token = tokens[place];
    if (token.text === ')') place++;
    else if (token.kind === 'end') throw new Mistake(token.at, 'bracket');
    else after(token);
  };
  function expression(least: number) {
    if (++nesting > maxNesting) throw new Mistake(tokens[place].at, 'nesting');
    const token = next();
    if (token.text === '-') {expression(unary); steps.push(['negative']);} else operand(token);
    for (;;) {
      const sign = tokens[place].text, operator = operators.get(sign);
      if (!operator || operator[0] < least) break;
      place++;
      // Only a power goes from the right: 2^3^2 is 2^9.
      expression(sign === '^' ? operator[0] : operator[0] + 1);
      steps.push(['operator', sign]);
    }
    nesting--;
  }
  function operand(token: Token) {
    if (token.kind === 'number') {
      const number = Number(token.text);
      if (!Number.isFinite(number)) throw new Mistake(token.at, 'number');
      steps.push(['number', number]);
    } else if (token.text === '(') {expression(0); close();}
    else if (token.kind === 'word' && !operators.has(token.text)) named(token);
    else throw new Mistake(token.at, token.kind === 'end' ? 'end' : 'unexpected');
  }
  function named(token: Token) {
    const name = token.text, called = tokens[place].text === '(', bed = called ? bedFunctions.get(name) : undefined, known = bed ? [1, 1] as const : functions.get(name);
    if (!known) {
      if (called) throw new Mistake(token.at, 'function', name);
      names.push(token);
      steps.push(['name', name]);
      return;
    }
    if (!called) throw new Mistake(token.at, 'call', name);
    place++;
    let count = 0;
    if (tokens[place].text !== ')') {
      expression(0);
      count = 1;
      while (tokens[place].text === ',') {place++; expression(0); count++;}
    }
    close();
    if (count < known[0] || count > known[1]) throw new Mistake(token.at, 'arguments', name);
    steps.push(bed ? ['bed', bed] : ['function', name, count]);
  }
  expression(0);
  after(tokens[place]);
  return {steps, names};
}

/** Reads a formula. Lines without mistakes stay usable next to broken ones. */
export function readFormula(text: string): Formula {
  const rows = text.split('\n');
  if (text.length > maxText || rows.length > maxLines) return {lines: [], inputs: [], errors: [{line: 1, column: 1, code: 'size', name: ''}]};
  const first = new Map<string, number>(), lines = new Map<string, FormulaLine>(), inputs = new Set<string>(), errors: FormulaError[] = [];
  const found = rows.flatMap((row, index) => {
    const content = row.split('#', 1)[0].replace(tailForm, '');
    if (!content) return [];
    const start = startForm.exec(content);
    if (start && !first.has(start[1])) first.set(start[1], index + 1);
    return [{number: index + 1, content, start}];
  });
  for (const {number, content, start} of found) {
    try {
      if (!start) throw new Mistake([...content].findIndex(character => !spaceForm.test(character)), 'form');
      const name = start[1], at = start[0].indexOf(name);
      if (reserved.has(name)) throw new Mistake(at, 'reserved', name);
      if (first.get(name) !== number) throw new Mistake(at, 'repeated', name);
      const {steps, names} = readExpression(readTokens(content, start[0].length)), needed = new Set<string>();
      for (const {text: used, at} of names) {
        const above = lines.get(used), own = first.get(used);
        if (above) above.inputs.forEach(input => needed.add(input));
        else if (own !== undefined && own >= number) throw new Mistake(at, 'later', used);
        else if (own !== undefined && !reserved.has(used)) throw new Mistake(at, 'broken', used);
        else if (used !== depthName) needed.add(used);
      }
      lines.set(name, {name, line: number, steps, inputs: [...needed], beds: steps.some(step => step[0] === 'bed')});
      needed.forEach(input => inputs.add(input));
    } catch (error) {
      if (!(error instanceof Mistake)) throw error;
      errors.push({line: number, column: error.at + 1, code: error.code, name: error.about});
    }
  }
  return {lines: [...lines.values()], inputs: [...inputs], errors};
}

const samePlaces = (a: Float64Array, b: Float64Array) => a === b || a.length === b.length && a.every((value, index) => value === b[index]);
/** Depths of all inputs of a line. Undefined when they are moved differently: one depth of the file then means several depths of the section. */
export function commonPlaces({inputs}: FormulaLine, depths: Float64Array, {moved}: Beds) {
  const [first = depths, ...others] = inputs.map(name => moved.get(name) ?? depths);
  return others.every(item => samePlaces(first, item)) ? first : undefined;
}
/** Number of the bed of every depth, or -1. The top belongs to its bed. */
function bedPlaces(places: Float64Array, bounds: Beds['bounds']) {
  return Int32Array.from(places, depth => {
    let low = 0, high = bounds.length;
    while (low < high) {const middle = (low + high) >> 1; if (bounds[middle][0] <= depth) low = middle + 1; else high = middle;}
    return low && depth < bounds[low - 1][1] ? low - 1 : -1;
  });
}

/**
 * Calculates every line whose inputs are all given. All columns are as long as `depths`.
 *
 * A line with a function of a bed is left out without `beds`, and also when its inputs are moved
 * differently. Lines that use such a line are left out with it.
 */
export function calculateCurves(formula: Formula, inputs: ReadonlyMap<string, Float64Array>, depths: Float64Array, beds?: Beds): CurveValues[] {
  const size = depths.length, known = new Map<string, Float64Array>([[depthName, depths]]), results: CurveValues[] = [];
  for (const name of formula.inputs) {
    const values = inputs.get(name);
    if (!values) continue;
    if (values.length !== size) throw new Error(`The input ${name} has another number of depths.`);
    known.set(name, values);
  }
  if (beds && [...beds.moved.values()].some(places => places.length !== size)) throw new Error('An input is moved to another number of depths.');
  const given = new Set(known.keys()), beyond = new Map<string, Uint8Array>();
  for (const line of formula.lines) {
    const used = line.steps.flatMap(step => step[0] === 'name' ? [step[1]] : []);
    if (!line.inputs.every(name => given.has(name)) || !used.every(name => known.has(name))) continue;
    const places = line.beds ? beds && commonPlaces(line, depths, beds) : depths;
    if (!places) continue;
    const numbers = line.beds ? bedPlaces(places, beds!.bounds) : undefined, masks = used.flatMap(name => beyond.get(name) ?? []);
    const outside = numbers || masks.length ? Uint8Array.from(depths, (_, index) => +(numbers && numbers[index] < 0 || masks.some(mask => mask[index]))) : undefined;
    if (outside) beyond.set(line.name, outside);
    const stack: Float64Array[] = [];
    for (const step of line.steps) {
      const values = new Float64Array(size);
      if (step[0] === 'name') {stack.push(known.get(step[1])!); continue;}
      if (step[0] === 'number') values.fill(step[1]);
      else if (step[0] === 'negative') {const [a] = stack.splice(-1); for (let index = 0; index < size; index++) values[index] = -a[index];}
      else if (step[0] === 'bed') {
        const [a] = stack.splice(-1), readings = beds!.bounds.map(([top, base]) => takeReading(places, a, top, base, beds!.inset, step[1]).value ?? NaN);
        for (let index = 0; index < size; index++) values[index] = numbers![index] < 0 ? NaN : readings[numbers![index]];
      } else if (step[0] === 'operator') {
        const [a, b] = stack.splice(-2), calculate = operators.get(step[1])![1];
        for (let index = 0; index < size; index++) values[index] = Number.isNaN(a[index]) || Number.isNaN(b[index]) ? NaN : finite(calculate(a[index], b[index]));
      } else if (step[1] === 'if') {
        const [condition, yes, no] = stack.splice(-3);
        // The branch that is not taken may be missing.
        for (let index = 0; index < size; index++) values[index] = Number.isNaN(condition[index]) ? NaN : condition[index] !== 0 ? yes[index] : no[index];
      } else {
        const columns = stack.splice(-step[2]), calculate = functions.get(step[1])![2], row = new Array<number>(columns.length);
        for (let index = 0; index < size; index++) {
          let whole = true;
          for (let column = 0; column < columns.length; column++) {row[column] = columns[column][index]; whole &&= !Number.isNaN(row[column]);}
          values[index] = whole ? finite(calculate(...row)) : NaN;
        }
      }
      stack.push(values);
    }
    const values = stack[0], needed = line.inputs.map(name => known.get(name)!);
    let missing = 0, empty = 0, beside = 0;
    for (let index = 0; index < size; index++) {
      if (!Number.isNaN(values[index])) continue;
      if (outside?.[index]) {beside++; continue;}
      empty++;
      if (needed.some(input => Number.isNaN(input[index]))) missing++;
    }
    known.set(line.name, values);
    results.push({name: line.name, values, missing, failed: empty - missing, outside: beside});
  }
  return results;
}
const finite = (value: number) => Number.isFinite(value) ? value : NaN;
