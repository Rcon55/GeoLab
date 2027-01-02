import schema from '../../../../../src/geolab/project_io/v1.sql?raw';
import schemaShapes from '../../../../../src/geolab/project_io/v1-shapes.sql?raw';
import convertField from '../../../../../src/geolab/project_io/v1-typed-field.sql?raw';
import {observationFields, projectV1, readMapping, readSource, v1UnitFactor} from '../../../../../src/geolab/project_io/source.ts';
import type {FieldMapping, LocalProjectSource, ObservationMapping, ProjectSource} from '../../../../../src/geolab/project_io/source.ts';
import {projectV2, projectV3} from '../../../../../src/geolab/project_io/session.ts';
import {ProjectStorage} from './storage';
import type {ProjectProgress} from './storage';

type Arg = string | number | null;
type Metadata = {source: ProjectSource; workspacePayload: string};
export type BrowserRawRow = readonly [ordinal: string, cells: string[]];

export class BrowserProjectFile {
  private constructor(
    readonly storage: ProjectStorage,
    public source: ProjectSource,
    public workspacePayload: string,
  ) {}

  /** Copies a file to browser storage and opens it for reading. The caller reads the version that it found. */
  static async stage(file: File, options?: {signal?: AbortSignal; progress?: ProjectProgress}) {
    const storage = await ProjectStorage.stage(file, options?.signal, options?.progress);
    try {
      await storage.open(true, options?.progress);
      options?.progress?.('Validating project…');
      return {storage, version: await BrowserProjectFile.version(storage)};
    } catch (error) {
      await storage.dispose();
      throw error;
    }
  }

  static async openStaged(storage: ProjectStorage, options?: {
    signal?: AbortSignal;
    validate?: (metadata: Metadata) => void;
    progress?: ProjectProgress;
  }) {
    try {
      const project = await BrowserProjectFile.read(storage);
      options?.validate?.(project);
      options?.signal?.throwIfAborted();
      await storage.open(false, options?.progress);
      return project;
    } catch (error) {
      await storage.dispose();
      throw error;
    }
  }

  private static async shapes({connection}: ProjectStorage) {
    return new Map<string, string>((await connection.query(schemaShapes)).toArray().map(row => [row.table_name, row.shape]));
  }

  private static async version(storage: ProjectStorage): Promise<number> {
    const shapes = await BrowserProjectFile.shapes(storage);
    if (shapes.get('studio_project') !== projectV1.tables.studio_project) {
      throw new Error('This file is not a GeoLab Studio project.');
    }
    const headers = (await storage.connection.query('SELECT format, version FROM studio_project LIMIT 2')).toArray();
    if (headers.length !== 1 || headers[0].format !== projectV1.format) throw new Error('This file is not a GeoLab Studio project.');
    const {version} = headers[0];
    if (version !== projectV1.version && version !== projectV2.version && version !== projectV3) throw new Error('Unsupported Studio project version: ' + version);
    return version;
  }

  private static async read(storage: ProjectStorage) {
    const connection = storage.connection;
    const shapes = await BrowserProjectFile.shapes(storage);
    if (Object.entries(projectV1.tables).some(([table, shape]) => shapes.get(table) !== shape)) {
      throw new Error('Invalid Studio project schema.');
    }
    const rows = (await connection.query(
      'SELECT source, workspace FROM studio_project WHERE length(source) <= ' + projectV1.maxMetadataChars +
      ' AND length(workspace) <= ' + projectV1.maxMetadataChars + ' LIMIT 1',
    )).toArray();
    if (rows.length !== 1) throw new Error('Invalid Studio project metadata.');
    return new BrowserProjectFile(storage, readSource(JSON.parse(rows[0].source)), rows[0].workspace);
  }

  static async create(source: ProjectSource, rows?: Iterable<BrowserRawRow> | AsyncIterable<BrowserRawRow>, observations?: string[][],
    workspacePayload = JSON.stringify(projectV1.emptyWorkspace), options?: {signal?:AbortSignal;progress?:ProjectProgress}) {
    source = readSource(source);
    const metadata = JSON.stringify(source);
    if (metadata.length > projectV1.maxMetadataChars || workspacePayload.length > projectV1.maxMetadataChars) {
      throw new Error('Studio project metadata is too large.');
    }
    const storage = await ProjectStorage.stage(undefined, options?.signal, options?.progress);
    const project = new BrowserProjectFile(storage, source, workspacePayload);
    try {
      await storage.open(false, options?.progress);
      options?.progress?.('Writing project data…');
      await project.query(schema);
      await project.query('INSERT INTO studio_project VALUES (?, ?, ?, ?)',
        [projectV1.format, projectV1.version, metadata, workspacePayload]);
      if (source.kind === 'local') {
        if (rows) await project.insertRows(rows, source.columns.length, options?.signal);
        await project.rebuildMappings(source);
        if (observations) {
          for (let start = 0; start < observations.length; start += 256) {
            const batch = observations.slice(start, start + 256);
            const values = batch.map(() => '(?::BIGINT, ?, ?, ?, ?, ?::BIGINT, ?, ?)').join(',');
            await project.query('INSERT INTO studio_observations VALUES ' + values, batch.flat());
          }
        }
      } else if (rows || observations?.length) {
        throw new Error('A pinned public source stores only its release reference.');
      }
      options?.signal?.throwIfAborted();
      return project;
    } catch (error) {
      await storage.dispose();
      throw error;
    }
  }

  private async insertRows(rows: Iterable<BrowserRawRow> | AsyncIterable<BrowserRawRow>, width: number, signal?: AbortSignal) {
    const batchSize = Math.floor(4096 / (width + 1));
    const batch: BrowserRawRow[] = [];
    let last = 0n;
    const flush = async () => {
      signal?.throwIfAborted();
      const placeholders = batch.map(([, cells]) => '(?::BIGINT, [' + cells.map(() => '?').join(',') + '])');
      await this.query('INSERT INTO studio_rows VALUES ' + placeholders.join(','),
        batch.flatMap(([ordinal, cells]) => [ordinal, ...cells]));
      batch.length = 0;
    };
    for await (const [ordinal, cells] of rows) {
      const id = /^[1-9][0-9]{0,18}$/.test(ordinal) ? BigInt(ordinal) : 0n;
      if (id <= last || id > 9223372036854775807n || !cells.length || cells.length > width ||
          cells.some(cell => typeof cell !== 'string')) throw new Error('Invalid project source row.');
      last = id;
      batch.push([ordinal, cells]);
      if (batch.length === batchSize) await flush();
    }
    if (batch.length) await flush();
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

  async saveWorkspacePayload(payload: string) {
    if (payload.length > projectV1.maxMetadataChars) throw new Error('Studio project metadata is too large.');
    await this.query('UPDATE studio_project SET workspace = ?', [payload]);
    this.workspacePayload = payload;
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
        const factor = v1UnitFactor(mapping.quantity, mapping.inputUnit)! / v1UnitFactor(mapping.quantity, mapping.analysisUnit)!;
        await this.query(convertField, [index + 1, source.decimal, factor, index]);
      }
      await this.query('UPDATE studio_project SET source = ?', [JSON.stringify(source)]);
      await this.query('COMMIT');
    } catch (error) {
      await this.query('ROLLBACK');
      throw error;
    }
  }
}
