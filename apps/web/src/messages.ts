/** Puts values into a translated template such as “Row {row}”. */
export const fillMessage=(template:string,values:Record<string,string|number>={})=>
  template.replace(/\{(\w+)\}/g,(placeholder,name:string)=>String(values[name]??placeholder));
