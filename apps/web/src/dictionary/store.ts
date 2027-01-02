import {copyFile,openLocalWriter} from '../adapters/browserFiles.ts';
import {freeName,freshSet,maxEntries,readSet,remember,writeSet} from './set.ts';
import type {DictionarySet} from './set.ts';

const directoryName='geolab-dictionaries',activeKey='geolab.dictionary';
export type StoredSet={set:DictionarySet;/** Number of the last saved change. Zero before the first one. */revision:number;/** Changes since the set was last saved to a file. */unfiled:boolean};
export type StoreState={
  ready:boolean;
  /** False when sets live only until the tab closes. */kept:boolean;
  sets:readonly StoredSet[];/** Absent for the built-in dictionary alone. */active?:string;
  /** A set that another tab changed or deleted. It takes no more edits here until the person decides. */conflict?:string;
  /** Whether the last edit of the active set, or the last deletion, can be taken back. */undo?:'edit'|'deletion';
};
/** Where sets are written. A revision of the disk that is not the expected one is never overwritten. */
export type SetStorage={
  read():Promise<StoredSet[]>;
  /** False when another tab was faster. A missing set means deletion. */
  write(id:string,expected:number,next:StoredSet|undefined):Promise<boolean>;
};

/** One file for a revision: a file that was being written when the tab closed never hides the one before it. */
export function browserStorage():SetStorage|undefined{
  if(typeof navigator.storage?.getDirectory!=='function'||!navigator.locks)return undefined;
  const open=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle(directoryName,{create:true});
  const list=async(directory:FileSystemDirectoryHandle)=>{
    const files:{name:string;id:string;revision:number}[]=[];
    for await(const name of (directory as unknown as {keys():AsyncIterable<string>}).keys()){
      const match=/^([0-9a-zA-Z-]+)\.(\d+)\.json$/.exec(name);
      if(match)files.push({name,id:match[1],revision:Number(match[2])});
    }
    return files.sort((a,b)=>b.revision-a.revision);
  };
  const load=async(directory:FileSystemDirectoryHandle,{name,id,revision}:{name:string;id:string;revision:number}):Promise<StoredSet|undefined>=>{
    try{
      const {set,unfiled}=JSON.parse(await (await (await directory.getFileHandle(name)).getFile()).text()) as {set:unknown;unfiled:unknown};
      const read=readSet(set);
      return read.id===id?{set:read,revision,unfiled:unfiled===true}:undefined;
    }catch{return undefined;}
  };
  const latest=async(directory:FileSystemDirectoryHandle,files:{name:string;id:string;revision:number}[])=>{
    for(const file of files){const stored=await load(directory,file);if(stored)return stored;}
  };
  return {
    read:async()=>await navigator.locks.request(directoryName,async()=>{
      const directory=await open(),files=await list(directory),sets:StoredSet[]=[];
      for(const id of new Set(files.map(file=>file.id))){const stored=await latest(directory,files.filter(file=>file.id===id));if(stored)sets.push(stored);}
      return sets;
    }),
    write:async(id,expected,next)=>await navigator.locks.request(directoryName,async()=>{
      const directory=await open(),files=(await list(directory)).filter(file=>file.id===id);
      if(((await latest(directory,files))?.revision??0)!==expected)return false;
      if(next)await copyFile(new Blob([JSON.stringify({unfiled:next.unfiled,set:writeSet(next.set)})]),await openLocalWriter([directoryName,`${id}.${next.revision}.json`]));
      for(const file of files)if(file.revision!==next?.revision)await directory.removeEntry(file.name).catch(()=>{});
      return true;
    }),
  };
}
export type Remembered={get():string|null;set(id:string|null):void};
const browserChoice:Remembered={
  get(){try{return localStorage.getItem(activeKey);}catch{return null;}},
  set(id){try{if(id===null)localStorage.removeItem(activeKey);else localStorage.setItem(activeKey,id);}catch{/* The choice lasts until the tab closes. */}},
};

type Step={id:string;/** The set before the edit or the deletion. */before:StoredSet;deletion:boolean};
/** Sets of this browser. The page changes at once, and writing follows in the same order. */
export class DictionaryStore{
  private state:StoreState={ready:false,kept:true,sets:[]};
  private readonly listeners=new Set<()=>void>();
  private steps:Step[]=[];
  private queue:Promise<void>=Promise.resolve();
  private loading:Promise<void>|undefined;
  /** Revision of every set on the disk, as this tab knows it. */
  private readonly saved=new Map<string,number>();
  private readonly storage:SetStorage|undefined;
  private readonly choice:Remembered;
  constructor(storage:SetStorage|undefined,choice:Remembered){this.storage=storage;this.choice=choice;}

  readonly subscribe=(listener:()=>void)=>{this.listeners.add(listener);return ()=>{this.listeners.delete(listener);};};
  readonly current=()=>this.state;
  get active(){return this.state.sets.find(({set})=>set.id===this.state.active)?.set;}

  private put(patch:Partial<StoreState>){
    const next={...this.state,...patch},last=this.lastStep(next.active);
    this.state={...next,undo:last&&(last.deletion?'deletion':'edit')};
    for(const listener of this.listeners)listener();
  }
  private lastStep(active:string|undefined){return [...this.steps].reverse().find(step=>step.deletion||step.id===active);}

  load(){
    return this.loading??=(async()=>{
      let sets:StoredSet[]=[],kept=!!this.storage;
      try{sets=await this.storage?.read()??[];}catch{kept=false;}
      for(const {set,revision} of sets)this.saved.set(set.id,revision);
      const wanted=this.choice.get();
      this.put({ready:true,kept,sets:this.order(sets),active:sets.some(({set})=>set.id===wanted)?wanted!:undefined});
    })();
  }
  private order=(sets:readonly StoredSet[])=>[...sets].sort((a,b)=>a.set.name.localeCompare(b.set.name));
  /** Resolves when every change so far is written. */
  settled=()=>this.queue;

  private replace(id:string,next:StoredSet|undefined,patch:Partial<StoreState>={}){
    const others=this.state.sets.filter(({set})=>set.id!==id);
    this.put({sets:next?this.order([...others,next]):others,...patch});
  }
  private write(id:string,next:StoredSet|undefined){
    this.queue=this.queue.then(async()=>{
      if(!this.state.kept||this.state.conflict===id)return;
      try{
        const revision=(this.saved.get(id)??0)+1;
        if(!await this.storage!.write(id,this.saved.get(id)??0,next&&{...next,revision})){this.put({conflict:id,active:this.state.sets.some(({set})=>set.id===id)?id:this.state.active});return;}
        if(next)this.saved.set(id,revision);else this.saved.delete(id);
      }catch{
        // The work goes on in memory, and the page says that it will not outlive the tab.
        this.put({kept:false});
      }
    });
  }

  choose(id:string|undefined){this.choice.set(id??null);this.put({active:id});}
  create(set:DictionarySet,unfiled=true){
    // Safari can still remove the data of a site after a week without visits, so this is only a request.
    if(this.state.kept)void navigator.storage?.persist?.().catch(()=>{});
    const stored={set,revision:0,unfiled};
    this.choice.set(set.id);
    this.replace(set.id,stored,{active:set.id});
    this.write(set.id,stored);
  }
  /** False when the set waits for a decision about a change of another tab. */
  change(id:string,edit:(set:DictionarySet)=>DictionarySet,unfiled=true):boolean{
    const before=this.state.sets.find(({set})=>set.id===id);
    if(!before||this.state.conflict===id)return false;
    const set=edit(before.set);
    if(set===before.set)return true;
    const next={...before,set,unfiled};
    this.steps.push({id,before,deletion:false});
    this.replace(id,next);
    this.write(id,next);
    return true;
  }
  filed(id:string,/** What the file holds. A later edit is still not in it. */set:DictionarySet){
    const before=this.state.sets.find(item=>item.set.id===id);
    if(!before||before.set!==set||!before.unfiled)return;
    const next={...before,unfiled:false};
    this.replace(id,next);this.write(id,next);
  }
  remove(id:string){
    const before=this.state.sets.find(({set})=>set.id===id);
    if(!before)return;
    this.steps.push({id,before,deletion:true});
    if(this.state.active===id)this.choice.set(null);
    this.replace(id,undefined,this.state.active===id?{active:undefined}:{});
    this.write(id,undefined);
  }
  undo(){
    const step=this.lastStep(this.state.active);
    if(!step||this.state.conflict===step.id)return;
    this.steps.splice(this.steps.lastIndexOf(step),1);
    const next={...step.before,unfiled:true};
    if(step.deletion)this.choice.set(step.id);
    this.replace(step.id,next,step.deletion?{active:step.id}:{});
    this.write(step.id,next);
  }
  /** Takes the set as the other tab left it. Edits of this tab since then are dropped or go to a copy. */
  async resolve(copy?:(set:DictionarySet)=>DictionarySet){
    const id=this.state.conflict;
    if(!id)return;
    const mine=this.state.sets.find(({set})=>set.id===id)?.set,found=(await this.storage!.read()).find(({set})=>set.id===id);
    if(found)this.saved.set(id,found.revision);else this.saved.delete(id);
    this.steps=this.steps.filter(step=>step.id!==id);
    const active=found?this.state.active:this.state.active===id?undefined:this.state.active;
    this.replace(id,found,{conflict:undefined,active});
    if(mine&&copy)this.create(copy(mine));
  }
}

export const dictionaryStore=new DictionaryStore(typeof navigator==='undefined'?undefined:browserStorage(),browserChoice);

export type Choice=Parameters<typeof remember>[1][number];
/** A set that waits for a decision, or a full one, takes no names from an import. */
export const canRemember=({conflict,active,sets}:StoreState,count=1)=>{
  const set=sets.find(({set})=>set.id===active)?.set;
  return !set||conflict!==active&&set.quantities.length+set.mnemonics.length+count<=maxEntries;
};
/** Writes the names that the person asked to remember. Without a set of their own it makes one. */
export function rememberChoices(choices:readonly Choice[],name:string,store=dictionaryStore){
  const state=store.current();
  if(!choices.length||!canRemember(state,choices.length))return;
  if(store.active)store.change(store.active.id,set=>remember(set,choices));
  else store.create(remember(freshSet(freeName(name,state.sets.map(({set})=>set.name))),choices));
}
