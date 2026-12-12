export type Scale='linear'|'log';
export type Bounds={min:number;max:number};
const valid=(n:number,scale:Scale)=>Number.isFinite(n)&&(scale!=='log'||n>0);
export function parseBounds(min:string,max:string,scale:Scale):Bounds{
 const number=(s:string)=>{const t=s.trim();return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)?Number(t):NaN;};
 const lo=number(min),hi=number(max);
 if(!valid(lo,scale)||!valid(hi,scale)||lo>=hi)throw new Error(scale==='log'?'Enter finite positive bounds with Min < Max.':'Enter finite bounds with Min < Max.');
 return {min:lo,max:hi};
}
function niceStep(span:number):number {
 const rough=span/5;
 const power=10**Math.floor(Math.log10(rough));
 if(!Number.isFinite(power)||power===0)return NaN;
 return ([1,2,2.5,5,10].find(step=>step>=rough/power)??10)*power;
}

export function autoBounds(values:number[],scale:Scale):Bounds{
 let lo=Infinity,hi=-Infinity;
 for(const v of values){if(valid(v,scale)){lo=Math.min(lo,v);hi=Math.max(hi,v);}}
 if(!Number.isFinite(lo))return scale==='log'?{min:1,max:10}:{min:0,max:1};
 if(scale==='log'){
  const a=Math.log10(lo),b=Math.log10(hi),pad=a===b?.12:(b-a)*.05;
  const snap=(exponent:number,upper:boolean)=>{
   if(b-a>=1)return Number('1e'+(upper?Math.ceil(exponent):Math.floor(exponent)));
   const decade=Math.floor(exponent);
   const ratio=10**(exponent-decade);
   const marks=[1,2,2.5,5,10];
   const mark=upper?marks.find(n=>n>=ratio):[...marks].reverse().find(n=>n<=ratio);
   return Number((mark??1)+'e'+decade);
  };
  return {
   min:Math.min(lo,Math.max(Number.MIN_VALUE,snap(a-pad,false))),
   max:Math.max(hi,Math.min(Number.MAX_VALUE,snap(b+pad,true))),
  };
 }
 if(lo===0&&hi===0)return {min:0,max:1};
 const pad=lo===hi?(Math.abs(lo)*.05||Number.MIN_VALUE):hi*.05-lo*.05;
 const lower=Math.max(lo>=0?0:-Number.MAX_VALUE,lo-pad);
 const upper=Math.min(Number.MAX_VALUE,hi+pad);
 const step=niceStep(upper-lower);
 const snap=(value:number,upper:boolean)=>{
  const multiple=upper?Math.ceil(value/step):Math.floor(value/step);
  return Number((multiple*step).toPrecision(12));
 };
 const min=Math.min(lower,Math.max(lo>=0?0:-Number.MAX_VALUE,snap(lower,false)));
 const max=Math.max(upper,Math.min(Number.MAX_VALUE,snap(upper,true)));
 return Number.isFinite(min)&&Number.isFinite(max)&&min<max?{min,max}:
  lower<upper?{min:lower,max:upper}:{min:Math.min(lo,0),max:Math.max(hi,Number.MIN_VALUE)};
}
export const inBounds=(value:number,b:Bounds)=>value>=b.min&&value<=b.max;
export type Bin={lower:number;upper:number;count:number};
export function axisHistogram(values:number[],bounds:Bounds,scale:Scale,count=20):Bin[]{
 if(!Number.isInteger(count)||count<1||count>100)throw new Error('Invalid histogram bin count');
 const {min,max}=bounds;
 if(!valid(min,scale)||!valid(max,scale)||min>=max)return [];
 const a=scale==='log'?Math.log10(min):min,b=scale==='log'?Math.log10(max):max;
 const edges=[min];
 for(let i=1;i<count;i++){const t=i/count,v=scale==='log'?10**(a*(1-t)+b*t):a*(1-t)+b*t;if(v>edges[edges.length-1]&&v<max)edges.push(v);}
 edges.push(max);
 const bins=edges.slice(0,-1).map((lower,i)=>({lower,upper:edges[i+1],count:0}));
 for(const v of values){if(!valid(v,scale)||!inBounds(v,bounds))continue;const i=bins.findIndex((bin,i)=>v>=bin.lower&&(v<bin.upper||(i===bins.length-1&&v===bin.upper)));if(i>=0)bins[i].count++;}
 return bins;
}
export function marginalHistograms(points:readonly (readonly [number,number])[],x:Bounds,y:Bounds,xScale:Scale,yScale:Scale,count=20){
 const visible=points.filter(p=>valid(p[0],xScale)&&valid(p[1],yScale)&&inBounds(p[0],x)&&inBounds(p[1],y));
 return {x:axisHistogram(visible.map(p=>p[0]),x,xScale,count),y:axisHistogram(visible.map(p=>p[1]),y,yScale,count),count:visible.length};
}

// Transform only renderer coordinates; scientific values and manual bounds stay in data units.
// This avoids native log-axis rounding of very small SI values.
export function renderCoordinate(value:number,scale:Scale):number{
 return scale==='log'?Math.log10(value):value;
}
const superscript:Record<string,string>={'-':'⁻','0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'};
const powerLabel=(exponent:number)=>'10'+String(exponent).split('').map(character=>superscript[character]).join('');

export function axisTickLabel(value:number):string {
 if(value===0)return '0';
 if(!Number.isFinite(value))return String(value);
 const [coefficient,exponent]=value.toExponential(3).split('e');
 if(Number(exponent)<=-4||Number(exponent)>=5){
  const number=Number(coefficient);
  return (number===1?'':number===-1?'−':number+' × ')+powerLabel(Number(exponent));
 }
 return Number(value.toPrecision(4)).toString();
}

export function logTickLabel(exponent:number):string {
 const rounded=Math.round(exponent);
 if(Math.abs(exponent-rounded)<1e-9)return rounded===0?'1':powerLabel(rounded);
 return axisTickLabel(10**exponent);
}
