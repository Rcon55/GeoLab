export type Scale='linear'|'log';
export type Bounds={min:number;max:number};
const valid=(n:number,scale:Scale)=>Number.isFinite(n)&&(scale!=='log'||n>0);
export function parseBounds(min:string,max:string,scale:Scale):Bounds{
 const number=(s:string)=>{const t=s.trim();return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)?Number(t):NaN;};
 const lo=number(min),hi=number(max);
 if(!valid(lo,scale)||!valid(hi,scale)||lo>=hi)throw new Error(scale==='log'?'Enter finite positive bounds with Min < Max.':'Enter finite bounds with Min < Max.');
 return {min:lo,max:hi};
}
export function autoBounds(values:number[],scale:Scale):Bounds{
 let lo=Infinity,hi=-Infinity;
 for(const v of values){if(valid(v,scale)){lo=Math.min(lo,v);hi=Math.max(hi,v);}}
 if(!Number.isFinite(lo))return scale==='log'?{min:1,max:10}:{min:0,max:1};
 if(scale==='log'){
  const a=Math.log10(lo),b=Math.log10(hi),pad=a===b?.5:Math.max((b-a)*.05,1e-12);
  const min=Math.max(Number.MIN_VALUE,10**(a-pad)),max=Math.min(Number.MAX_VALUE,10**(b+pad));
  return {min:Math.min(min,lo),max:Math.max(max,hi)};
 }
 const pad=lo===hi?(Math.abs(lo)*.05||.5):Math.max(Math.abs(lo),Math.abs(hi))*((hi/Math.max(Math.abs(lo),Math.abs(hi))-lo/Math.max(Math.abs(lo),Math.abs(hi)))*.05);
 let min=Math.max(-Number.MAX_VALUE,lo-pad),max=Math.min(Number.MAX_VALUE,hi+pad);
 if(min===max){min=Math.min(lo,lo===0?-.5:lo-Math.abs(lo)*.1);max=Math.max(hi,hi===0?.5:hi+Math.abs(hi)*.1);}
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>=max)return {min:Math.min(lo,0),max:Math.max(hi,Number.MIN_VALUE)};
 return {min,max};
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
export function logTickLabel(exponent:number):string{
 const value=10**exponent;
 if(!Number.isFinite(value)||value<=0)return '10^'+Number(exponent.toPrecision(5));
 if(value<.001||value>=10000)return value.toExponential(2).replace(/\.?0+e/,'e').replace('e+','e');
 return Number(value.toPrecision(5)).toString();
}
