import {environment,openingCheck} from './decisions.js';
import {sim} from './lab.js';
import {initialTier,stepTier,planSize} from './portfolio.js';
import {marketClock} from './market.js';

// Pre-2026 early closes are used only for the research sample, never for live permissions.
const short=new Set(['2022-11-25','2023-07-03','2023-11-24','2024-07-03','2024-11-29','2024-12-24','2025-07-03','2025-11-28','2025-12-24']);
function half(day){return day<'2026'?short.has(day):marketClock(day+'T16:00Z').half}
export function compareBooks(d,start=60,end=d.SOXX.length-1,variants=false){
  if(start<60||end<=start)throw Error('对照至少需要 60 日预热及两个交易日');
  for(const arr of [d.SOXX,d.SOXL,d.GLD]){
    if(arr.length!==d.SOXX.length||arr.some((b,i)=>b.day!==d.SOXX[i].day||
      (i&&b.day<=arr[i-1].day)||![b.op,b.high,b.low,b.close,b.atr,b.ema].every(v=>Number.isFinite(v)&&v>0)||
      b.low>Math.min(b.op,b.close)||b.high<Math.max(b.op,b.close)))throw Error('历史行情不完整，请刷新后重试');
  }
  function run(id,lowFirst){
    const managed=!['A','B','C'].includes(id),filtered=id==='C'||managed;
    const opening=managed&&id!=='D';
    let peak=30000,tier=initialTier(),losses=0,worst=0,seen=0,pause=false;
    const skips={cool:0,room:0,risk:0,half:0,broken:0,review:0,trend:0};
    function size(o){
      if(pause){skips.cool++;return 0}
      if(o.price<=Math.ceil(250*o.atr-1e-8)/100)return 0;
      const resistance=Math.max(...d.SOXL.slice(o.i-60,o.i).map(x=>x.high));
      const z=planSize({...o,resistance,level:managed?tier.level:0,chip:managed?o.chip:0});
      if(!z.space)skips.room++;
      else if(!z.qty)skips.risk++;
      else if(z.space===.5)skips.half++;
      if(z.qty&&opening){
        const i=o.i, a=d.SOXX;
        const gate=openingCheck(a[i].op,{low:a[i-1].low,prior:a[i-2].low});
        if(gate.state==='BLOCKED'){skips.broken++;return 0}
        if(gate.state==='REVIEW'){skips.review++;return 0}
        if(id==='filter'&&['下跌中继','加速下跌'].includes(environment(a,i-1)?.label)){
          skips.trend++;return 0;
        }
      }
      return z.qty;
    }
    function onClose(i,value,trades){
      const day=d.SOXX[i].day;
      if(pause&&!half(day))pause=false;
      if(trades.length>seen){
        seen=trades.length;
        const {pnl}=trades.at(-1);
        if(pnl<0)losses++;else if(pnl>0)losses=0;
        worst=Math.max(worst,losses);
        if(losses>=2)pause=true;
      }
      peak=Math.max(value,peak);
      tier=stepTier(tier,value/peak-1,day);
    }
    const result=sim(d,start,end,{active:id!=='A',exitRule:id,lowFirst,size:filtered?size:null,onClose});
    const trades=result.trades,n=trades.length;
    return {sh:result.sh,large:trades.filter(t=>t.r>=2).reduce((sum,t)=>sum+t.pnl,0),id,lowFirst,ann:result.ann,dd:result.dd,cal:result.cal,n,worst:n?worst:null,
      meanR:n?trades.reduce((sum,t)=>sum+t.r,0)/n:null,net:result.path.at(-1)-30000,skips};
  }
  return (variants?['D','V9','filter','partial','tight','steps']:['A','B','C','D']).flatMap(id=>[run(id,false),run(id,true)]);
}
