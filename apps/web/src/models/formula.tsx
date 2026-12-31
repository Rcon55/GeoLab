import {createElement} from 'react';
import type {ReactNode} from 'react';

// Formulas are MathML, which Chromium and Safari draw without a library.
const tag=(name:string)=>(...children:ReactNode[])=>createElement(name,null,...children);
export const row=tag('mrow'),sub=tag('msub'),sup=tag('msup'),frac=tag('mfrac'),root=tag('msqrt'),i=tag('mi'),n=tag('mn'),o=tag('mo');
export const Formula=({label,children}:{label:string;children:ReactNode})=>createElement('math',{'aria-label':label,displaystyle:'true',className:'model-formula'},children);
