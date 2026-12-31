import {BrowserProjectFile} from '../adapters/project/database';
import type {BrowserRawRow} from '../adapters/project/database';
import {defaultWorkspace, readSource, readWorkspace, withMappedAxes} from './contract';
import type {ProjectSource, ProjectWorkspace} from './contract';
import {checkLocal, convertLocal} from './convert';
import type {ScalarPairs} from './scalarPairs';
import type {ProjectProgress, ProjectStorage} from '../adapters/project/storage';
import {localSourceRef,releaseSourceRef,rowRef,fieldRef,localMeasurementRef} from '../../../../src/geolab/identity';

type OperationOptions = {signal?:AbortSignal;progress?:ProjectProgress};

function* sourceRows(rows: string[][], ordinals?:readonly string[]): Iterable<BrowserRawRow> {
  for (const [index, cells] of rows.entries()) yield [ordinals?.[index]??String(index + 1), cells];
}

export class StudioProject {
  private constructor(readonly file: BrowserProjectFile, readonly workspace: ProjectWorkspace,private readonly releaseIdentities?:ReadonlyMap<string,string>,
    readonly scalarPairs?:ScalarPairs) {}

  get source() {return this.file.source;}
  get storage() {return this.file.storage;}
  get sourceRevision(){const first=this.releaseIdentities?.values().next().value;if(first)return String(JSON.parse(first)[2]);return this.source.kind==='local'?localSourceRef(this.source.id):releaseSourceRef(this.source.datasetId,this.source.version);}
  sourceOrdinal(ref:string){if(this.releaseIdentities){for(const [ordinal,identity] of this.releaseIdentities)if(identity===ref)return ordinal;return undefined;}try{const parsed=JSON.parse(ref);return parsed[1]==='row'&&parsed[2]===this.sourceRevision?String(parsed[3]):undefined;}catch{return undefined;}}
  rowReference(ordinal:string){return this.releaseIdentities?.get(ordinal)??rowRef(this.sourceRevision,ordinal);}
  measurementReference(ordinal:string,field:number){return this.releaseIdentities?.get(ordinal)??localMeasurementRef(this.rowReference(ordinal),fieldRef(this.sourceRevision,field));}

  /** Opens a version 1 file that is already in browser storage. */
  static async open(storage: ProjectStorage, signal?: AbortSignal, progress?: ProjectProgress) {
    let workspace: ProjectWorkspace | undefined;
    const project = await BrowserProjectFile.openStaged(storage, {
      signal, progress,
      validate: ({source, workspacePayload}) => {workspace = readWorkspace(JSON.parse(workspacePayload), source);},
    });
    return new StudioProject(project, workspace!);
  }

  static async createFromRows(source: ProjectSource, rows?: string[][], observations?: string[][], options?: OperationOptions,ordinals?:readonly string[],releaseIdentities?:ReadonlyMap<string,string>,scalarPairs?:ScalarPairs) {
    let workspace = defaultWorkspace();
    if (source.kind === 'local' && source.columns.length === 1) {
      workspace = {...workspace, panels: workspace.panels.map(panel => ({...panel, settings: {...panel.settings, y: 0}}))};
    }
    workspace = withMappedAxes(readWorkspace(workspace, source), source, true);
    const project = await BrowserProjectFile.create(source, rows && sourceRows(rows,ordinals), observations, JSON.stringify(workspace), options);
    if (scalarPairs) {
      try {
        await project.query('CREATE TABLE release_scalars (ordinal BIGINT NOT NULL, sample VARCHAR NOT NULL, series VARCHAR NOT NULL)');
        const rows = [...scalarPairs.rows()];
        for (let start = 0; start < rows.length; start += 1024) {
          options?.signal?.throwIfAborted();
          const batch = rows.slice(start, start + 1024);
          await project.query('INSERT INTO release_scalars VALUES ' + batch.map(() => '(?::BIGINT, ?, ?)').join(','), batch.flat());
        }
      } catch (error) {
        await project.storage.dispose();
        throw error;
      }
    }
    return new StudioProject(project, workspace,releaseIdentities,scalarPairs);
  }

  /** Reads a local table for screens. The size is checked before the cells come to memory. */
  async toSession() {
    const source = this.source;
    if (source.kind !== 'local') throw new Error('A project source could not be initialized.');
    const [size] = (await this.query('SELECT count(*)::DOUBLE AS rows, coalesce(sum(list_sum([length(cell) for cell in cells])), 0)::DOUBLE AS chars FROM studio_rows')).toArray();
    checkLocal(source, this.workspace, {rows: size.rows, chars: size.chars});
    const rows = (await this.query('SELECT ordinal::VARCHAR AS ordinal, cells FROM studio_rows ORDER BY studio_rows.ordinal')).toArray();
    return convertLocal(source, this.workspace, {ordinals: rows.map(row => row.ordinal), rows: rows.map(row => Array.from(row.cells as Iterable<string>))});
  }

  query(...args: Parameters<BrowserProjectFile['query']>) {
    return this.file.query(...args);
  }

  save(workspace: ProjectWorkspace) {
    return this.file.saveWorkspacePayload(JSON.stringify(readWorkspace(workspace, this.source)));
  }

  setMapping(...args: Parameters<BrowserProjectFile['setMapping']>) {
    return this.file.setMapping(...args);
  }

  setObservations(...args: Parameters<BrowserProjectFile['setObservations']>) {
    return this.file.setObservations(...args);
  }
}
