import {environment,overnight,attribution,excursions} from './decisions.js';
import {frames,stage} from './structure.js';
import {marketClock} from './market.js';
import {compareBooks} from './study.js';
const el=id=>document.getElementById(id);
const money=x=>Number.isFinite(x)?x.toLocaleString('en-US',{style:'currency',currency:'USD'}):'—';
const num=x=>Number.isFinite(x)?x.toFixed(2):'—';
const pct=x=>Number.isFinite(x)?num(x*100)+'%':'—';
const day=x=>marketClock(x).day;
const read=id=>el(id).valueAsNumber;
const cards=rows=>'<div class="scores">'+rows.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>';
const key='gnot-duo-overnight-usd';
export function initNight(update){
  try{el('budget').value=localStorage.getItem(key)||''}catch{}
  el('budget').oninput=()=>{
    try{
      if(read('budget')>=0)localStorage.setItem(key,el('budget').value);
      else localStorage.removeItem(key);
    }catch{el('nightStorage').textContent='预算仅本次有效'}
    update();
  };
  el('verifiedPositions').onchange=update;
}
let verification='';
export function night({p,cover,last,due,db,data,fresh,oldRisk}){
  const id=[day(Date.now()),last,db.events.length,db.events.at(-1)?.at,db.balance?.time,...p.map(x=>x.qty)].join('/');
  if(id!==verification){verification=id;el('verifiedPositions').checked=false}
  const q=p[3].qty,s=p[0].qty+p[1].qty,g=p[2].qty,px=data?.SOXL.at(-1)?.close;
  el('nightNote').textContent='SOXX '+s+' 股 · SOXL '+q+' 股 · GLD '+g+' 股。'+
    (p[0].qty||q?'保护 '+cover.label+' · '+cover.why+(db.proof?' · 记录 '+db.proof.qty+' 股，'+db.proof.session+'，到期 '+new Date(db.proof.expires).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+' 北京时间。':'。'):'无主动仓。')+
    (due.length?'下一事件 '+due[0].when+' '+due[0].what:'未录入后续事件，请核对日历。');
  const status=(s,v)=>{el('nightState').textContent=v;el('nightState').dataset.state=s};
  if(!data){el('nightStats').textContent='缺少最新收盘价格';el('scenario').textContent='';return status('REVIEW','等待行情')}
  const chip=s*data.SOXX.at(-1).close,gold=g*data.GLD.at(-1).close;
  const calc=shock=>overnight({chip,gold,price:px,qty:q,budget:read('budget'),shock,goldShock:read('goldShock')});
  const r=calc(read('shock'));
  if(!r){el('nightStats').textContent='跌幅须在 0 至 100 之间';el('scenario').textContent='';return status('REVIEW','核对跌幅')}
  el('nightStats').innerHTML=cards([['半导体跌 5%',money(calc(5).loss)],['半导体跌 8%',money(calc(8).loss)],['自选跌幅损失',money(r.loss)]]);
  const confirmed=el('verifiedPositions').checked&&fresh&&!oldRisk&&db.balance.debt===0;
  const advice=!confirmed?'请先更新余额、核对全部仓位和融资。':r.baseOver?'即使 SOXL 为零，其他仓位也已超预算。':
    r.keep===null?'填写可接受的美元损失。':'按自选跌幅测算，现有 SOXL 最多保留 '+r.keep+' 股。';
  el('scenario').textContent=last+' 收盘估算 · 半导体等效敞口 '+money(chip+3*q*px)+' · '+advice;
  if(r.over)status('BLOCKED','估算超预算');
  else if(!confirmed||r.keep===null||((p[0].qty||q)&&cover.label!=='已核对'))status('REVIEW','需要复核');
  else status('PASS','自选情景在预算内');
}

let seen;
export function marketPanel(data){
  if(seen===data)return;
  seen=data;
  const root=el('marketStats'),a=data?.SOXX,z=a&&environment(a);
  el('marketState').textContent=z?.label||'等待日线';
  root.textContent='';el('marketNotes').textContent='';
  if(!z)return;
  const last=a.at(-1).day;
  el('marketNotes').textContent=last+' · 波段前高 '+money(z.h)+' / 前低 '+money(z.l)+' · ATR 占收盘价 '+pct(z.atr);
  root.textContent='正在核对成分股与 4 小时行情…';
  const get=name=>fetch('./'+name+'.json',{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(8000)}).then(r=>r.json()).catch(()=>null);
  Promise.all([get('breadth'),get('semi-bars')]).then(([raw,bars])=>{
    if(seen!==data)return;
    const b=raw?.day===last?raw:{};
    const f=bars&&frames(a,bars,last)['4小时'];
    const lines=[['高于 EMA20',pct(b.above20)],['高于 EMA50',pct(b.above50)],['等权收益减 SOXX',pct(b.spread)],['SOXX / SPY 变化',pct(b.relative)],['日线 EMA20',money(z.ema20)],['日线 EMA50',money(z.ema50)]];
    const narrow=b.spread<0&&b.above20<.5&&a.at(-1).close>a.at(-21).close;
    root.innerHTML=cards(lines);
    const note=document.createElement('p');
    note.textContent='SOXX 4 小时 · '+(f?stage(f):'数据不足')+'。'+(b.total?'持仓表 '+b.asof+' · 覆盖 '+b.count+' / '+b.total+' 只。':'成分股暂不可用。')+
      (narrow?'近 20 日 SOXX 上涨，但等权表现落后且站上 EMA20 的股票不足一半，留意上涨集中。':'');
    root.append(note);
  }).catch(()=>{if(seen===data)root.textContent='辅助行情未通过核对'});
}

export function outcomes(rows,data,table){
  const a=data?.SOXL||[],last=a.at(-1);
  const mark=last?.day;
  const recent=rows.findLast(x=>x.book===3&&x.reason==='做 T 卖出');
  const time=recent&&marketClock(recent.at);
  const usable=mark&&time&&(time.day<last.day||time.day===last.day&&time.minute<time.close);
  const t=attribution(rows,usable?last.close:null);
  const x=excursions(rows,a,day);
  const info=el('tResults');
  info.innerHTML=t.legs.length?cards([['已买回净差价',money(t.done)],['未买回相对损益',money(t.open)],['合计相对持有',money(t.net)]])+
    table(['卖出日','买回 / 估值日','股数','卖价','买回 / 估值','相对持有','分摊费用','SOXL 股数前后','SOXL 等效市值前后','融资标记'],
      t.legs.slice().reverse().map(({s,b,n,price,fee,value,matched})=>[
        day(s.at),(b?day(b.at):usable?last.day:'待收盘')+(matched?' 买回':' 估值'),n,money(s.price),money(price),money(value),money(fee),
        (s.left+s.qty)+' → '+(b?b.left:s.left),money(3*(s.left+s.qty)*s.price)+' → '+money(3*(b?b.left:s.left)*(price??NaN)),
        [s,b].some(v=>v?.tag==='新增融资'||v?.audit?.issues?.includes('新增融资'))?'有融资':'未标记'
      ]))+'<p>已分摊交易费用 '+money(t.fees)+'。同批拆分行共用交易前后股数，不累加敞口。未填报的融资和利息无法推算。</p>':'卖出时选择「做 T 卖出」，下一笔开仓选择「做 T 买回」。不猜测旧交易用途。';
  if(t.unpaired.length)info.insertAdjacentHTML('beforeend','<p>未匹配或超出原卖出量的买回共 '+t.unpaired.reduce((n,b)=>n+b.qty,0)+' 股，未计入差价。</p>');
  el('excursions').innerHTML=x.length?table(['开仓日','平仓日','最大浮盈','最大浮亏','净损益','利润捕获率','完整日线数'],x.reverse().map(v=>[v.day0,v.day,num(v.mfe)+'R',num(v.mae)+'R',money(v.net),pct(v.capture),v.samples])):'首笔 SOXL 平仓后显示。';
}

export function variants(data,table){
  const labels={D:'V8 原规则',V9:'V9 开盘复核',filter:'V9 + 趋势过滤',partial:'V9 + 分批',tight:'V9 + 收紧',steps:'V9 + 阶梯'};
  const z=compareBooks(data,60,data.SOXX.length-1,true);
  const group=low=>{
    const list=z.filter(x=>x.lowFirst===low),gate=list[1].skips;
    return '<h3>'+(low?'先低后高':'先高后低')+'</h3>'+table(['方案','年化','最大回撤','卡玛','平均净 R','平仓','≥2R 合计净收益'],list.map(x=>[labels[x.id],pct(x.ann),pct(x.dd),num(x.cal),num(x.meanR),x.n,money(x.large)]))+
      '<p>V9 跌破信号低点 '+gate.broken+' 次，待复核跳过 '+gate.review+' 次。趋势实验额外过滤 '+list[2].skips.trend+' 次。各自独立模拟，后续仓位会改变。</p>';
  };
  return '<p>'+data.SOXX[60].day+' 至 '+data.SOXX.at(-1).day+' · 全账户年化与回撤，交易统计仅计已平 SOXL。</p>'+group(false)+group(true);
}
