import {marketClock} from '../dist/market.js';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const tickers=['SOXX','GLD','SOXL'];
export function session(at){
 const c=marketClock(at);
 return !c.open||c.minute<240||c.minute>=c.close ? null : c.regular?'regular':'pre';
}
export function pick(result,symbol,now){
 if(result?.meta?.symbol!==symbol||result.meta.currency!=='USD')return null;
 const prices=result.indicators.quote[0].close;
 for(let i=result.timestamp.length-1;i>=0;i--){
  const at=result.timestamp[i]*1000,price=prices[i];
  if(!Number.isFinite(at)||!Number.isFinite(price)||price<=0||at>now||now-at>(session(now)==='regular'?600000:1200000))continue;
  if(session(now)&&session(at)===session(now)&&marketClock(at).day===marketClock(now).day)return {at,price};
 }
 return null;
}
async function quote(symbol,now){
 for(const host of ['query1','query2']){
  try{
   const url='https://'+host+'.finance.yahoo.com/v8/finance/chart/'+symbol+'?interval=1m&range=1d&includePrePost=true';
   const res=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error(String(res.status));
   const row=pick((await res.json()).chart.result[0],symbol,now);
   if(row)return row;
  }catch(e){console.warn(symbol,host,e.message)}
 }
 return null;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const now=Date.now(),phase=session(now);
 if(phase){
  const rows=await Promise.all(tickers.map(s=>quote(s,now)));
  if(!rows.some(Boolean))throw Error('No recent in-session quotes');
  if(session(Date.now())===phase){
   const quotes=Object.fromEntries(tickers.map((s,i)=>[s,rows[i]]));
   await writeFile('observation.json',JSON.stringify({phase,now,quotes}));
   console.log(phase,quotes);
  }
 }else console.log('Outside observation hours');
}
