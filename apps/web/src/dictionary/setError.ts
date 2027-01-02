/** A message template with its values. The template is also the translation key. */
export class SetError extends Error{
  readonly values:Record<string,string|number>;
  constructor(message:string,values:Record<string,string|number>={}){super(message);this.values=values;}
}
