// ASSETS governs new SOXL exposure only. Journal entries are facts, not permissions.
import {openingCheck} from './decisions.js';
import {planSize,coverage} from './portfolio.js';
import {leverSize,positive,signal} from './duo.js';
import {marketClock,nextTradingDay} from './market.js';
import {latestCloseDay} from './risk.js';

export const labels=['资金分配','初始止损','安全核验','入场信号','盈利空间','仓位调整'];
const check=(state,detail)=>({state,detail});
const pass=text=>check('PASS',text), review=text=>check('REVIEW',text), block=text=>check('BLOCKED',text);
const money=n=>'$'+n.toFixed(2);
// Replay of V7 tickets keeps their original three limits and low-space exception.
export function assess(x,now=Date.now()){
  const v8=[8,9].includes(x.version);
  const c=marketClock(now),last=latestCloseDay(now),next=last&&nextTradingDay(last);
  const {price,atr,cash,equity,resistance,setup,shape}=x;
  let size=null;
  let error='';
  try{size=v8?planSize({...x,fee:.0005}):leverSize({price,atr,cash,equity})}catch(e){error=e.message}
  const allocation=x.funding==='margin'||cash<0?block('禁止新增融资'):
    v8&&x.level===2?block('回撤暂停，禁止新增主动仓'):
    v8&&size?.space===0?block('至压力不足 1R，禁止开仓'):
    cash===0||size?.qty===0?block('额度不足一股'):
    !size||size.qty>1e9?review(error||'核对净值、现金、报价及 ATR'):
    x.funding!=='cash'?review('确认仅使用可用现金'):pass('上限 '+size.qty+' 股 · 约 '+money(price*size.qty));
  const stop=!size?review('核对 SOXL 日线 ATR 与开盘价'):
    !x.accept?review('确认计划毛风险 '+money(size.risk)):pass('参考触发 '+money(size.stop)+' · 风险 '+money(size.risk));
  const safety=x.conflict?block(x.conflict):x.pause?block(x.pause):
    x.pending?.length?review(x.pending.join(' · ')):!x.events?review('核对事件、挂单与隔夜风险'):pass('风险与事件已人工核对');
  const info=signal(shape,now);
  let entry;
  if(setup==='chase')entry=block('禁止情绪追涨');
  else if(['breakout','bottom'].includes(setup))entry=block('仅供研究，未启用实盘');
  else if(!['trend','rebuy'].includes(setup))entry=review('选择交易类型');
  else if(!last||!next||shape.day!==last||info.startsWith('请'))entry=review(info);
  else if(!info.startsWith('形态符合'))entry=block(info);
  else if(c.day!==next||c.minute<570)entry=review('等美东 '+next+' 09:30 核价');
  else if(!c.regular||c.minute!==570)entry=block('已过开盘，等待新信号');
  else if(x.version===9&&openingCheck(x.semiPrice,shape).state!=='PASS')entry=openingCheck(x.semiPrice,shape);
  else if(x.version===9&&(!Number.isSafeInteger(x.semiQty)||x.semiQty<0||!Number.isFinite(x.chip)||Math.abs(x.chip-x.semiQty*x.semiPrice)>1e-6))
    entry=review('核对 SOXX 开盘价与持仓市值');
  else if(!x.quote)entry=review('核实本次开盘报价及日线来源');
  else entry=pass(x.version===9?'SOXX 日线合格，开盘守住收复线':'SOXX 收复前低并站上 EMA200');
  const room=size&&positive(resistance)&&resistance>price?(resistance-price)/size.gap:null;
  const tight=room!==null&&room<1.5-1e-9;
  const target=v8&&size?.space===0?block('至压力不足 1R，禁止开仓'):
    v8&&tight?(!x.reason?.trim()?review('1–1.5R 需填写缩量入场理由'):pass(room.toFixed(2)+'R · 股数减半')):
    room===null?review('填写高于参考价的下一压力位'):
    tight&&!x.override?review(room.toFixed(2)+'R · 低于 1.5R，需复核'):
    pass(room.toFixed(2)+'R · '+(tight?'低空间已复核':'跟踪退出'));
  const scale=x.held?block('主动仓尚余 '+x.held+' 股，禁止加仓'):
    x.soldToday?block('当日已卖出，禁止重开'):pass(setup==='rebuy'?'买回须独立满足信号':'只开一笔，不摊低成本');
  const checks=[allocation,stop,safety,entry,target,scale];
  const state=['BLOCKED','REVIEW','PASS'].find(s=>checks.some(v=>v.state===s));
  return {checks,state,size,room,tight,qty:state==='PASS'?size.qty:0};
}

export function auditFill(plan,e){
  const issues=[];
  if(!plan||plan.state!=='PASS')return ['缺少事前审核'];
  const {input:x,at,qty}=plan;
  if(!x?.shape||!Number.isFinite(at)||!Number.isSafeInteger(qty))return ['审核快照无效'];
  if(([8,9].includes(plan.version)||[8,9].includes(x.version))&&x.version!==plan.version)return ['审核版本不符'];
  const original=assess(x,at);
  if(original.state!=='PASS'||original.qty!==qty)return ['审核快照不符'];
  const ts=Date.parse(e.at),clock=marketClock(ts);
  if(!Number.isFinite(at)||ts<at||!clock.regular||clock.minute!==570||clock.day!==marketClock(at).day)
    issues.push('成交时间不在审核后的开盘窗口');
  if(e.atr!==x.atr)issues.push('ATR 与冻结值不符');
  if(e.qty>qty)issues.push('超出计划股数');
  if(e.qty*e.price+e.fee>x.cash+1e-8)issues.push('现金不足');
  if(e.qty*e.price+e.fee>x.equity*([8,9].includes(x.version)&&x.level===1?.1:.2)+1e-8)issues.push('超额仓位');
  try{
    if([8,9].includes(x.version)){
      const s=planSize({...x,price:e.price,atr:e.atr,fee:.0005});
      if(e.qty>s.qty||s.space===.5&&e.qty*e.price+e.fee>x.equity*(x.level===1?.05:.1)+1e-8)issues.push('成交超出组合或缩量上限');
      if(s.space===0||s.space===.5&&!x.reason?.trim())issues.push('实际盈利空间不合格');
      if(x.chip+3*e.price*e.qty>x.equity+1e-8)issues.push('半导体敞口超限');
      return issues;
    }
    const s=leverSize({...x,price:e.price,atr:e.atr});
    if(e.qty>s.qty)issues.push('成交超出三项额度');
    if(x.resistance<=e.price||((x.resistance-e.price)/s.gap<1.5-1e-9&&!x.override))issues.push('实际盈利空间需复核');
  }catch{issues.push('实际价格或 ATR 异常')}
  return issues;
}

export function proofValid(proof,token,qty,stop){
  return !!(qty&&proof?.version===7&&typeof token==='string'&&proof.token===token&&Number.isFinite(proof.time)&&proof.qty===qty&&
    positive(proof.stop)&&proof.stop>=stop-1e-6&&proof.session&&proof.duration&&proof.checked===true);
}
export function rounds(rows){
  const out=[];
  let round,previous;
  for(const e of rows){
    if(e.book!==3)continue;
    if(e.side==='buy'&&!e.extra){
      round={at:e.at,version:e.audit?.version,legacy:![7,8,9].includes(e.audit?.version),plan:e.audit?.plan,flags:new Set(),verified:0,required:0};
      out.push(round);
      if(!round.legacy){
        if(round.version===9&&round.plan?.input?.version!==9)round.flags.add('缺少 V9 事前审核');
        if(round.version===8&&round.plan?.input?.version!==8)round.flags.add('缺少 V8 事前审核');
        for(const reason of auditFill(round.plan,e))round.flags.add(reason);
        for(const reason of e.audit.issues||[])round.flags.add(reason);
      }
    }else if(round&&previous?.left){
      round.required++;
      const p=e.proofBefore;
      const ok=p?.version===8?coverage(p,p.token,previous.left,previous.protectedAt,Date.parse(e.at)).full:
        round.version===7&&proofValid(p,p?.token,previous.left,previous.protectedAt);
      if(ok&&p.time>=Date.parse(previous.at)&&p.time<=Date.parse(e.at))round.verified++;
    }
    if(!round)continue;
    if(e.extra){round.flags.add('违规加仓');for(const v of e.audit?.issues||[])round.flags.add(v)}
    if(['追涨','撤销保护','超额仓位','漏执行','新增融资','放宽止损','违规加仓'].includes(e.tag))round.flags.add(e.tag);
    previous=e;
    if(!e.left){
      round.covered=round.required>0&&round.verified===round.required;
      round.status=round.legacy?'历史未评':round.flags.size?'违规':round.covered?'合规':'待核对';
      round.net=e.net;round.r=e.net/e.risk;round=null;
    }
  }
  return out;
}
