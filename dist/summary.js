import {marketDay,nextTradingDay} from './market.js';
export function valid(a,last){
 return Array.isArray(a)&&a.length>=45&&a.at(-1)?.day===last&&a.every((x,i)=>x&&/^\d{4}-\d\d-\d\d$/.test(x.day)&&(!i||x.day>a[i-1].day)&&[x.op,x.close,x.low,x.ema,x.atr].every(v=>Number.isFinite(v)&&v>0)&&x.low<=x.close)&&nextTradingDay(a.at(-2).day)===last;
}
export function series(rows){
 let value=1,peak=1,dd=0,prior;
 return rows.map(x=>{
  if(!marketDay(x.date)||!Number.isFinite(x.nav)||!Number.isFinite(x.flow)||x.nav<=0||x.nav-x.flow<=0||prior&&prior.date>=x.date||!['守纪','偏离','未评价'].includes(x.review))throw Error('请核对日期顺序、净值与资金变动');
  if(prior)value*=(x.nav-x.flow)/prior.nav;
  peak=Math.max(peak,value);dd=Math.min(dd,value/peak-1);prior=x;
  return {value,dd,draw:value/peak-1};
 });
}
// Price-only, fractional-share benchmark, first allocation at first recorded close.
export function benchmark(data,rows,w){
 const days=data.SOXX,other=data.GLD;
 let cash=1,a=0,b=0,started=false;const v=[];
 for(let i=1;i<days.length&&v.length<rows.length;i++){
  const x=days[i],y=other[i],p=days[i-1],q=other[i-1];
  if(!y||!q||y.day!==x.day||p.day!==q.day)return [];
  if(!started&&x.day!==rows[0].date)continue;
  const reset=x.day.slice(0,7)!==p.day.slice(0,7);
  if(!started||reset){
   const px=started?x.op:x.close,py=started?y.op:y.close;
   const m=days.findLastIndex(t=>t.day.slice(0,7)<x.day.slice(0,7));if(m<0)return [];
   const net=cash+a*px+b*py;
   a=days[m].close>days[m].ema?net*w/px:0;b=other[m].close>other[m].ema?net*.3/py:0;
   cash=net-a*px-b*py;started=true;
  }
  if(rows[v.length].date===x.day)v.push(cash+a*x.close+b*y.close);
 }
 return v.length===rows.length?v:[];
}
