import schema from '../../../../../src/geolab/project_io/v2.sql?raw';
import schemaShapes from '../../../../../src/geolab/project_io/v2-shapes.sql?raw';
import {projectV2, readSessionSource, sessionVersion} from '../../../../../src/geolab/project_io/session.ts';
import type {SessionContent, StoredCurve, StoredObject, StoredPatch, StoredTable} from '../../project/snapshot.ts';
import {ProjectStorage} from './storage';
import type {ProjectProgress} from './storage';

type Arg = string | number | null;
const insertArguments = 4096;
const partSamples = 65536;
// The engine copies the text for each row of a vector, so its memory is about 2048 times this size.
const packedChars = 1 << 16;
// The separators of units and records in ASCII. A row that holds one of them is written cell by cell.
const cellSeparator = '\x1f', rowSeparator = '\x1e';
const damaged = () => new Error('The project file is damaged.');

/** Writes a session to a new database in browser storage. The caller exports and disposes it. */
export async function writeSessionFile(content: SessionContent, {signal, progress}: {signal?: AbortSignal; progress?: ProjectProgress}) {
  const {maxBodyChars} = projectV2;
  if (content.workspace.length > maxBodyChars || content.objects.some(object => object.body.length > maxBodyChars)) {
    throw new Error('Studio project metadata is too large.');
  }
  const storage = await ProjectStorage.stage(undefined, signal, progress);
  try {
    await storage.open(false, progress);
    progress?.('Writing project data…');
    const {connection} = storage;
    const run = async (sql: string, args: Arg[]) => {
      signal?.throwIfAborted();
      const statement = await connection.prepare(sql);
      try {await statement.query(...args);} finally {await statement.close();}
    };
    /** Rows of equal shape share one statement. */
    async function insert(table: string, rows: Iterable<{values: string; args: Arg[]}>) {
      let values: string[] = [], args: Arg[] = [];
      const flush = async () => {
        if (values.length) await run('INSERT INTO ' + table + ' VALUES ' + values.join(','), args);
        values = [];
        args = [];
      };
      for (const row of rows) {
        if (args.length + row.args.length > insertArguments) await flush();
        values.push(row.values);
        args.push(...row.args);
      }
      await flush();
    }
    await connection.query(schema);
    await connection.query('BEGIN TRANSACTION');
    await run('INSERT INTO studio_project VALUES (?, ?, ?, ?)', [projectV2.format, sessionVersion(content.sources, content.workspace, content.objects), JSON.stringify(projectV2.source), content.workspace]);
    await insert('project_sources', content.sources.map((source, position) => {
      const body = JSON.stringify(source);
      if (body.length > maxBodyChars) throw new Error('Studio project metadata is too large.');
      return {values: '(?, ?, ?, ?)', args: [position, source.id, source.kind, body]};
    }));
    await insert('project_objects', content.objects.map(({kind, id, body}, position) => ({values: '(?, ?, ?, ?)', args: [position, kind, id, body]})));
    for (const [id, {ordinals, rows}] of content.tables) {
      // One text parameter for many rows is about ten times faster than a parameter for each cell.
      let packed: string[] = [], size = 0;
      const plain: number[] = [];
      const flush = async () => {
        if (packed.length) await run(`INSERT INTO project_rows SELECT ?, cells[1]::BIGINT, cells[2:]
          FROM (SELECT string_split(line, chr(31)) AS cells FROM (SELECT unnest(string_split(?, chr(30))) AS line))`, [id, packed.join(rowSeparator)]);
        packed = [];
        size = 0;
      };
      for (const [index, cells] of rows.entries()) {
        const line = [ordinals[index], ...cells].join(cellSeparator);
        if (line.includes(rowSeparator) || cells.some(cell => cell.includes(cellSeparator))) {plain.push(index); continue;}
        if (size + line.length > packedChars) await flush();
        packed.push(line);
        size += line.length;
      }
      await flush();
      await insert('project_rows', plain.map(index => (
        {values: '(?, ?::BIGINT, [' + rows[index].map(() => '?').join(',') + ']::VARCHAR[])', args: [id, ordinals[index], ...rows[index]]})));
    }
    await insert('project_patches', content.patches.map(({source, revision, ordinal, field, original, previous, value, unit}, position) =>
      ({values: '(?, ?, ?, ?::BIGINT, ?, ?, ?, ?, ?)', args: [source, revision, position, ordinal, field, original, previous, value, unit]})));
    await insert('project_assignments', content.assignments.map(args => ({values: '(?, ?)', args})));
    for (const {source, position, values} of content.curves) {
      for (let part = 0; part * partSamples < values.length; part++) {
        const samples = Array.from(values.subarray(part * partSamples, (part + 1) * partSamples), value => Number.isNaN(value) ? 'NULL' : value);
        await run('INSERT INTO project_curves VALUES (?, ?, ?, ?::DOUBLE[])', [source, position, part, '[' + samples.join(',') + ']']);
      }
      if (!values.length) await run('INSERT INTO project_curves VALUES (?, ?, 0, []::DOUBLE[])', [source, position]);
    }
    await connection.query('COMMIT');
    return storage;
  } catch (error) {
    await storage.dispose();
    throw error;
  }
}

/** Reads the records of a version 2 file. Limits are checked before the data come to memory. */
export async function readSessionFile({connection}: ProjectStorage, signal?: AbortSignal): Promise<SessionContent> {
  const query = async (sql: string, args: Arg[] = []) => {
    signal?.throwIfAborted();
    if (!args.length) return (await connection.query(sql)).toArray();
    const statement = await connection.prepare(sql);
    try {return (await statement.query(...args)).toArray();} finally {await statement.close();}
  };
  const {tables: expected, maxBodyChars, maxSources, maxObjects, maxRows, maxColumns, maxSamples, maxAssignments} = projectV2;
  const shapes = new Map((await query(schemaShapes)).map(row => [row.table_name, row.shape]));
  if (Object.entries(expected).some(([table, shape]) => shapes.get(table) !== shape)) throw new Error('Invalid Studio project schema.');
  const [limits] = await query(`SELECT
    (SELECT count(*) FROM project_sources)::DOUBLE AS sources,
    (SELECT count(*) FROM project_objects)::DOUBLE AS objects,
    (SELECT count(*) FROM project_patches)::DOUBLE AS patches,
    (SELECT count(*) FROM project_assignments)::DOUBLE AS assignments,
    (SELECT coalesce(max(size), 0) FROM (SELECT count(*) AS size FROM project_rows GROUP BY source))::DOUBLE AS rows,
    (SELECT coalesce(max(len(cells)), 0) FROM project_rows)::DOUBLE AS columns,
    (SELECT coalesce(sum(len(samples)), 0) FROM project_curves)::DOUBLE AS samples,
    (SELECT coalesce(max(greatest(length(body), 0)), 0) FROM (SELECT body FROM project_sources UNION ALL SELECT body FROM project_objects UNION ALL SELECT workspace FROM studio_project))::DOUBLE AS body`);
  if (limits.sources > maxSources || limits.objects > maxObjects || limits.rows > maxRows || limits.columns > maxColumns || limits.samples > maxSamples ||
      limits.patches > maxAssignments || limits.assignments > maxAssignments || limits.body > maxBodyChars) {
    throw new Error('The project holds more data than Studio can open.');
  }
  const [{workspace}] = await query('SELECT workspace FROM studio_project');
  const sources = (await query('SELECT body FROM project_sources ORDER BY position')).map(({body}) => {
    try {return readSessionSource(JSON.parse(body));} catch {throw damaged();}
  });
  const objects = (await query('SELECT kind, id, body FROM project_objects ORDER BY position')).map(({kind, id, body}): StoredObject => ({kind, id, body}));
  const tables = new Map<string, StoredTable>();
  for (const {kind, id} of sources) {
    if (kind !== 'local') continue;
    const rows = await query('SELECT ordinal::VARCHAR AS ordinal, cells FROM project_rows WHERE source = ? ORDER BY project_rows.ordinal', [id]);
    tables.set(id, {ordinals: rows.map(row => row.ordinal), rows: rows.map(row => Array.from(row.cells as Iterable<string>))});
    if (new Set(tables.get(id)!.ordinals).size !== rows.length || rows.some(row => row.ordinal.startsWith('-') || row.ordinal === '0')) throw damaged();
  }
  const patches = (await query('SELECT source, revision, ordinal::VARCHAR AS ordinal, field, original, previous, value, unit FROM project_patches ORDER BY position'))
    .map(({source, revision, ordinal, field, original, previous, value, unit}): StoredPatch => ({source, revision, ordinal, field, original, previous, value, unit}));
  const curves: StoredCurve[] = [];
  for (const {source, position, size} of await query('SELECT source, position, sum(len(samples))::DOUBLE AS size FROM project_curves GROUP BY source, position')) {
    const values = new Float64Array(size);
    let offset = 0;
    for (const {samples} of await query(`SELECT list_transform(samples, lambda x: coalesce(x, 'nan'::DOUBLE)) AS samples
      FROM project_curves WHERE source = ? AND position = ? ORDER BY part`, [source, position])) {
      const part = samples.toArray();
      values.set(part, offset);
      offset += part.length;
    }
    curves.push({source, position, values});
  }
  const assignments = (await query('SELECT category, record FROM project_assignments')).map(({category, record}): [string, string] => [category, record]);
  return {workspace, sources, objects, tables, patches, curves, assignments};
}
