import {LasError,readLas} from '../../../../src/geolab/well_logs.ts';
import type {LasProblem,LogSet} from '../../../../src/geolab/well_logs.ts';
import type {Encoding} from '../../../../src/geolab/table_import.ts';

export type LasRequest={file:File;encoding?:Encoding};
export type LasReply={logs:LogSet;checksum:string}|{problem:LasProblem;line?:number}|{failure:string};
const post=(reply:LasReply,transfer:Transferable[]=[])=>(self as unknown as Worker).postMessage(reply,transfer);

self.onmessage=async({data:{file,encoding}}:MessageEvent<LasRequest>)=>{
  try{
    const bytes=new Uint8Array(await file.arrayBuffer());
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const logs=readLas(bytes,encoding);
    post({logs,checksum:Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('')},
      [logs.depthsM.buffer as ArrayBuffer,...logs.curves.map(curve=>curve.values.buffer as ArrayBuffer)]);
  }catch(error){
    post(error instanceof LasError?{problem:error.code,line:error.line}:{failure:error instanceof Error?error.message:String(error)});
  }
};
