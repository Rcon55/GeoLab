import type {TableSource} from '../explorerData';
import {BrowserProjectFile} from '../adapters/project/database';
import type {BrowserRawRow} from '../adapters/project/database';
import {canonicalMapping, defaultWorkspace, readSource, readWorkspace} from './contract';
import type {ProjectSource, ProjectWorkspace, PublicProjectSource} from './contract';
import type {ProjectProgress} from '../adapters/project/storage';

type OperationOptions = {signal?:AbortSignal;progress?:ProjectProgress};

function* sourceRows(rows: string[][]): Iterable<BrowserRawRow> {
  for (const [index, cells] of rows.entries()) yield [String(index + 1), cells];
}

export class StudioProject {
  private constructor(readonly file: BrowserProjectFile, readonly workspace: ProjectWorkspace) {}

  get source() {return this.file.source;}
  get storage() {return this.file.storage;}

  static async open(file: File, signal?: AbortSignal, progress?: ProjectProgress) {
    let workspace: ProjectWorkspace | undefined;
    const project = await BrowserProjectFile.open(file, {
      signal, progress,
      validate: ({source, workspacePayload}) => {workspace = readWorkspace(JSON.parse(workspacePayload), source);},
    });
    return new StudioProject(project, workspace!);
  }

  static async create(table: TableSource | undefined, publicSource?: PublicProjectSource, options?: OperationOptions) {
    const source = readSource(table ? {
      kind: 'local', id: table.id, name: table.name, decimal: table.decimal, observations: false,
      columns: table.table.headers.map((name, index) => {
        const mapping = table.units?.[index];
        return {name, reportedUnit: null, mapping: mapping?.unit ? canonicalMapping(mapping.quantity, mapping.unit) : null};
      }),
    } : publicSource);
    return StudioProject.createFromRows(source, table?.table.rows, undefined, options);
  }

  static async createFromRows(source: ProjectSource, rows?: string[][], observations?: string[][], options?: OperationOptions) {
    let workspace = defaultWorkspace();
    if (source.kind === 'local' && source.columns.length === 1) {
      workspace = {...workspace, panels: workspace.panels.map(panel => ({...panel, settings: {...panel.settings, y: 0}}))};
    }
    workspace = readWorkspace(workspace, source);
    const project = await BrowserProjectFile.create(source, rows && sourceRows(rows), observations, JSON.stringify(workspace), options);
    return new StudioProject(project, workspace);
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
