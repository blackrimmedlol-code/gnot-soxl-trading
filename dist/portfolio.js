// V8 · the same thresholds drive the pre-trade check, fill audit and lab D.
import {positive,distance} from './duo.js';
import {marketClock,nextTradingDay} from './market.js';
export const tierNames=['常规','半档','暂停'];
export const initialTier=()=>({level:0,calm:0,healing:0,raise:''});
export function stepTier(prev,draw,date){
  if(!Number.isFinite(draw)||draw>0||draw< -1)throw Error('收盘回撤无效');
  const d=-draw+1e-10;
  const calm=d<.03?prev.calm+1:0,healing=d<.06?prev.healing+1:0;
  let level=prev.level;
  if(d>=.09)level=2;
  else if(level===2){if(healing>=2)level=1}
  else if(d>=.06)level=1;
  else if(level===1&&calm>=5)level=0;
  const raise=level>prev.level?'':level<prev.level?date+'/'+level:prev.raise;
  return {level,calm,healing,raise};
}
export function tierFor(path,days){
  if(!path.length)return null;
  return path.reduce((state,row,i)=>stepTier(state,row.draw,days[i].date),initialTier());
}
export function planSize({equity,cash,price,atr,chip,level,resistance,fee=.0005}){
  if(![equity,price,atr].every(positive)||!Number.isFinite(cash)||cash<0||cash>equity)
    throw Error('请更新盘中净值、可用现金、参考价与 ATR');
  if(![0,1,2].includes(level))throw Error('先核对连续收盘净值与风险档位');
  if(!Number.isFinite(chip)||chip<0)throw Error('请核对 SOXX 股数与本次参考价，空仓填 0');
  if(!positive(resistance))throw Error('请核对下一压力位');
  const gap=distance(atr,2.5);
  if(price<=gap)throw Error('参考价须高于跟踪距离');
  const room=(resistance-price)/gap;
  const factor=[1,.5,0][level],space=room<1-1e-9?0:room<1.5-1e-9?.5:1;
  const cost=price*(1+fee);
  const caps=[equity*.2*factor/cost,equity*.02*factor/gap,cash/cost,
    Math.max(0,equity-chip)/(3*price)].map(n=>Math.floor(n+1e-10));
  const qty=Math.floor(Math.min(...caps)*space);
  return {gap,stop:price-gap,qty,caps,risk:qty*gap,room,space,level,chipAfter:(chip+3*price*qty)/equity};
}

// Expiries are transcribed from the broker in Beijing time. No invented GTC lifetime.
export const allHours='全时段（含夜盘）';
export function orderError(p,now){
  if(!['跟踪止损市价单','跟踪止损限价单','止损市价单','止损限价单'].includes(p.kind)||
     !['仅盘中','盘前盘中盘后',allHours].includes(p.session)||
     !['当日有效','撤单前有效','指定日期前有效'].includes(p.duration))return '请填写订单类型、时段及有效期';
  if(p.kind.includes('市价')&&p.session!=='仅盘中')return '市价保护按仅盘中核验，请对照券商实际订单';
  if(!Number.isFinite(p.expires)||!Number.isFinite(p.time)||p.time>now||p.expires<=now)return '请填写券商显示的未来失效时间';
  if(p.duration==='当日有效'){
    const c=marketClock(p.time),end=marketClock(p.expires-1);
    const day=c.open&&c.minute<1200?c.day:nextTradingDay(c.day);
    if(!day||end.day!==day||end.minute>=(p.session==='仅盘中'?end.close:1200))
      return '当日有效的截止时点与美东交易日或时段不匹配，请核对';
  }
  if(!Number.isSafeInteger(p.qty)||p.qty<1||!positive(p.stop)||p.checked!==true)return '请核对保护股数、触发价及券商状态';
  return '';
}
export function coverage(p,token,qty,stop,now=Date.now()){
  const no=why=>({label:'未保护',tone:'red',full:false,why});
  if(!qty||!p)return no('尚未核对有效委托');
  if(p.version!==8)return no('旧核验缺少订单类型或期限，请重核');
  if(p.expires<=now)return no('记录的委托期限已过，请重核');
  if(!token||p.token!==token)return no('核验已失效，请按当前余股重核');
  const err=orderError(p,now);
  if(err||p.qty>qty||p.stop<stop-1e-6)return no(err||'保护数量超额或保护价偏低');
  const gaps=[];
  if(p.qty<qty)gaps.push('差 '+(qty-p.qty)+' 股');
  if(p.session!==allHours)gaps.push(p.session+'，夜盘未覆盖');
  if(gaps.length)return {label:'部分保护',tone:'orange',full:false,why:gaps.join(' · ')};
  if(p.expires-now<=3600000)return {label:'即将到期',tone:'yellow',full:true,why:'不足一小时，请复核续单'};
  return {label:'已核对',tone:'blue',full:true,why:'股数、时段与期限已手动核对'};
}
