export const pages = {
  '/workspace':'Workspace',
  '/import':'Import',
  '/capillary':'Capillary Lab',
  '/models':'Model catalog',
  '/dictionary':'Dictionaries',
  '/hydrostatic':'Hydrostatic pressure',
} as const;
export type Page=keyof typeof pages;
type Address={pathname:string;hash:string};
const moved:Record<string,string>={
  '/':'/workspace','/explorer':'/workspace','/database':'/import','/manager':'/import','/datasets':'/import#sources',
};
const hashes:Record<string,string>={'#explorer':'/workspace','#data':'/import#sources','#lab':'/capillary'};
const removed=['/database','/manager'];
const trimmed=({pathname}:Address)=>pathname.replace(/\/$/,'')||'/';

/** Current address of a page that was moved, or undefined when the address is current. */
export function redirect(address:Address):string|undefined{
  const path=trimmed(address);
  return (path==='/'?hashes[address.hash]:undefined)??moved[path];
}
export function pageAt(address:Address):Page|null{
  const path=(redirect(address)??trimmed(address)).split('#')[0];
  return Object.hasOwn(pages,path)?path as Page:null;
}
/** A page that no longer exists, so its replacement explains where the content went. */
export const isRemoved=(address:Address)=>removed.includes(trimmed(address));
/** Keeps the query and puts the fragment of the new address last. */
export function redirectedUrl(target:string,search:string){
  const [path,fragment]=target.split('#');
  return path+search+(fragment?'#'+fragment:'');
}
