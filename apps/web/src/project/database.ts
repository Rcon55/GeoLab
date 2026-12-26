import type {TableSource} from '../explorerData';
import {BrowserProjectFile} from '../adapters/project/database';
import type {BrowserRawRow} from '../adapters/project/database';
import {canonicalMapping, defaultWorkspace, readSource, readWorkspace, withMappedAxes} from './contract';
import type {ProjectSource, ProjectWorkspace, PublicProjectSource} from './contract';
import type {ProjectProgress} from '../adapters/project/storage';
import {localSourceRef,releaseSourceRef,rowRef,fieldRef,localMeasurementRef} from '../../../../src/geolab/identity';

type OperationOptions = {signal?:AbortSignal;progress?:ProjectProgress};

function* sourceRows(rows: string[][], ordinals?:readonly string[]): Iterable<BrowserRawRow> {
  for (const [index, cells] of rows.entries()) yield [ordinals?.[index]??String(index + 1), cells];
}

export class StudioProject {
  private constructor(readonly file: BrowserProjectFile, readonly workspace: ProjectWorkspace,private readonly releaseIdentities?:ReadonlyMap<string,string>) {}

  get source() {return this.file.source;}
  get storage() {return this.file.storage;}
  get sourceRevision(){const first=this.releaseIdentities?.values().next().value;if(first)return String(JSON.parse(first)[2]);return this.source.kind==='local'?localSourceRef(this.source.id):releaseSourceRef(this.source.datasetId,this.source.version);}
  sourceOrdinal(ref:string){if(this.releaseIdentities){for(const [ordinal,identity] of this.releaseIdentities)if(identity===ref)return ordinal;return undefined;}try{const parsed=JSON.parse(ref);return parsed[1]==='row'&&parsed[2]===this.sourceRevision?String(parsed[3]):undefined;}catch{return undefined;}}
  rowReference(ordinal:string){return this.releaseIdentities?.get(ordinal)??rowRef(this.sourceRevision,ordinal);}
  measurementReference(ordinal:string,field:number){return this.releaseIdentities?.get(ordinal)??localMeasurementRef(this.rowReference(ordinal),fieldRef(this.sourceRevision,field));}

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
    return StudioProject.createFromRows(source, table?.table.rows, undefined, options,table?.identity?.ordinals);
  }

  static async createFromRows(source: ProjectSource, rows?: string[][], observations?: string[][], options?: OperationOptions,ordinals?:readonly string[],releaseIdentities?:ReadonlyMap<string,string>) {
    let workspace = defaultWorkspace();
    if (source.kind === 'local' && source.columns.length === 1) {
      workspace = {...workspace, panels: workspace.panels.map(panel => ({...panel, settings: {...panel.settings, y: 0}}))};
    }
    workspace = withMappedAxes(readWorkspace(workspace, source), source);
    const project = await BrowserProjectFile.create(source, rows && sourceRows(rows,ordinals), observations, JSON.stringify(workspace), options);
    return new StudioProject(project, workspace,releaseIdentities);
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
