// Manual research calculators, never an executable order or live quote.
import {marketClock,marketDay,nextTradingDay} from './market.js';
import {latestCloseDay} from './risk.js';
export const KEY='gnot-duo-v4';
export const books=['旧 SOXX 主动','SOXX 底仓','GLD 底仓','SOXL 主动'];
export const positive=x=>Number.isFinite(x)&&x>0&&x<=1e10;
const quantity=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e9;
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const cents=x=>Math.ceil(x*100-1e-8)/100;
export function distance(atr,multiple=3){
  need(positive(atr),'请填写上一完整交易日的 ATR(14)');
  const d=cents(multiple*atr);
  need(d>0,'跟踪金额过小');return d;
}
export function sizing({equity,cash,price,atr},multiple=3,weight=.10,budget=.01){
  need(positive(price)&&positive(equity)&&Number.isFinite(cash)&&cash>=0&&cash<=equity,'请核对净值、无融资可用现金及参考价');
  const gap=distance(atr,multiple);
  need(gap<price,'跟踪距离不应达到或超过买价');
  const caps=[equity*weight/(price*1.0005),equity*budget/gap,cash/(price*1.0005)].map(x=>Math.floor(x+1e-10));
  const qty=Math.min(...caps);
  return {gap,qty,stop:price-gap,risk:qty*gap,caps};
}
export const leverSize=o=>sizing(o,2.5,.20,.02);
export const trigger=p=>Math.max(p.floor||0,p.high-p.gap);
export function signal(o,now=new Date().toISOString()){
  const c=marketClock(now),last=latestCloseDay(now);
  if(!c.valid||!last||o.day!==last||!nextTradingDay(last))return '等待最近已收盘日线，或已超出交易日历';
  if(![o.prior,o.low,o.close,o.ema].every(positive)||o.low>o.close)return '请补全并核对四项价格';
  if(o.close<=o.ema)return '收盘未站上 EMA200';
  if(o.low>o.prior||o.close<=o.prior)return '未触及并收复前低';
  return '形态符合 · 仅对应 '+nextTradingDay(last)+' 美东开盘，错过跳过';
}
export function monthly({day,equity,close,ema,price,held},weight,now=new Date().toISOString()){
  const last=latestCloseDay(now);
  const valid=typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().startsWith(day)&&marketDay(day);
  const after=valid?nextTradingDay(day):null,upcoming=last&&nextTradingDay(last);
  need(last&&upcoming&&after&&day<=last&&day.slice(0,7)!==after.slice(0,7)&&after.slice(0,7)===upcoming.slice(0,7),'请填最近已完成的月末交易日');
  need([equity,close,ema,price].every(positive)&&quantity(held),'请核对月末价格、EMA、参考价和底仓整股数');
  const target=close>ema?weight:0,qty=Math.floor(equity*target/price);
  return {target,qty,delta:qty-held,day:nextTradingDay(day)};
}
export function replay(db,now=Date.now()){
  need(db?.schema==='duo-4'&&Array.isArray(db.events)&&db.events.length<=20000,'备份格式不符，请使用 V4 JSON');
  const positions=books.map(()=>({qty:0,basis:0,net:0,high:0,gap:0,risk:0,results:[]}));
  const rows=[],seen=new Set();let last=0;
  for(const e of db.events){
    const {book,side,qty,price,fee,at,atr,note}=e||{},ts=Date.parse(at);
    need(Number.isInteger(book)&&books[book]&&['buy','sell','peak','raise','opening'].includes(side),'标的或方向无效');
    need(typeof at==='string'&&ts>=last&&ts<=now,'请按时间顺序记录，时间不能晚于现在');last=ts;
    need(typeof note==='string'&&note.length<=300&&positive(price),'请核对价格或备注');
    const p=positions[book];
    if(side==='opening'){
      need((book===1||book===2)&&!seen.has(book),'只允许首次登记 SOXX 或 GLD 底仓，已有记录请登记实际买卖');
      need(quantity(qty)&&qty>0&&fee===0,'请输入正整股数与含费均价，不重复收取费用');
      p.qty=qty;p.basis=price*qty;
    }else if(side==='raise'){
      need(book===3&&p.qty>0&&price>trigger(p)+1e-8&&price<p.high,'新保护价须高于当前参考止损且低于已录高点，请先更新高点');
      p.floor=price;
    }else if(side==='peak'){
      need((book===3||!book)&&p.qty>0&&price>=p.high,'仅能上调持有中主动仓的跟踪高点');
      p.high=price;
    }else{
      need(quantity(qty)&&qty>0&&Number.isFinite(fee)&&fee>=0&&fee<=1e8,'请核对整股数及费用');
      if(side==='buy'){
        if(e.extra===true){
          need(book===3&&p.qty>0&&e.tag==='违规加仓','仅可补录已发生的 SOXL 违规加仓');
          // Keep the original risk denominator and stop. Never grant a second budget.
          p.high=Math.max(p.high,price);
        }else if(!book||book===3){
          need(!positions[0].qty&&!positions[3].qty,'主动仓只记录一笔，分次成交请合并为同一笔均价');
          p.floor=0;p.gap=distance(atr,book===3?2.5:3);need(price>p.gap,'请核对成交价与 ATR');
          p.risk=qty*p.gap;p.high=price;p.net=0;
        }
        p.basis+=price*qty+fee;p.qty+=qty;
      }else{
        need(qty<=p.qty,'卖出超过本账本剩余股数，请先补录期初持仓');
        const cost=p.basis*qty/p.qty;
        p.net+=qty*price-fee-cost;p.qty-=qty;p.basis-=cost;
        if(!p.qty){p.basis=0;if(!book||book===3)p.results.push({net:p.net,r:p.net/p.risk})}
      }
    }
    if(book===3&&p.qty&&e.brokerFloor!==undefined){
      need(positive(e.brokerFloor)&&e.brokerFloor>=trigger(p)-1e-6,'已确认保护价不可下移');
      p.floor=Math.max(p.floor||0,e.brokerFloor);
    }
    seen.add(book);
    rows.push({...e,protectedAt:p.qty&&p.gap?trigger(p):null,left:p.qty,net:p.net,gap:p.gap,risk:p.risk});
  }
  return {positions,rows};
}

// Account balances are dated manual observations. Do not infer debt or cash from net assets.
export function validBalance(b,now=Date.now()){
  return !!b&&positive(b.nav)&&Number.isFinite(b.cash)&&b.cash>=0&&b.cash<=b.nav&&
    Number.isFinite(b.debt)&&b.debt>=0&&b.debt<=1e10&&Number.isSafeInteger(b.time)&&b.time>0&&b.time<=now;
}
export function exposure(positions,quotes,equity){
  const values=[1,2,3,0].map((book,i)=>{
    const close=quotes?.[['SOXX','GLD','SOXL','SOXX'][i]]?.at(-1)?.close;
    return !positions[book].qty?0:positive(close)?positions[book].qty*close:NaN;
  });
  const [semi,gold,lever,old]=values;
  const market=semi+old+gold+lever,chip=semi+old+3*lever,gross=chip+gold;
  return {values,market,chip,gross,ratio:positive(equity)?gross/equity:NaN};
}
export function fundView(position,series,weight,now=Date.now()){
  const last=latestCloseDay(now),fresh=last&&series?.at(-1)?.day===last;
  const bar=fresh?series.at(-1):null;
  const month=fresh?series.findLast(x=>{
    const next=nextTradingDay(x.day);
    return next&&x.day.slice(0,7)!==next.slice(0,7);
  }):null;
  const next=last&&nextTradingDay(last),due=month&&month.day===last&&next;
  const target=positive(month?.close)&&positive(month?.ema)?(month.close>month.ema?weight:0):null;
  const value=positive(bar?.close)?position.qty*bar.close:NaN;
  const avg=position.qty?position.basis/position.qty:NaN;
  const pnl=position.qty?value-position.basis:NaN;
  return {bar,month,target,due,avg,value,pnl,ret:position.basis?pnl/position.basis:NaN};
}
