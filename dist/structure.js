// Research only. No inputs to assess(), order sizing or protective stops.
import {marketClock,marketDay} from './market.js';
import {positive,distance,trigger} from './duo.js';
export const ratios=[0,.191,.382,.5,.618,.809,1];
const zones=['深度回撤','回撤','趋势修复','强势确认','趋势延续','高位'];
const valid=b=>b&&[b.low,b.high,b.close].every(positive)&&b.low<=b.close&&b.close<=b.high;
export const periods=['日线','4小时','1小时','30分钟'];
export function session(day,rows,step){
  const c=marketClock(day+'T16:00:00Z');
  if(!c.open||!Array.isArray(rows))return [];
  const count=(c.close-570)/30;
  // Some feeds include a 13:00 post-market print on a shortened session.
  rows=rows.filter(row=>!(Array.isArray(row)&&Number.isInteger(row[0])&&row[0]>=count));
  if(rows.length!==count)return [];
  const out=[];
  for(let i=0;i<rows.length;i++){
    if(!Array.isArray(rows[i]))return [];
    const [j,o,h,l,v]=rows[i];
    if(i!==j||!positive(o)||o<l||o>h||!valid({low:l,high:h,close:v}))return [];
    if(!(i%step))out.push({day,high:h,low:l,close:v});
    const b=out.at(-1);
    b.high=Math.max(b.high,h);b.low=Math.min(b.low,l);b.close=v;
  }
  return out;
}
export function frames(daily,raw,last){
  if(!last||!marketDay(last))return {};
  const perDay={};
  for(const [name,step] of Object.entries({'日线':0,'4小时':8,'1小时':2,'30分钟':1})){
    let want=last;
    const bars=[];
    for(const day of (step?Object.keys(raw||{}):daily.map(b=>b.day)).filter(d=>d<=last).sort().reverse()){
      if(day!==want||!marketDay(day))break;
      const part=step?session(day,raw[day],step):[daily.findLast(b=>b.day===day)];
      if(!part.length||!part.every(valid))break;
      bars.unshift(...part);
      if(bars.length>=60)break;
      // Missing sessions must not silently extend the lookback.
      const d=new Date(day+'T12:00:00Z');
      do{d.setUTCDate(d.getUTCDate()-1);want=d.toISOString().slice(0,10)}while(!marketDay(want)&&want>='2026-01-01');
    }
    if(bars.length>=60){
      const a=bars.slice(-60),lastBar=a.at(-1);
      let pivot=null;
      for(let i=57;i>=2;i--){
        if([1,2,-1,-2].every(j=>a[i].high>a[i+j].high)){pivot=a[i].high;break}
      }
      perDay[name]={high:Math.max(...a.map(b=>b.high)),low:Math.min(...a.map(b=>b.low)),
        close:lastBar.close,previous:a.at(-2).close,pivot,day:last,first:a[0].day,source:'常规时段'};
    }
  }
  return perDay;
}
export function stage({low,high,previous:p,close:c}){
  if(!valid({low,high,close:c})||!positive(p)||high<=low)return '等待收盘数据';
  const level=k=>low+(high-low)*k;
  if(p>=level(.618)&&c<level(.618))return '跌破 61.8% · 强势减弱，复核保护';
  if(c>=level(.809))return '高位 · 核对盈利保护';
  if(c>=level(.618))return p<level(.618)?'突破 61.8% · 转强':'强势延续';
  if(c>=level(.5))return p<level(.5)?'收复中轴 · 观察延续':'中轴上方';
  if(c>=level(.382))return p<level(.382)?'收复 38.2% · 修复':'中轴下方 · 观察修复';
  return c<p?'弱势下行 · 复核交易逻辑':'低位 · 等待修复';
}
export function describe(f,price){
  if(!f||!positive(f.high)||!positive(f.low)||f.high<=f.low||!positive(price))return null;
  const fraction=(price-f.low)/(f.high-f.low);
  const lines=ratios.map(k=>f.low+(f.high-f.low)*k);
  const zone=price>f.high?'突破区间上沿':price<f.low?'跌破区间下沿':zones[Math.min(5,lines.findLastIndex(x=>price>=x))];
  return {...f,lines,fraction,zone,stage:stage(f)};
}
export function ceiling(target,gap,r){
  if(![target,gap,r].every(positive))return null;
  const v=Math.floor((target-gap*r)*100+1e-8)/100;
  return v>gap?v:null;
}
export function snapshot({source,period,price,atr,resistance,reason,position,equity,cash,last,dailyClose}){
  const held=position?.qty>0;
  const typed=positive(price)&&!held;
  const official=positive(dailyClose)?dailyClose:source['日线']?.close;
  const common=Object.values(source).find(f=>positive(f?.close))?.close;
  const raw=typed?price:official??common??source[period]?.quote;
  const views=Object.fromEntries(periods.map(p=>[p,describe(source[p],raw)]));
  const selected=views[period];
  let gap=null;
  if(held)gap=position.gap;
  else if(positive(atr)&&distance(atr,2.5)<raw)gap=distance(atr,2.5);
  const support=selected?.lines.findLast(x=>x<raw-1e-8)??null;
  const stop=held?trigger(position):gap?raw-gap:null;
  const risk=support?raw-support:null;
  const qty=!held&&risk&&positive(equity)&&positive(cash)&&cash<=equity?
    Math.floor(Math.min(equity*.2/(raw*1.0005),cash/(raw*1.0005),equity*.02/risk)+1e-10):null;
  return {version:1,last,period,views,price:raw??null,reference:typed?'手填参考':positive(official)?'日线收盘':'日内参考',gap,support,stop,qty,
    resistance:positive(resistance)?resistance:null,reason:reason||'',held,
    caps:[1.5,2].map(r=>ceiling(resistance,gap,r))};
}
