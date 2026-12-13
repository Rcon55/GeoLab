import schema from './schema.sql?raw';
import {unitFactor} from '../explorerData';
import type {TableSource} from '../explorerData';
import {canonicalMapping, defaultWorkspace, observationFields, projectFormat, projectVersion, readMapping, readSource, readWorkspace} from './contract';
import type {FieldMapping, LocalProjectSource, ObservationMapping, ProjectSource, ProjectWorkspace, PublicProjectSource} from './contract';
import {ProjectStorage} from './storage';

const maxMetadataChars = 512 * 1024;
const tables = ['studio_project', 'studio_rows', 'studio_values', 'studio_observations'];
const expectedTypes = [
  'format:VARCHAR,version:INTEGER,source:VARCHAR,workspace:VARCHAR',
  'ordinal:BIGINT,cells:VARCHAR[]',
  'ordinal:BIGINT,field:INTEGER,value:DOUBLE,status:VARCHAR',
  'ordinal:BIGINT,experiment:VARCHAR,series:VARCHAR,method:VARCHAR,branch:VARCHAR,step:BIGINT,conditions:VARCHAR,replicate:VARCHAR',
];
type Arg = string | number | null;

export class StudioProject {
  private constructor(readonly storage: ProjectStorage, public source: ProjectSource, readonly workspace: ProjectWorkspace) {}

  static async open(file: File, signal?: AbortSignal) {
    const storage = await ProjectStorage.stage(file, signal);
    try {
      await storage.open(true);
      const project = await StudioProject.read(storage);
      signal?.throwIfAborted();
      await storage.open(false);
      return project;
    } catch (error) {
      await storage.dispose();
      throw error;
    }
  }

  private static async read(storage: ProjectStorage) {
    const connection = storage.connection;
    const result = await connection.query(
      `SELECT c.table_name, string_agg(c.column_name || ':' || c.data_type, ',' ORDER BY c.ordinal_position) AS shape
       FROM information_schema.columns c
       JOIN information_schema.tables t USING (table_catalog, table_schema, table_name)
       WHERE c.table_schema = 'main' AND t.table_type = 'BASE TABLE'
         AND c.table_name IN ('studio_project', 'studio_rows', 'studio_values', 'studio_observations')
       GROUP BY c.table_name`);
    const shapes = new Map(result.toArray().map(row => [row.table_name, row.shape]));
    if (shapes.get('studio_project') !== expectedTypes[0]) throw new Error('This file is not a GeoLab Studio project.');
    const headers = (await connection.query('SELECT format, version FROM studio_project LIMIT 2')).toArray();
    if (headers.length !== 1 || headers[0].format !== projectFormat) throw new Error('This file is not a GeoLab Studio project.');
    if (headers[0].version !== projectVersion) throw new Error('Unsupported Studio project version: ' + headers[0].version);
    if (tables.some((table, index) => shapes.get(table) !== expectedTypes[index])) throw new Error('Invalid Studio project schema.');
    const rows = (await connection.query(`
      SELECT source, workspace FROM studio_project
      WHERE length(source) <= ${maxMetadataChars} AND length(workspace) <= ${maxMetadataChars} LIMIT 1`)).toArray();
    if (rows.length !== 1) throw new Error('Invalid Studio project metadata.');
    const source = readSource(JSON.parse(rows[0].source));
    const workspace = readWorkspace(JSON.parse(rows[0].workspace), source);
    return new StudioProject(storage, source, workspace);
  }

  static async create(table: TableSource | undefined, publicSource?: PublicProjectSource) {
    const source = readSource(table ? {
      kind: 'local', id: table.id, name: table.name, decimal: table.decimal, observations: false,
      columns: table.table.headers.map((name, index) => {
        const mapping = table.units?.[index];
        return {name, reportedUnit: null, mapping: mapping?.unit ? canonicalMapping(mapping.quantity, mapping.unit) : null};
      }),
    } : publicSource);
    return StudioProject.createFromRows(source, table?.table.rows);
  }

  static async createFromRows(source: ProjectSource, rows?: string[][], observations?: string[][]) {
    let workspace = defaultWorkspace();
    if (source.kind === 'local' && source.columns.length === 1) {
      workspace = {...workspace, panels: workspace.panels.map(panel => ({...panel, settings: {...panel.settings, y: 0}}))};
    }
    workspace = readWorkspace(workspace, source);
    const storage = await ProjectStorage.stage();
    const project = new StudioProject(storage, source, workspace);
    try {
      await storage.open(false);
      await project.query(schema);
      await project.query('INSERT INTO studio_project VALUES (?, ?, ?, ?)',
        [projectFormat, projectVersion, JSON.stringify(source), JSON.stringify(workspace)]);
      if (rows && source.kind === 'local') {
        const batchSize = Math.floor(4096 / (source.columns.length + 1));
        for (let start = 0; start < rows.length; start += batchSize) {
          const batch = rows.slice(start, start + batchSize);
          const placeholders = batch.map(row => '(?, [' + row.map(() => '?').join(',') + '])');
          const values = batch.flatMap((row, index) => [start + index + 1, ...row]);
          await project.query('INSERT INTO studio_rows VALUES ' + placeholders.join(','), values);
        }
        await project.rebuildMappings(source);
        if (observations) {
          for (let start = 0; start < observations.length; start += 256) {
            const batch = observations.slice(start, start + 256);
            const values = batch.map(() => '(?::BIGINT, ?, ?, ?, ?, ?::BIGINT, ?, ?)').join(',');
            await project.query('INSERT INTO studio_observations VALUES ' + values, batch.flat());
          }
        }
      }
      return project;
    } catch (error) {
      await storage.dispose();
      throw error;
    }
  }

  async query(sql: string, args: Arg[] = []) {
    const connection = this.storage.connection;
    if (!args.length) return connection.query(sql);
    const statement = await connection.prepare(sql);
    try {
      return await statement.query(...args);
    } finally {
      await statement.close();
    }
  }

  async save(workspace: ProjectWorkspace) {
    const serialized = JSON.stringify(readWorkspace(workspace, this.source));
    if (serialized.length > maxMetadataChars) throw new Error('Studio project metadata is too large.');
    await this.query('UPDATE studio_project SET workspace = ?', [serialized]);
  }

  async setMapping(field: number, mapping: FieldMapping | null) {
    if (this.source.kind !== 'local' || !this.source.columns[field]) throw new Error('Invalid project field.');
    const source: LocalProjectSource = {...this.source, columns: this.source.columns.map((column, index) =>
      index === field ? {...column, mapping: readMapping(mapping)} : column)};
    await this.rebuildMappings(source, field);
    this.source = source;
  }

  async setObservations(mapping: ObservationMapping) {
    if (this.source.kind !== 'local') throw new Error('A local project is required.');
    const source = readSource({...this.source, observations: true, observationMapping: mapping}) as LocalProjectSource;
    const [experiment, series, method, branch, step, conditions, replicate] = observationFields.map(field =>
      'trim(cells[' + (source.observationMapping![field] + 1) + '])');
    await this.query('BEGIN TRANSACTION');
    try {
      await this.query('DELETE FROM studio_observations');
      await this.query(`INSERT INTO studio_observations
        SELECT ordinal, ${experiment}, ${series}, ${method}, ${branch}, try_cast(${step} AS BIGINT),
          ${conditions}, coalesce(${replicate}, '')
        FROM studio_rows WHERE ${experiment} <> '' AND ${series} <> '' AND ${method} <> ''
          AND ${branch} <> '' AND ${conditions} <> '' AND regexp_full_match(${step}, '[0-9]+')
          AND try_cast(${step} AS BIGINT) IS NOT NULL`);
      await this.query('UPDATE studio_project SET source = ?', [JSON.stringify(source)]);
      await this.query('COMMIT');
    } catch (error) {
      await this.query('ROLLBACK');
      throw error;
    }
    this.source = source;
  }

  private async rebuildMappings(source: LocalProjectSource, changedField?: number) {
    await this.query('BEGIN TRANSACTION');
    try {
      for (const [index, column] of source.columns.entries()) {
        if (changedField !== undefined && changedField !== index) continue;
        if (changedField !== undefined) await this.query('DELETE FROM studio_values WHERE field = ?', [index]);
        const mapping = column.mapping;
        if (!mapping) continue;
        const factor = mapping.quantity === 'unitless' ? 1 :
          unitFactor(mapping.quantity, mapping.inputUnit)! / unitFactor(mapping.quantity, mapping.analysisUnit)!;
        const decimal = source.decimal === '.' ? '\\.' : ',';
        const pattern = `[+-]?(?:[0-9]+(?:${decimal}[0-9]*)?|${decimal}[0-9]+)(?:[eE][+-]?[0-9]+)?`;
        await this.query(`INSERT INTO studio_values
          WITH cells AS (
            SELECT ordinal, regexp_replace(cells[?::BIGINT], '^[\\s\\p{Z}]+|[\\s\\p{Z}]+$', '', 'g') AS cell
            FROM studio_rows
          ), converted AS (
            SELECT ordinal, cell, CASE WHEN regexp_full_match(cell, ?)
              THEN try_cast(replace(cell, ',', '.') AS DOUBLE) * ? END AS number FROM cells
          )
          SELECT ordinal, ?, CASE WHEN isfinite(number) THEN number END,
            CASE WHEN cell IS NULL OR cell = '' THEN 'missing'
                 WHEN isfinite(number) THEN 'valid' ELSE 'invalid' END
          FROM converted`, [index + 1, pattern, factor, index]);
      }
      await this.query('UPDATE studio_project SET source = ?', [JSON.stringify(source)]);
      await this.query('COMMIT');
    } catch (error) {
      await this.query('ROLLBACK');
      throw error;
    }
  }
}
