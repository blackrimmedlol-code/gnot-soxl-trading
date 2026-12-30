import {night,initNight,marketPanel,outcomes,variants} from './review-ui.js';
import {openingCheck} from './decisions.js';
import {loadFrames,bindStructure,showStructure,history as structureHistory} from './structure-ui.js';
import {tierFor,tierNames,coverage,orderError} from './portfolio.js';
import {compareBooks} from './study.js';
import {validBalance,exposure,fundView,KEY,books,distance,trigger,monthly,signal,replay} from './duo.js';
import {loadStorage} from './storage.js';
import {accounting} from './core.js';
import {marketClock} from './market.js';
const $=id=>document.getElementById(id), field=(form,key)=>$(form).elements.namedItem(key);
const usd=v=>Number.isFinite(v)?v.toLocaleString('en-US',{style:'currency',currency:'USD'}):'—';
const val=(form,k)=>field(form,k).value;
const number=(form,k)=>val(form,k).trim()===''?NaN:Number(val(form,k));
const names=['买入','卖出','跟踪高点','上移保护','期初持仓'],actions=['buy','sell','peak','raise','opening'];
const bj=t=>new Date(t+8*3600000).toISOString().slice(0,19);
const day=()=>bj(Date.now());
const notify=m=>{$('alert').textContent=m;$('alert').hidden=!m};
let db={schema:'duo-4',events:[]},raw=null,frozen=false,oldRisk='';
import {assess,labels,auditFill,rounds} from './assets.js';
let ticket=null,candidate=null,checkDay='';
const checked=k=>field('trade',k).checked;
function clearChecks(){
  for(const k of ['quote','events','accept'])field('trade',k).checked=false;
}
function protocol({pos,c,last,status,rest,soldDay,ok,tier,cover}){
  const tradingDate=c.day+'/'+last;
  if(checkDay!==tradingDate){
    clearChecks();checkDay=tradingDate;
    $('proof').reset();
  }
  const q=field('trade','quote');
  q.disabled=!c.regular||c.minute!==570;
  if(q.disabled)q.checked=false;
  const get=k=>number('trade',k);
  const semiQty=get('semiQty'),semiPrice=get('semiPrice');
  const chip=Number.isSafeInteger(semiQty)&&semiQty>=0?
    (semiQty===0?0:semiPrice>0?semiPrice*semiQty:null):null;
  const input={
    version:9,level:tier?.level??null,draw:series(db.days||[]).at(-1)?.draw??null,
    balanceAt:db.balance?.time,semiQty,semiPrice,chip,reason:val('trade','reason').trim(),
    cash:get('cash'),equity:get('equity'),price:get('price'),atr:get('atr'),resistance:get('resistance'),
    shape:{day:val('trade','day'),prior:get('prior'),low:get('low'),close:get('close'),ema:get('ema')},
    funding:val('trade','funding'),setup:val('trade','intent'),accept:checked('accept'),quote:checked('quote'),
    events:checked('events'),source:manual?'手动':'收盘快照',
    held:pos.qty,soldToday:soldDay===c.day,conflict:frozen?'本机记录异常':oldRisk||(validBalance(db.balance)&&db.balance.debt>0?'账户快照有融资，请核对余额':''),
    pause:rest&&(!last||last<rest)?'连亏休息至 '+rest+' 收盘':'',pending:status
  };
  const open=openingCheck(semiPrice,input.shape);
  $('openCheck').textContent=open.detail+' · 信号日低点 '+usd(input.shape.low)+' / 收复线 '+usd(input.shape.prior);
  $('openCheck').dataset.state=open.state;
  const result=assess(input),{state,size,room,tight,qty,checks}=result;
  $('tools').hidden=!!pos.qty;
  if(pos.qty)$('tools').open=false;
  $('qty').textContent=size&&open.state==='PASS'?size.qty+' 股':'—';
  $('stop').textContent=usd(size?.stop);
  $('risk').textContent=usd(size?.risk);
  $('limits').textContent=open.state!=='PASS'?open.detail:size?'仓位 / 风险 / 现金 / 半导体分别容纳 '+size.caps.join(' / ')+' 股。'+
    (size.space===.5?'取小后再减半。':size.space===0?'不足 1R，已拦截。':'')+'计划后半导体敞口 '+pct(size.chipAfter)+'。以审核上限为准。':checks[0].detail;
  $('sizeBadge').textContent=!tier?'待核对收盘净值':['仓位 ≤ 20% · 风险 ≤ 2%','仓位 ≤ 10% · 风险 ≤ 1%','暂停新增'][tier.level];
  candidate={version:9,input,state,qty,size,room,structure:showStructure(input,last,ledger().positions[3])};
  $('verdict').dataset.state=state;
  const issue=checks.find(x=>x.state===state);
  const info=signal(input.shape);
  const failedPattern=info.startsWith('收盘未')||info.startsWith('未触及');
  const priority=state==='BLOCKED'?(checks[2].state==='BLOCKED'?checks[2].detail:issue.detail):failedPattern?info:issue.detail;
  const nPass=checks.filter(x=>x.state==='PASS').length;
  $('toggleAudit').textContent=(pos.qty?'开仓限制 ':('ASSETS · '+nPass+'/6 通过 '))+($('steps').hidden?'＋':'−');
  $('freezeHint').textContent=state==='PASS'?'请先冻结计划，成交后按实登记。刷新会清空未保存计划。':
    '尚不能冻结 · '+priority;
  $('priceRef').textContent=candidate.structure.price?candidate.structure.reference+' '+usd(candidate.structure.price):'等待行情';
  $('verdict').textContent=pos.qty?'禁止加仓':state;
  $('action').textContent=pos.qty?'持仓中 · '+cover.label:
    state==='PASS'?'可按计划开仓 · 最多 '+qty+' 股':state==='BLOCKED'?'禁止新增风险':failedPattern?'等待新信号':'待核对';
  $('today').dataset.cover=pos.qty?cover.tone:'';
  $('why').textContent=pos.qty?'余股 '+pos.qty+' 股 · '+cover.why+
    (db.proof?.version===8&&Number.isFinite(db.proof.expires)?' · 委托截止（北京）'+bj(db.proof.expires).slice(0,16).replace('T',' '):''):
    state==='PASS'?'先冻结审核，成交后核对保护单。':priority;
  $('steps').replaceChildren(...checks.map(({state,detail},i)=>{
    const a=document.createElement('article');
    const title=document.createElement('b'),letter=document.createElement('i'),tag=document.createElement('em'),desc=document.createElement('p');
    letter.textContent='ASSETS'[i];letter.dataset.state=state;
    tag.textContent={PASS:'通过',BLOCKED:'拦截',REVIEW:'复核'}[state];
    title.append(letter,labels[i],tag);desc.textContent=detail;a.append(title,desc);return a;
  }));
  $('space').textContent=room===null?'—':num(room)+' R';
  $('permitted').textContent=qty+' 股';
  $('milestones').textContent=size?'+1R · '+usd(input.price+size.gap):'—';
  $('acceptText').textContent='接受计划毛风险 '+(size?usd(size.risk):'（待测算）')+'，不撤销或放宽保护';
  $('exception').hidden=size?.space!==.5;
  $('carry').disabled=state!=='PASS';
  $('jump').textContent=pos.qty?(ok?'查看保护价':'核对保护单'):state==='PASS'?'查看并冻结计划':'开仓测算';
  $('next').hidden=!!pos.qty||failedPattern;
  $('jump').onclick=()=>{
    if(!pos.qty)$('tools').open=true;
    $(pos.qty?(ok?'protect':'verify'):'tools').scrollIntoView();
  };
}
$('toggleAudit').onclick=()=>{
  $('steps').hidden=!$('steps').hidden;
  $('toggleAudit').setAttribute('aria-expanded',String(!$('steps').hidden));
  update();
};
$('more').addEventListener('click',e=>{if(e.target.closest('a'))$('more').open=false});
document.addEventListener('click',e=>{if(!$('more').contains(e.target))$('more').open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape')$('more').open=false});
let balanceReturn='';
for(const b of document.querySelectorAll('.balanceJump'))b.onclick=()=>{
  if($('balance').hidden)$('editBalance').click();
  balanceReturn=b.closest('form').id;reveal('balance');
};
function fillHint(){
  const buy=val('fill','side')==='buy'&&val('fill','book')==='3';
  const extra=buy&&ledger().positions[3].qty>0;
  const hint=$('auditHint');hint.hidden=!buy;
  const manualEntry=extra||!ticket;
  hint.textContent=extra?'已持有主动仓。仅可如实补录违规加仓，初始 R 和止损距离不重置。':
    ticket?'事前审核已冻结 · 北京 '+bj(ticket.at).replace('T',' ')+' · 最多 '+ticket.qty+' 股。按实际成交时间保存。':
    '未冻结事前审核。仅限补录已发生的交易，按偏离处理。';
  $('deviate').hidden=!buy||!manualEntry;
  field('fill','atr').readOnly=!!(buy&&ticket);
  if(extra)field('fill','atr').disabled=true;
}
function quality(rows){
  const list=rounds(rows).filter(r=>r.status),all=list.filter(r=>!r.legacy);
  if(!all.length){
    $('score').textContent='首笔主动仓平仓后显示合规率与执行结果。'+(list.length?'历史未评 '+list.length+' 笔。':'');
    return;
  }
  const group=key=>all.filter(r=>r.status===key);
  const good=group('合规'),bad=group('违规'),pending=group('待核对');
  const count=tag=>all.filter(r=>r.flags.has(tag)).length;
  const meanR=arr=>arr.length?num(arr.reduce((s,r)=>s+r.r,0)/arr.length)+' R':'—';
  const meanNet=arr=>arr.length?usd(arr.reduce((s,r)=>s+r.net,0)/arr.length):'—';
  const run=all.reduce((n,r)=>r.status==='合规'?n+1:0,0);
  const avg=sign=>{const a=all.filter(r=>r.r*sign>0);return a.reduce((s,r)=>s+r.r,0)/a.length};
  const cells=[['合规率',pct(good.length/all.length)],['保护核验完成率',pct(all.filter(x=>x.covered).length/all.length)],
    ['连续合规',run+' / 30'],['合规平均收益',meanR(good)],['违规平均收益',meanR(bad)],['平均盈利 R / 亏损 R',num(-avg(1)/avg(-1))]];
  $('score').innerHTML='<div class="scores">'+cells.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>'+
    '<progress max="30" value="'+Math.min(30,run)+'" aria-label="连续合规笔数"></progress>'+
    '<p>V7 / V8 / V9 已平仓 '+all.length+' 笔 · 合规 '+good.length+' · 违规 '+bad.length+' · 待核对 '+pending.length+' · 历史未评 '+(list.length-all.length)+'</p>'+
    '<p>新增融资 '+count('新增融资')+' · 放宽止损 '+count('放宽止损')+' · 撤销保护 '+count('撤销保护')+' · 追涨 '+count('追涨')+' · 违规加仓 '+count('违规加仓')+' 笔</p>'+
    table(['执行结果','盈利','亏损','持平','平均净损益'],[good,bad,pending].map((a,i)=>[['合规','违规','待核对'][i],a.filter(x=>x.net>0).length,a.filter(x=>x.net<0).length,a.filter(x=>x.net===0).length,meanNet(a)]))+
    '<p>仅统计 V7 / V8 / V9 已平仓 SOXL。各次变动前均有有效保护核验才计完成。偏离按整笔归类，行为依赖实际登记与标签。</p>';

  const details=document.createElement('details');
  details.innerHTML='<summary>逐笔核对记录</summary>';
  for(const r of all.slice().reverse()){
    const line=document.createElement('p');
    line.textContent=bj(Date.parse(r.at)).slice(0,10)+' · '+r.status+' · '+usd(r.net)+' / '+num(r.r)+'R · 保护 '+r.verified+'/'+r.required+
      (r.plan?' · 批准上限 '+r.plan.qty+' 股 · 初始参考 '+usd(r.plan.size?.stop)+' · 空间 '+num(r.plan.room)+'R':'')+
      (r.version===9&&r.plan?' · '+(r.plan.input?.setup==='rebuy'?'做 T 买回':'趋势回调')+' · SOXX 开盘 '+usd(r.plan.input?.semiPrice):'')+
      (r.plan?.input?.reason?' · 缩量理由 '+r.plan.input.reason:'')+
      (r.flags.size?' · '+[...r.flags].join('、'):'');
    details.append(line);
  }
  $('score').append(details);
}

// Every write replaces db. Share a read-only replay across the current render.
let cachedDb,cachedLedger;
function ledger(){
  if(cachedDb!==db){cachedLedger=replay(db);cachedDb=db}
  return cachedLedger;
}
function old(){
  try{
    const {state,error}=loadStorage();
    oldRisk=error?'旧账本无法核对':state.rounds.some(r=>accounting(r).qty>0)?'旧账本尚有未平记录，请先核对':'';
  }catch{oldRisk='旧账本无法核对'}
}
function fail(msg){frozen=true;notify(msg+'。请保留原数据，刷新核对。');}
try{
  raw=localStorage.getItem(KEY);
  if(raw!==null){const loaded=JSON.parse(raw);replay(loaded);series(loaded.days??[]);db=loaded}
}catch{fail('本机数据无法读取，已暂停写入')}
old();
async function save(next){
  const write=()=>{
    if(frozen)throw Error('当前只读，请刷新核对');
    if(localStorage.getItem(KEY)!==raw){fail('其他窗口已修改账本');throw Error('保存已中止')}
    replay(next);series(next.days??[]);
    const str=JSON.stringify(next);
    const replace=next.events!==db.events&&(!next.proof||next.events.length!==db.events.length);
    if(raw)localStorage.setItem(KEY+'-previous',raw);
    localStorage.setItem(KEY,str);raw=str;db=next;
    if(replace){field('trade','intent').value='trend';$('snapResult').textContent='';for(const key of ['cash','equity','semiPrice','reason'])field('trade',key).value='';field('core','equity').value='';$('openingBox').hidden=true}
    ticket=null;clearChecks();render();adjust();
  };
  return navigator.locks? navigator.locks.request(KEY,write):write();
}
window.addEventListener('storage',e=>{
  if(!e.key||e.key===KEY)fail('另一标签页更改了记录');
  old();update();
});
for(const [i,s] of ['SOXX','GLD'].entries()){
  $('funds').insertAdjacentHTML('beforeend','<div class="fund"><h3>'+s+'　/　'+(i?30:50)+'%</h3>'+
    ['月末收盘价','月末日线 EMA200','开盘参考价','当前底仓整股数'].map((label,j)=>'<label>'+label+'<input name="f'+i+j+'"></label>').join('')+'<p class="hint" id="m'+i+'"></p></div>');
}
for(const input of document.querySelectorAll('form input:not([type])')){
  input.type='number';input.min='0';input.step=input.getAttribute('step')||'any';input.inputMode='decimal';
}
$('core').addEventListener('input',e=>{e.target.dataset.manual='1'});
for(const f of ['trade','core'])$(f).onsubmit=e=>e.preventDefault();
$('core').oninput=monthlyPreview;
function update(){
  const c=marketClock();
  $('clock').textContent='美东 '+c.day+'　'+String(Math.floor(c.minute/60)).padStart(2,'0')+':'+String(c.minute%60).padStart(2,'0')+(c.regular?' · 常规时段':' · 非常规时段');
  const get=k=>number('trade',k),atr=get('atr');
  if(checkDay&&checkDay!==c.day+'/'+latestCloseDay()){
    for(const k of ['semiPrice','price','resistance','basis','reason','cash','equity'])field('trade',k).value='';
    field('core','equity').value='';
    if(!field('trade','semiQty').readOnly)field('trade','semiQty').value='';
    ticket=null;fillHint();
  }
  const o={day:val('trade','day'),prior:get('prior'),close:get('close'),ema:get('ema'),low:get('low')};
  $('signal').textContent=signal(o);
  const list=ledger().positions,pos=list[0].qty?list[0]:list[3];
  $('gap').textContent='—';
  try{$('gap').textContent=usd(distance(atr,2.5))}catch{}
  dashboard(pos,c);
  monthlyPreview();
}
function monthlyPreview(){
  for(const i of [0,1]){
    const getM=j=>number('core','f'+i+j);
    try{
      const z=monthly({day:val('core','day'),equity:number('core','equity'),close:getM(0),ema:getM(1),price:getM(2),held:getM(3)},i?.3:.5);
      $('m'+i).textContent=z.day+' 目标 '+z.target*100+'% · '+z.qty+' 股，差额 '+(z.delta>0?'+':'')+z.delta+' 股';
    }catch(e){$('m'+i).textContent=e.message}
  }
}
// One journal for the two monthly funds and the active book.
const funds=['SOXX','GLD'];
const showMessage=text=>{$('portfolioNote').textContent=text};
function reveal(id,tab='workspace'){
  const show=()=>$(id).scrollIntoView({block:'start'});
  if(location.hash!=='#'+tab){
    window.addEventListener('hashchange',()=>requestAnimationFrame(show),{once:true});
    location.hash=tab;
  }else show();
}
function startOpening(book){
  const available=[1,2].filter(i=>!db.events.some(e=>e.book===i));
  if(!available.length)return showMessage('两只底仓已有记录，请使用卡片上的买卖登记。');
  $('opening').reset();showMessage('');
  for(const option of field('opening','book').options)option.disabled=!available.includes(+option.value);
  field('opening','book').value=available.includes(book)?book:available[0];
  $('openingBox').hidden=false;openingPreview();reveal('openingBox');
}
function openingPreview(){
  const qty=number('opening','qty'),price=number('opening','price');
  $('openingTotal').textContent=qty>0&&price>0?'期初总成本 '+usd(qty*price)+' · 不计为当日买入':'按当前持仓登记，后续买卖再逐笔记账。';
}
$('opening').oninput=openingPreview;
$('initMonthly').onclick=()=>startOpening();
$('cancelOpening').onclick=()=>{$('openingBox').hidden=true};
$('opening').onsubmit=task(async()=>{
  const book=number('opening','book'),price=number('opening','price'),qty=number('opening','qty');
  const event={book,side:'opening',qty,price,fee:0,at:new Date(Math.floor(Date.now()/1000)*1000).toISOString(),note:'期初持仓 · 含费成本'};
  const next={...db,events:[...db.events,event],cleared:false,proof:null};
  replay(next);
  if(!confirm('登记 '+books[book]+' '+qty+' 股，平均成本 '+price+' 美元，总成本 '+usd(price*qty)+'？仅更新本机账本，不会下单。'))return;
  await save(next);
  $('openingBox').hidden=true;
  showMessage(books[book]+' 已登记 '+qty+' 股。'+(active().qty?'请重新核对主动仓保护单。':''));
  reveal('portfolioNote');
});
function quickFill(book,side){
  if(book===3&&side==='buy'&&ticket){
    field('fill','book').value=3;field('fill','side').value='buy';field('fill','atr').value=ticket.input.atr;adjust();
    reveal('auditHint','journal');return;
  }
  if(ticket&&!confirm('切换登记会清除尚未保存的 SOXL 审核计划，继续吗？'))return;
  ticket=null;
  $('fill').reset();
  field('fill','book').value=book;field('fill','side').value=side;field('fill','time').value=day();
  adjust();
  $('saved').textContent='';
  reveal('fillCard','journal');
}
for(const book of [1,2,3]){
  if(book!==3)$('init'+book).onclick=()=>startOpening(book);
  $('buy'+book).onclick=()=>quickFill(book,'buy');
  $('sell'+book).onclick=()=>quickFill(book===3&&ledger().positions[0].qty?0:book,'sell');
}
$('peak').onclick=()=>quickFill(ledger().positions[0].qty?0:3,'peak');
$('lift').onclick=()=>quickFill(3,'raise');
$('toProof').onclick=()=>reveal($('verify').hidden?'guard':'verify');
$('toSnap').onclick=()=>{
  if(!val('snap','date'))field('snap','date').value=latestCloseDay()||'';
  reveal('closeCard','journal');
};
$('editBalance').onclick=()=>{
  balanceReturn='';$('balance').hidden=!$('balance').hidden;
  if(!$('balance').hidden){
    const b=validBalance(db.balance)?db.balance:null;
    field('balance','nav').value=val('trade','equity')||b?.nav||db.days?.at(-1)?.nav||'';
    field('balance','cash').value=val('trade','cash')||'';
    field('balance','debt').value='';
  }
};
$('cancelBalance').onclick=()=>{$('balance').hidden=true;balanceReturn=''};
$('balance').onsubmit=task(async()=>{
  const balance={nav:number('balance','nav'),cash:number('balance','cash'),debt:number('balance','debt'),time:Date.now(),count:db.events.length};
  if(!validBalance(balance))throw Error('请核对净值、非融资可用现金与融资余额。可用现金须在 0 到净值之间。');
  await save({...db,balance,cleared:false});
  field('trade','equity').value=balance.nav;field('trade','cash').value=balance.cash;
  field('core','equity').value=balance.nav;
  $('balance').hidden=true;showMessage('');update();
  if(balanceReturn){const target=balanceReturn;balanceReturn='';reveal(target==='core'?'core':'tools',target==='core'?'monthly':'workspace')}
});
function basisCard(book,p,equity){
  const symbol=funds[book-1],weight=book===1?.5:.3;
  const x=fundView(p,data?.[symbol],weight),bar=x.bar;
  const target=x.target===null?'待核对':Math.round(x.target*100)+'%';
  const known=db.events.some(e=>e.book===book);
  const trend=bar?(bar.close>bar.ema?'高于':'未站上')+' EMA200':'等待日线';
  const liveWeight=equity>0?pct(x.value/equity):'—';
  const c=marketClock();
  const status=!x.month?'缺少月末快照，请手动核对':x.due?
    (c.day===x.due&&c.minute>570?'本月开盘已过 · 月中不追补':'美东 '+x.due+' 开盘核对目标 '+target):'沿用 '+x.month.day+' 月末信号 · 月中不追补';
  const metrics=[['持仓股数',known?p.qty+' 股':'未登记'],['含费均价',usd(x.avg)],['持仓市值',known?usd(x.value):'—'],['浮动盈亏',usd(x.pnl)],['盈亏比例',pct(x.ret)],['实际占比',known?liveWeight:'—']];
  $('fund'+book).innerHTML='<div class="row"><h3>'+symbol+'</h3><span class="badge">月度目标 '+target+'</span></div>'+
    '<p>收盘 '+usd(bar?.close)+' · '+trend+' '+usd(bar?.ema)+'</p>'+
    (p.qty?'<div class="fundMetrics">'+metrics.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>':
      '<div class="emptyPosition">'+(known?'当前空仓':'尚未登记底仓')+'</div>')+
    '<p class="fundSignal">'+status+' · 上限 '+Math.round(weight*100)+'%</p>';
  $('init'+book).hidden=known;$('sell'+book).hidden=!p.qty;
}
function portfolio(p,cur,dd,last){
  const b=validBalance(db.balance)?db.balance:null;
  const useBalance=b&&(!cur||latestCloseDay(b.time)>=cur.date);
  const equity=useBalance?b.nav:cur?.nav;
  const risk=exposure(p,data,equity);
  const hasRecords=db.events.length>0;
  const stale=b&&(b.count!==db.events.length||latestCloseDay(b.time)!==last||marketClock(b.time).day!==marketClock().day);
  const values=[[useBalance?'快照净值':'收盘净值',usd(equity)],['可用现金',stale?'待更新':usd(b?.cash)],['融资余额',stale?'待更新':usd(b?.debt)],
    ['已录市值',hasRecords?usd(risk.market):'—'],['等效敞口 / 净值',hasRecords?pct(risk.ratio):'—'],['收盘回撤',pct(dd)]];
  $('accountMetrics').innerHTML=values.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('');
  $('balanceInfo').textContent=(b?'快照 · 北京 '+bj(b.time).slice(0,16).replace('T',' ')+(stale?'，记录已变化，请更新现金与融资':''):'未登记现金与融资')+
    (!useBalance&&cur?' · 净值取 '+cur.date+' 收盘':'')+(b?.debt>0?' · 存在融资，暂停新增风险':'')+
    (active().qty?' · '+$('action').textContent:'');
  $('exposureInfo').textContent=(hasRecords?'已录等效敞口 '+usd(risk.gross)+' · 半导体 '+usd(risk.chip)+'（'+pct(risk.chip/equity)+' / 上限 100%）'+(risk.chip>equity?' · 已超限，请复核':'')+' · SOXL 按单日 3 倍估算':'')+(oldRisk?' 旧账本待核对':'');
  for(const book of [1,2])basisCard(book,p[book],equity);
  const initialized=[1,2].every(i=>db.events.some(e=>e.book===i));
  $('initMonthly').hidden=initialized;
  $('toProof').hidden=!(p[0].qty||p[3].qty);
  $('toProof').textContent=!$('verify').hidden?'待核对保护单':'保护单核验';
  const held=p[0].qty||p[3].qty;
  $('activeName').textContent=p[0].qty?'旧 SOXX 主动仓':'SOXL 主动仓';
  $('sell3').hidden=$('peak').hidden=!held;
  $('lift').hidden=!p[3].qty;
  $('buy3').hidden=!!held;
  $('buy3').textContent=ticket?'登记成交':'补录买入';
}

function navigate(){
  const link=location.hash.slice(1),tab=['workspace','monthly','journal','playbook','lab','backup','brokerCheck'].includes(link)?link:'workspace';
  if(['performance','data'].includes(link)){location.replace('./legacy.html#'+link);return}
  for(const page of document.querySelectorAll('main>section'))page.hidden=page.id!==tab;
  for(const a of document.querySelectorAll('nav a'))a.classList.toggle('active',a.hash==='#'+tab);
  $('more').classList.toggle('selected',['lab','backup','brokerCheck'].includes(tab));
  window.scrollTo(0,0);update();
  if(tab==='journal')refreshReview();
}
window.addEventListener('hashchange',navigate);
function adjust(){
  const peak=['raise','peak'].includes(val('fill','side'));$('exitType').hidden=val('fill','side')!=='sell'||val('fill','book')!=='3';
  if(peak)field('fill','book').value=val('fill','side')==='peak'&&ledger().positions[0].qty?'0':'3';
  for(const name of ['qty','fee','book'])field('fill',name).disabled=peak;
  field('fill','atr').disabled=val('fill','side')!=='buy'||!['0','3'].includes(val('fill','book'));
  fillHint();
  const book=number('fill','book'),p=ledger().positions[book];
  for(const key of ['qty','fee','atr']){
    const input=field('fill',key);input.closest('label').hidden=input.disabled;
  }
  $('priceLabel').textContent=peak?(val('fill','side')==='peak'?'跟踪高点':'新保护价'):'成交均价';
  $('tagLabel').hidden=book!==3;
  $('bookQty').textContent=books[book]+' · '+p.qty+' 股';
}
$('fill').onchange=adjust;
$('carry').onclick=()=>{
  update();
  if(candidate.state!=='PASS')return;
  const at=Date.now();
  if(assess(candidate.input,at).state!=='PASS')return update();
  ticket={...candidate,at};
  $('fill').reset();
  field('fill','time').value='';
  field('fill','price').value=ticket.input.price;
  field('fill','atr').value=ticket.input.atr;
  field('fill','qty').value=ticket.qty;
  field('fill','tag').value='按计划';
  adjust();$('saved').textContent='仅本页暂存。成交后填入北京时间、实际均价、数量与费用。';
  reveal('fillCard','journal');
};
$('fill').onsubmit=async e=>{
  e.preventDefault();
  const n=k=>number('fill',k),s=k=>val('fill',k),side=s('side'),peak=['peak','raise'].includes(side);
  try{
    const event={book:n('book'),side,price:n('price'),qty:peak?0:n('qty'),fee:peak?0:n('fee'),at:new Date(s('time')+'+08:00').toISOString(),note:s('note'),tag:n('book')===3?s('tag'):'未评价',reason:n('book')===3&&side==='sell'?s('reason'):null,atr:[0,3].includes(n('book'))&&side==='buy'?n('atr'):null};
    if(event.book===3){
      const p=active();
      if(p.qty&&db.proof?.version===8&&db.proof.token===token())event.proofBefore=db.proof;
      if(side==='buy'){
        const extra=ledger().positions[3].qty>0;
        const plan=extra?null:ticket;
        const issues=auditFill(plan,event);
        if(extra){
          if(['新增融资','追涨','放宽止损'].includes(event.tag))issues.push(event.tag);
          event.extra=true;event.tag='违规加仓';event.atr=null;
        }
        if(!plan&&!field('fill','exception').checked)throw Error('请先冻结计划，或勾选偏离后补录真实成交。');
        if(plan&&issues.length&&!confirm(issues.join('、')+'。仅按违规交易如实记录？'))return;
        event.audit={version:9,plan,issues};
      }
    }
    if(event.book===0&&side==='buy')throw Error('旧 SOXX 主动仓仅支持维护、退出和备份恢复');const next={...db,events:[...db.events,event]};
    replay(next);series(next.days??[]);
    if(!confirm('确认记录 '+books[event.book]+' · '+names[actions.indexOf(side)]+' '+usd(event.price)+(peak?'':' × '+event.qty+' 股')+'？仅记账，不会下单。'))return;
    await save({...next,proof:null,cleared:false});
    $('proof').reset();
    $('fill').reset();field('fill','time').value=day();
    field('fill','book').value=event.book;field('fill','side').value=event.side==='sell'||event.book===0?'sell':'buy';
    adjust();$('saved').textContent='已保存。请立即核对券商余股及保护单。';
    if(event.book===3)$('saved').textContent=ledger().positions[3].qty?'已保存，请核对保护单。':'已平仓，执行结果已更新。';
    if([1,2].includes(event.book))$('saved').textContent=books[event.book]+' 已保存，剩余 '+ledger().positions[event.book].qty+' 股。'+(active().qty?'请重核主动仓保护。':'');
    showMessage('');
    if((event.book===0||event.book===3)&&active().qty){
      reveal('verify');
    }
  }catch(err){$('saved').textContent=err.message}
};
function rowText(r){
  return [bj(Date.parse(r.at)).replace('T',' '),books[r.book],names[actions.indexOf(r.side)],r.price,r.qty||'—',r.fee,r.left,r.atr??'—',r.risk?usd(r.risk):'—',r.reason||'—',r.protectedAt?usd(r.protectedAt):'—',r.tag||'—',[7,8,9].includes(r.audit?.version)?(r.audit.issues?.join('、')||'事前通过'):'—',r.proofBefore?usd(r.proofBefore.stop):'—',r.note];
}
const headers=['北京时间','分账','事件','价格','股数','费用','余股','ATR','初始 1R','退出原因','参考保护','标签','事前审核','变动前保护','备注'];
// Keep all records in exports. Only build the visible page on screen.
let historyPage=0;
const pageSize=12;
function drawHistory(){
  const {rows}=ledger(),root=$('history');
  root.replaceChildren();
  const end=rows.length-historyPage*pageSize;
  $('historyNav').hidden=rows.length<=pageSize;
  $('newer').disabled=historyPage===0;
  $('older').disabled=end<=pageSize;
  $('historyPage').textContent=(historyPage+1)+' / '+Math.max(1,Math.ceil(rows.length/pageSize));
  if(!rows.length){root.textContent='暂无成交记录。';return}
  for(const row of rows.slice(Math.max(0,end-pageSize),end).reverse()){
    const parts=rowText(row),item=document.createElement('details'),summary=document.createElement('summary');
    for(const value of [parts[0].slice(0,16),parts[1]+' · '+parts[2],(row.qty?row.qty+' 股 × ':'')+usd(row.price)]){
      const span=document.createElement('span');span.textContent=value;summary.append(span);
    }
    const info=document.createElement('dl');
    parts.forEach((v,i)=>{
      if(i===1||i===2||i===4||v==null||v===''||v==='—')return;
      const label=document.createElement('dt'),value=document.createElement('dd');
      label.textContent=headers[i];value.textContent=String(v);info.append(label,value);
    });
    item.append(summary,info);root.append(item);
  }
}
$('newer').onclick=()=>{if(historyPage>0){historyPage--;drawHistory()}};
$('older').onclick=()=>{if((historyPage+1)*pageSize<ledger().rows.length){historyPage++;drawHistory()}};
function render(){
  const {positions,rows}=ledger(),r=positions[3].results;
  for(const i of [0,1]){
    const held=field('core','f'+i+'3'),known=rows.some(e=>e.book===i+1);
    held.value=known?positions[i+1].qty:'';
    held.placeholder='未登记，请核对。空仓填 0';
  }
  const qty=field('trade','semiQty'),known=rows.some(e=>e.book===1);
  qty.readOnly=known;qty.value=known?positions[1].qty:'';
  field('trade','semiPrice').disabled=false;
  quality(rows);structureHistory(rows);
  $('closedStats').hidden=!r.length;
  $('frozenStructures').parentElement.hidden=!rows.some(e=>e.audit?.plan?.structure);
  $('comparisons').hidden=!(db.days?.length||r.length);
  const sum=r.reduce((a,x)=>a+x.net,0),avg=r.reduce((a,x)=>a+x.r,0)/r.length;
  $('stats').innerHTML='<div class="line">已实现净损益<strong>'+(r.length?usd(sum):'—')+'</strong></div><div class="line">平仓笔数<strong>'+r.length+'</strong></div><div class="line">胜率<strong>'+(r.length?(r.filter(x=>x.net>0).length/r.length*100).toFixed(1)+'%':'—')+'</strong></div><div class="line">平均每笔<strong>'+(r.length?avg.toFixed(2)+' R':'—')+'</strong></div>';
  historyPage=0;
  drawHistory();
  $('undo').disabled=!rows.length||frozen;
  $('csv').disabled=!rows.length;
  if(!$('journal').hidden)refreshReview();
  update();
}
function download(content,ext){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:ext==='json'?'application/json':'text/csv;charset=utf-8'}));
  a.download='GNOT-V9-'+day().slice(0,10)+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('export').onclick=()=>download(raw??JSON.stringify(db),'json');
$('csv').onclick=()=>download('\ufeff'+[[...headers,'ASSETS 快照','保护核验快照'],...ledger().rows.map(r=>[...rowText(r),JSON.stringify(r.audit??null),JSON.stringify(r.proofBefore??null)])].map(r=>r.map(v=>{
  const t=String(v);return '"'+(/^[\s]*[+=@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"';
}).join(',')).join('\r\n'),'csv');
$('restore').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    if(f.size>10*1024*1024)throw Error('文件超过 10 MB');
    const next=JSON.parse(await f.text());replay(next);series(next.days??[]);
    if(confirm('用备份中的 '+next.events.length+' 条事件覆盖此浏览器 的 '+db.events.length+' 条事件？请先另存当前 JSON。旧版记录不会变动。'))await save({...next,proof:null,cleared:false});
  }catch(err){alert(err.message)}finally{e.target.value=''}
};
$('undo').onclick=async()=>{
  if(!db.events.length||!confirm('仅在误录时撤回最后一条，建议先备份。是否撤回？'))return;
  try{await save({...db,events:db.events.slice(0,-1),proof:null,cleared:false})}catch(e){alert(e.message)}
};
$('print').onclick=()=>window.print();

import {valid,series,benchmark} from './summary.js';
import {latestCloseDay} from './risk.js';
import {nextTradingDay} from './market.js';
let data=null,manual=false,stamp='',autoDay='';
const pct=x=>Number.isFinite(x)?(100*x).toFixed(2)+'%':'—';
function chart(lines){
 const values=lines.flat(),lo=Math.min(...values),hi=Math.max(...values);
 return '<svg viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">'+lines.map((line,i)=>'<polyline fill="none" stroke="'+['#285ebb','#ba8426','#8491a4'][i]+'" stroke-width="2" vector-effect="non-scaling-stroke" points="'+line.map((x,k)=>[k*500/(line.length-1||1),95-90*(x-lo)/(hi-lo||1)].join(',')).join(' ')+'"/>').join('')+'</svg>';
}
function review(){
 const rows=db.days??[],path=series(rows),r=ledger().positions[3].results;
 const checked=rows.filter(x=>x.review!=='未评价');
 let n=0,max=0;for(const x of r){n=x.net<0?n+1:0;max=Math.max(n,max)}
 const avg=sign=>{const a=r.filter(x=>sign*x.net>0);return a.reduce((v,x)=>v+x.net,0)/a.length};
 $('curve').innerHTML='<p>主动仓平均盈利 / 平均亏损绝对值　'+(Number.isFinite(avg(1)/avg(-1))?(-avg(1)/avg(-1)).toFixed(2):'—')+'　最长连亏 '+max+' 笔　守纪日占比 '+pct(checked.filter(x=>x.review==='守纪').length/checked.length)+'（已评价 '+checked.length+' 日）</p>';
 if(!rows.length)return;
 const values=path.map(x=>x.value),b=data?benchmark(data,rows,.5):[],c=data?benchmark(data,rows,.6):[];
 $('curve').innerHTML+='<p>'+rows[0].date+' 至 '+rows.at(-1).date+'　蓝线账户 '+pct(values.at(-1)-1)+'　最大回撤 '+pct(path.at(-1).dd)+'</p>'+chart([values,b,c])+(b.length?'<p>金线 50/30 '+pct(b.at(-1)-1)+'　灰线 60/30 '+pct(c.at(-1)-1)+'　账户相对 50/30 收益差 '+pct(values.at(-1)-b.at(-1))+'</p>':'<p>对照行情覆盖不足，暂不显示基准。</p>')+'<p>仅按已记日期比较。基准从首条收盘开始，月初开盘再平衡，按价格近似，未含分红及费用。收益差含仓位和现金差异，不能直接归因于主动交易。</p>';
}
function dashboard(pos,c){
 const last=latestCloseDay(),next=last&&nextTradingDay(last),rows=db.days??[],nav=number('trade','equity');
 if(autoDay!==last&&data){$('tResults').textContent=$('excursions').textContent='等待最新日线';$('resultsV9').textContent=$('benchOut').textContent='日线已过期，请刷新后重算';$('report').textContent='';stamp='';for(const k of ['atr','day','close','prior','low','ema'])field('trade',k).value='';manual=false;data=null;$('feed').textContent='新交易日已结束，需重新同步';$('quotes').replaceChildren()}
 const cur=rows.at(-1),dd=series(rows).at(-1)?.draw;
 const month=next&&last.slice(0,7)!==next.slice(0,7);
 $('next').innerHTML=(month?'<a href="#monthly">月初调仓核对 →</a>　':'')+(next?'信号窗口 · 美东 '+next+' 09:30':'交易日历待核对')+(manual?' · 手动输入':'');
 const p=ledger().positions;
 const amounts=data?exposure(p,data,nav).values:[];
 const equity=nav>0?nav:validBalance(db.balance)&&(!cur||latestCloseDay(db.balance.time)>=cur.date)?db.balance.nav:cur?.nav;
 $('protect').hidden=!pos.qty;
 const key=[last,db.events.length,pos.qty,pos.high,pos.floor,pos.basis,pos.gap].join('/');
 if(pos.qty&&(stamp!==key||$('protect').dataset.day!==autoDay)){
  $('protect').dataset.day=autoDay;
  stamp=key;
  const first=db.events.findLast(e=>e.book===3&&e.side==='buy'&&!e.extra);
  const levels=!p[0].qty&&first?[1,2,3].map(i=>first.price+i*pos.gap):[];
  const stage=levels.filter(x=>pos.high>=x-1e-8).length;
  const mark=amounts[p[0].qty?3:2];
  $('protect').innerHTML='<div class="row"><h2>参考触发 '+usd(trigger(pos))+'</h2><b>已录高点 '+usd(pos.high)+'</b></div>'+
    '<p>含费均价 '+usd(pos.basis/pos.qty)+'　市值 '+usd(mark)+'　浮盈亏 '+usd(mark-pos.basis)+'　初始 1R '+usd(pos.risk)+'</p>'+
    (levels.length?'<p>'+(stage<3?'下一观察价 · +'+(stage+1)+'R '+usd(levels[stage]):'已达 +3R')+'</p><p class="hint">按已录高点 · '+['等待 +1R，维持保护','已到 +1R，复核趋势，不自动保本','已到 +2R，可自主减仓','已到 +3R，继续跟踪余股'][stage]+'</p>':'');
 }
 riskView(pos,c,last,dd,equity,amounts);
 portfolio(p,cur,dd,last);
}
$('snap').onsubmit=async e=>{
 e.preventDefault();
 try{
 const x={date:val('snap','date'),nav:number('snap','nav'),flow:number('snap','flow'),review:val('snap','review')};
 if(!latestCloseDay()||x.date>latestCloseDay())throw Error('只登记已收盘交易日');
 const days=[...(db.days||[])],i=days.findIndex(y=>y.date===x.date);
 if(i>=0){if(!confirm('更正该日的净值和评价？'))return;days[i]=x}else days.push(x);
 days.sort((a,b)=>a.date.localeCompare(b.date));await save({...db,days});$('snap').reset();$('snapResult').textContent=x.date+' 收盘净值已保存 · '+usd(x.nav);
 }catch(err){alert(err.message)}
};
$('trade').addEventListener('input',e=>{
 const k=e.target.name;
 if(e.target.type!=='checkbox'){
   if(['day','low','close','ema','prior','atr'].includes(k))manual=true;
   if(['price','resistance','atr','day','semiPrice','intent'].includes(k))field('trade','reason').value='';
   for(const name of ['quote','accept'])field('trade',name).checked=false;
 }
 ticket=null;update();fillHint();
});
bindStructure(()=>update());
async function sync(){
 $('sync').disabled=true;clearChecks();ticket=null;fillHint();
 const asOf=latestCloseDay();
 const intraday=fetch('./structure.json',{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(6000)}).then(r=>r.json()).catch(()=>null);
 try{
 const r=await fetch('./daily.json',{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(15000)});const d=await r.json(),last=latestCloseDay();
 if(!['SOXX','GLD','SOXL'].every(k=>valid(d[k],last)&&d[k].length===d.SOXX.length&&d[k].every((x,i)=>x.day===d.SOXX[i].day&&Number.isFinite(x.high)&&x.high>=x.close)))throw Error();
 data=d;autoDay=last;
 const a=d.SOXX.at(-1);
 if(!manual)for(const [k,v] of Object.entries({day:last,prior:d.SOXX.at(-2).low,low:a.low,close:a.close,ema:a.ema,atr:d.SOXL.at(-1).atr}))field('trade',k).value=v;
 $('quotes').innerHTML=['SOXX','GLD'].map((k,i)=>{
 const arr=d[k],x=arr.at(-1),m=arr.findLast(t=>nextTradingDay(t.day)?.slice(0,7)!==t.day.slice(0,7));
 if(!m)throw Error();
 for(const [name,v] of Object.entries({day:m.day,['f'+i+'0']:m.close,['f'+i+'1']:m.ema}))if(!field('core',name).dataset.manual)field('core',name).value=v;
 return '<article class="card"><div class="row"><h2>'+k+'　'+usd(x.close)+'</h2><span class="badge">距均线 '+pct(x.close/x.ema-1)+'</span></div>'+chart(['close','ema'].map(f=>arr.slice(-63).map(v=>v[f])))+'<p>蓝线收盘 · 金线 EMA200 '+usd(x.ema)+'　ATR '+usd(x.atr)+'</p><b>'+m.day+' 月末目标 '+(m.close>m.ema?(i?30:50):0)+'%</b></article>';
 }).join('');
 $('feed').textContent='Yahoo Finance · '+last+' 美东收盘';
 }catch{data=null;if(!manual)for(const k of ['atr','day','close','prior','low','ema'])field('trade',k).value='';$('quotes').replaceChildren();$('feed').textContent='日线缺失或过期，请展开手动核对。'}
 finally{
   const raw=await intraday;
   loadFrames(data?.SOXL||[],raw,asOf);
   stamp='';dailyKey=null;
   $('resultsV9').textContent=$('benchOut').textContent='按最新日线重新运行对照。';$('report').textContent='';
   if(!$('journal').hidden)refreshReview();
   $('sync').disabled=false;update()
 }
}
$('sync').onclick=sync;
import {guard,sim,stress} from './lab.js';
const num=x=>Number.isFinite(x)?x.toFixed(2):'—';
const table=(heads,rows)=>'<div class="scroll"><table>'+[heads,...rows].map((row,i)=>'<tr>'+row.map(t=>i?'<td>'+t+'</td>':'<th>'+t+'</th>').join('')+'</tr>').join('')+'</table></div>';
const token=(source=db)=>{
 const positions=(source===db?ledger():replay(source)).positions,p=positions[0].qty?positions[0]:positions[3],e=source.events.findLast(e=>e.book===0||e.book===3);
 return JSON.stringify([marketClock().day,latestCloseDay(),source.events.length,e?.at,e?.side,p.qty,p.high,p.gap,p.floor]);
};
const active=()=>{const p=ledger().positions;return p[0].qty?p[0]:p[3]};
function task(fn){return async e=>{e.preventDefault();try{await fn(e)}catch(err){alert(err.message)}}}
$('proof').onsubmit=task(async()=>{
 const p=active(),qty=number('proof','size'),stop=number('proof','stop');
 if(!qty||qty>p.qty||!(stop>=trigger(p)-.000001))throw Error('保护数量超过余股或保护价偏低。请检查实际委托。');
 if(db.proof?.token===token()&&db.proof.qty===p.qty&&stop<db.proof.stop)throw Error('保护价不能低于上次核验值');
 const proof={version:8,token:token(),qty,stop,time:Date.now(),kind:val('proof','kind'),session:val('proof','session'),
   expires:Date.parse(val('proof','expires')+'+08:00'),duration:val('proof','duration'),checked:field('proof','checked').checked};
 const err=orderError(proof,proof.time);
 if(err)throw Error(err);
 const idx=db.events.findLastIndex(e=>e.book===3||e.book===0);
 const events=db.events.slice();
 if(events[idx].book===3&&qty===p.qty){
   const prior=events[idx].brokerFloor||0;
   if(stop<prior)throw Error('保护价不得低于已确认保护价');
   events[idx]={...events[idx],brokerFloor:stop};
 }
 const next={...db,events};
 proof.token=token(next);
 await save({...next,proof});$('proof').reset();
});
$('proof').oninput=()=>{
 const kind=val('proof','kind'),session=val('proof','session'),duration=val('proof','duration');
 $('coverage').textContent=(kind.includes('市价')?'市价保护仅按盘中核验。':'')+
   (session&&!session.startsWith('全时段')?'夜盘未覆盖。':'')+
   (duration==='当日有效'?'当日有效不覆盖下个交易日。':'')+'以券商实际委托为准，触发不保证成交。';
};
$('agenda').onsubmit=task(async()=>{
 const when=val('agenda','when'),what=val('agenda','what');
 await save({...db,agenda:[...(db.agenda||[]),{when,what}]});$('agenda').reset();
});
function candle(a,p){
 const x=a.slice(-35),levels=p.qty?[p.basis/p.qty,trigger(p)]:[],hi=Math.max(...x.map(t=>t.high),...levels),lo=Math.min(...x.map(t=>t.low),...levels),y=v=>145-135*(v-lo)/(hi-lo||1);
 return '<svg viewBox="0 0 510 155" aria-label="SOXL 近期日线">'+x.map((t,i)=>{
 const k=i*14+9,c=t.close>=t.op?'#2356a5':'#b77338';
 return '<path stroke="'+c+'" d="M'+k+' '+y(t.high)+'V'+y(t.low)+'"/><rect x="'+(k-4)+'" y="'+y(Math.max(t.op,t.close))+'" width="8" height="'+Math.max(1,Math.abs(y(t.op)-y(t.close)))+'" fill="'+c+'"/>'
 }).join('')+levels.map((v,i)=>'<path stroke="'+(i?'#b44a29':'#274f97')+'" stroke-dasharray="5 3" d="M0 '+y(v)+'H510"/>').join('')+'</svg>';
}
function riskView(pos,c,last,dd,equity,amounts){
 const {positions:p,rows}=ledger(),r=guard(p[3].results,dd),sold=rows.findLast(e=>e.book===3&&e.side==='sell'),proof=db.proof;
 const cover=coverage(proof,token(),pos.qty,trigger(pos)),ok=cover.full;
 $('verify').hidden=!pos.qty||!!ok;
 const due=(Array.isArray(db.agenda)?db.agenda:[]).filter(a=>typeof a?.when==='string'&&typeof a.what==='string').filter(a=>a.when>=c.day).sort((a,b)=>a.when.localeCompare(b.when));
 $('dates').textContent=due.map(x=>x.when+' '+x.what).join(' · ')||'尚未录入事件';
 const status=[];
 if(pos.qty&&!ok)status.push('保护单待确认 · 核对 '+pos.qty+' 股');
 if(db.cleared!==true||db.clearedFor!==last)status.push('旧仓、融资及未成交单待核对');
 const history=db.days||[];
 if(!last||history.at(-1)?.date!==last)status.push('收盘净值待更新');
 const missing=history.some((x,i)=>i&&nextTradingDay(history[i-1].date)!==x.date);
 if(missing)status.push('净值记录缺少交易日，请补录');
 const tier=last&&!missing&&history.at(-1)?.date===last?tierFor(series(history),history):null;
 const needsAck=tier?.raise&&db.tierAck!==tier.raise;
 const b=db.balance;
 const fresh=validBalance(b)&&b.count===db.events.length&&marketClock(b.time).day===c.day&&latestCloseDay(b.time)===last;
 if(!pos.qty&&(!fresh||navMismatch(b)))status.push('请更新盘中余额并核实融资');
 function navMismatch(b){return number('trade','equity')!==b.nav||number('trade','cash')!==b.cash}
 $('tierName').textContent=tier?(needsAck?'待复盘 · ':'')+tierNames[tier.level]:'档位待核对';
 $('tierLine').dataset.level=tier?.level??'';
 $('tierDetail').textContent=tier?[
   'SOXL 上限 20% · 单笔风险 2%',
   'SOXL 上限 10% · 单笔风险 1% · 回撤低于 3% 已连续 '+tier.calm+'/5 日',
   '不新增 SOXL · 回撤低于 6% 已连续 '+tier.healing+'/2 日'
 ][tier.level]+(needsAck?' · 复盘前不放行':''):'请补齐至最近交易日的连续收盘净值';
 if(!data&&!manual)status.push('行情待刷新');
 if(sold&&marketClock(sold.at).day===c.day)status.push('今日已卖出，等下一次完整信号');
 const reviewKey=JSON.stringify([p[3].results.length,sold?.at]);
 const soldDay=sold&&marketClock(sold.at).day;
 const rest=soldDay&&r.losses>=2?nextTradingDay(soldDay,{full:true}):null;
 if(rest&&(!last||last<rest))status.push('连亏休息至 '+rest+' 收盘');
 const lossReview=r.losses>=2&&db.reviewed!==reviewKey;
 if(lossReview)status.push('连亏 '+r.losses+' 笔，待风险复盘');
 if(needsAck)status.push('恢复档位前请记录风险复盘');
 protocol({pos,c,last,status,rest,soldDay,ok,tier,cover});
 $('guard').classList.toggle('warn',!!status.length);
 night({p,cover,last,due,db,data,fresh,oldRisk});
 marketPanel(data);
 const warnings=status.filter(x=>!x.startsWith('保护单待确认')&&!x.startsWith('旧仓、融资')&&x!==$('why').textContent);
 const cleared=db.cleared===true&&db.clearedFor===last;
 let html=warnings.length?'<p>'+warnings.join(' · ')+'</p>':'';
 if(pos.qty&&proof)html+='<b id="proofText"></b> <button id="resetProof">重新核对</button>';
 if(!pos.qty)html+='<button id="resetOld" class="light">'+(cleared?'重查旧仓与挂单':'核对旧仓、融资和挂单')+'</button>';
 if(lossReview||needsAck)html+='<button id="ack">记录风险复盘</button>';
 $('guard').hidden=!html&&!due.length;
 $('guard').innerHTML=html+'<p id="due"></p>';
 if($('proofText'))$('proofText').textContent='上次记录 '+proof.qty+' 股 · '+usd(proof.stop)+' · '+(proof.kind||'类型待补')+' · '+proof.session+' · '+proof.duration;
 $('due').textContent=due.length?'下一事件 · '+due[0].when+' '+due[0].what:'';
 if($('resetOld')) $('resetOld').onclick=task(async()=>{const clear=db.cleared&&db.clearedFor===last;if(clear||confirm('已核对旧仓、负债与挂单？若仍有融资或冲突，不要确认。'))await save({...db,cleared:!clear,clearedFor:last})});
 if($('resetProof'))$('resetProof').onclick=task(()=>save({...db,proof:null}));
 if($('ack'))$('ack').onclick=task(async()=>{const text=prompt('记录风险原因和后续措施，至少十字。只登记复核，不解除券商限制。');if(text?.trim().length>=10)await save({...db,reviewed:reviewKey,tierAck:tier?.raise||db.tierAck,reviews:[...(db.reviews||[]),{text,time:Date.now(),tier:tier?.level,raise:tier?.raise}]})});
 const key=data?[last,p[3].qty,p[3].basis,p[3].high,p[3].floor].join('/'):'';
 if(key!==dailyKey){
   dailyKey=key;
   const l=data?.SOXL;
   $('dailyChart').innerHTML=l?'<details><summary>近期日线 · 前 20 日高点 '+usd(Math.max(...l.slice(-21,-1).map(t=>t.high)))+'</summary>'+candle(l,p[3])+
     '<p>收盘 '+usd(l.at(-1).close)+' · 前一日高点 '+usd(l.at(-2).high)+' · ATR '+usd(l.at(-1).atr)+(p[3].qty?' · 蓝线成本，橙线参考触发价':'')+'</p></details>':'';
 }
}
initNight(update);
$('shock').oninput=$('goldShock').oninput=update;
let dailyKey=null;
$('outcomes').ontoggle=refreshReview;
function refreshReview(){
  if($('outcomes').open)outcomes(ledger().rows,data,table);
  if($('comparisons').open){review();compare()}
}
$('comparisons').ontoggle=refreshReview;
function compare(){
 const days=db.days||[],rows=ledger().rows.filter(x=>x.book===3);
 $('decision').textContent='暂无可对照的退出记录。';
 $('shadow').textContent='至少登记两个行情覆盖内的收盘净值。';
 if(!data)return;
 const L=data.SOXL,dates=L.map(t=>t.day);
 const exits=[];
 let gap,peak,from;
 for(const e of rows){
  const d=marketClock(e.at).day;
  if(e.side==='buy'){gap=e.gap;peak=e.price;from=d}
  if(e.side!=='sell'||!dates.includes(from)||!dates.includes(d))continue;
  let h=peak,fill=null;
  for(const x of L.slice(dates.indexOf(from)+1)){
   if(x.op<=h-gap){fill=x.op;break}
   h=Math.max(h,x.high);if(x.low<=h-gap){fill=h-gap;break}
  }
  const best=Math.max(e.price,...L.slice(dates.indexOf(d)+1,dates.indexOf(d)+6).map(x=>x.high));
  exits.push([d,e.qty,usd(e.price),fill?usd(fill):'跟踪中',fill?usd((e.price-fill)*e.qty):'—',pct(best/e.price-1)]);
 }
 if(exits.length)$('decision').innerHTML=table(['卖出日','股数','实际','原轨迹退出','实际减模拟','后 5 日最高涨幅'],exits.reverse())+'<p>每批卖出按同一买入价独立比较，原轨迹从买入次日跟踪，忽略日内时序与费用。末尾不足五天仅取已有行情。</p>';
 if(days.length<2)return;
 const i=dates.indexOf(days[0].date),j=dates.indexOf(days.at(-1).date);
 if(i<32||j<=i)return;
 const paths=[series(days).map(x=>x.value)];
 for(const active of [false,true]){
  const z=sim(data,i+1,j,{active,seed:days[0].nav});paths.push(days.map((d,k)=>k?z.days[d.date]/days[0].nav:1))
 }
 if(paths.flat().some(x=>!Number.isFinite(x)))return;
 $('shadow').innerHTML=chart(paths)+'<p>蓝 · 实际 '+pct(paths[0].at(-1)-1)+'　金 · 底仓 '+pct(paths[1].at(-1)-1)+'　灰 · 机械 '+pct(paths[2].at(-1)-1)+'</p><p>首日收盘净值起算，次日模拟建仓。模拟不加出入金，实际按净值衔接。差异包含执行时点和配置差异。仅覆盖当前行情窗口。</p>';
}
$('runV9').onclick=task(()=>{
 if(!data||data.SOXX.at(-1)?.day!==latestCloseDay())throw Error('请先刷新完整日线');
 $('resultsV9').innerHTML=variants(data,table);
});
$('benchRun').onclick=task(()=>{
 if(!data||data.SOXX.at(-1)?.day!==latestCloseDay())throw Error('请先刷新完整日线');
 const d=data.SOXX,results=compareBooks(data);
 const names={A:'A 底仓',B:'B 加 SOXL',C:'C 加审核',D:'D V8 风控'};
 const renderSet=low=>table(['组合','年化','最大回撤','卡玛','每笔净 R','最长连亏','平仓数'],
   results.filter(z=>z.lowFirst===low).map(z=>[names[z.id],pct(z.ann),pct(z.dd),num(z.cal),num(z.meanR),z.worst??'—',z.n]));
 const a=results[0],z=results[6];
 $('benchOut').innerHTML='<p>'+d[60].day+' 至 '+d.at(-1).day+' · '+(d.length-60)+' 个交易日 · 历史模拟</p>'+
   '<h3>先高后低</h3>'+renderSet(false)+'<p>D 对比 A 的期末资产差额 '+usd(z.net-a.net)+' · 压力位采用前 60 日高点，人工核验假设通过。</p>'+
   '<h3>先低后高</h3>'+renderSet(true)+'<p>两表同样本，勿合计笔数。仅限常规时段，样本有限，不预测未来。</p>';
});
$('experiment').onsubmit=task(async()=>{
 const d=data;if(!d)throw Error('等待有效日线快照');
 const n=k=>number('experiment',k),f=k=>field('experiment',k);
 const settings={weight:n('weight')/100,gold:n('gold')/100,cap:n('cap')/100,risk:n('risk')/100,rate:n('rate')/100,fee:n('fee')/10000,mult:n('mult'),cool:n('cool'),mode:f('mode').value,freq:f('freq').value,add:f('add').checked,scale:f('scale').checked,dynamic:f('dynamic').checked};
 if(settings.weight+settings.gold+settings.cap>1.000001)throw Error('目标权重之和不能超过 100%');
 const end=d.SOXX.length-1;if(end<360)throw Error('历史不足');
 const start=32,base=sim(d,start,end),alt=sim(d,start,end,settings);
 const row=(label,z)=>[label,pct(z.ann),pct(z.dd),num(z.sh),num(z.sort),num(z.cal),z.trades.length];
 const list=[row('机械',base),row('实验',alt),row('实验双倍成本',sim(d,start,end,{...settings,fee:2*settings.fee}))];
 for(let j=end;j-251>=start;j-=252)list.push(row('实验至 '+d.SOXX[j].day,sim(d,j-251,j,settings)));
 $('report').innerHTML='<p>'+d.SOXX[start].day+' 至 '+d.SOXX[end].day+'</p>'+chart([base.path,alt.path])+table(['模拟','年化','回撤','夏普','索提诺','卡玛','平仓'],list)+'<p>按实验日收益独立重抽 500 条 252 日路径，最差 5% 分界回撤 '+pct(stress(alt.r))+'。未保留波动聚集。每段独立重启。</p>'+table(['买点','平仓','胜率','平均损益'],['回踩','突破'].map(name=>{const t=alt.trades.filter(x=>x.source===name);return [name,t.length,pct(t.filter(x=>x.pnl>0).length/t.length),usd(t.reduce((a,x)=>a+x.pnl,0)/t.length)]}));
 let note='分时行情暂不可用。';
 try{
 const bars=await (await fetch('./bars.json',{cache:'no-store'})).json();
 const i=d.SOXX.findIndex(t=>bars[0][t.day]&&bars[1][t.day]);
 if(i>=32&&i<end){
 const items=[1,2].map(step=>{const z=sim(d,i,end,{bars,step});return [step===1?'30 分钟':'1 小时',pct(z.path.at(-1)/30000-1),pct(z.dd),z.trades.length]});
 note='<p>分时对照 · '+d.SOXX[i].day+' 起，固定机械参数，昨日趋势合格，盘中收复昨日低点后下一根开盘。只在完整分时日开仓，缺失日按日线管理。短样本仅供观察。</p>'+table(['周期','累计','回撤','平仓'],items)
 }
 }catch{}
 $('report').innerHTML+=note;
});
$('broker').onchange=task(async e=>{
 const a=JSON.parse(await e.target.files[0].text()),p=ledger().positions,t=Date.parse(a.time);
 if(!Number.isFinite(t)||t>Date.now()||Date.now()-t>300000||!Number.isFinite(a.usd)||a.usd<=0)throw Error('请使用五分钟内的有效快照');
 const labels=['SOXX','GLD','SOXL'].map((s,i)=>{const q=a.qty[s];if(!Number.isFinite(q))throw Error('持仓无效');return s+' '+q+' 股，差额 '+(q-[p[0].qty+p[1].qty,p[2].qty,p[3].qty][i])});
 $('balances').textContent='北京 '+bj(t)+' · '+usd(a.usd)+' · '+labels.join(' / ');
 if(confirm('把快照净值带入账户表单？请另外核实现金、融资和持仓差异后保存。')){
   if($('balance').hidden)$('editBalance').click();
   field('balance','nav').value=a.usd;ticket=null;clearChecks();update();fillHint();reveal('balance');
 }
});
$('previous').onclick=()=>{const v=localStorage.getItem(KEY+'-previous');if(v)download(v,'json');else alert('没有上个版本')};
async function cryptKey(salt){
 const pw=prompt('输入至少 12 位备份口令。请妥善保管，丢失无法恢复。');
 if(!pw||pw.length<12)throw Error('未输入足够长度的口令');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
$('lock').onclick=task(async()=>{
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},await cryptKey(salt),new TextEncoder().encode(JSON.stringify(db)));
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([salt,iv,body]));a.download='GNOT-'+day().slice(0,10)+'.gnot';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
});
$('unlock').onchange=task(async e=>{
 const file=e.target.files[0];if(file.size>11000000)throw Error('文件过大');
 const b=new Uint8Array(await file.arrayBuffer());
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(16,28)},await cryptKey(b.slice(0,16)),b.slice(28));
 const next=JSON.parse(new TextDecoder().decode(plain));replay(next);series(next.days||[]);
 if(confirm('恢复 '+next.events.length+' 条事件并覆盖现有新账本？请先备份。'))await save({...next,proof:null,cleared:false})
});
field('fill','time').value=day();adjust();navigate();render();let renderedMinute=Math.floor(Date.now()/60000);
setInterval(()=>{const minute=Math.floor(Date.now()/60000);if(renderedMinute!==minute){renderedMinute=minute;update()}},1000);
let lastAttempt=0;
function refreshMissingClose(){
 if(document.hidden||$('sync').disabled||manual||ticket||!latestCloseDay()||
    (data&&autoDay===latestCloseDay())||Date.now()-lastAttempt<60000)return;
 lastAttempt=Date.now();
 sync();
}
setInterval(refreshMissingClose,300000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){update();refreshMissingClose()}});
window.addEventListener('online',refreshMissingClose);
sync();

import {describe as observeZone} from './structure.js';
const observation=document.createElement('section');
observation.className='card';
$('feedBar').after(observation);
let observed=null,observedAt=0,observing=false,observedPhase='';
function drawObserved(){
 const c=marketClock(),now=Date.now();
 const phase=c.open&&c.minute>=240&&c.minute<c.close?(c.regular?'regular':'pre'):'';
 observation.hidden=!phase;
 observation.replaceChildren();
 if(!phase)return phase;
 const title=document.createElement('b');
 title.textContent=(phase==='pre'?'盘前 · 每15分钟':'盘中 · 每5分钟')+'计划更新　美东时间 · 可能延迟，仅供观察';
 observation.append(title);
 const status=document.createElement('p');
 const published=observed?.phase===phase&&Number.isFinite(observed.now)&&observed.now<=now&&marketClock(observed.now).day===c.day;
 const formatET=at=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);
 status.textContent=published?'最后发布 '+formatET(observed.now)+(now-observed.now>(c.regular?10:20)*60000?' · 更新异常，请核对券商':' · 报价时间以各标的为准'):'尚未收到本时段数据，请以券商为准';
 observation.append(status);
 for(const symbol of ['SOXX','GLD','SOXL']){
  const q=observed?.phase===phase&&observed.quotes?.[symbol],p=document.createElement('p');
  p.textContent=symbol+'　等待本时段报价';
  if(q&&Number.isFinite(q.price)&&q.price>0&&Number.isFinite(q.at)&&q.at<=now){
   const t=marketClock(q.at),age=now-q.at;
   if(t.day===c.day&&t.minute>=240&&t.regular===c.regular&&t.minute<c.close){
    const clock=[Math.floor(t.minute/60),t.minute%60].map(n=>String(n).padStart(2,'0')).join(':');
    if(age>(c.regular?10:20)*60000)p.textContent=symbol+'　'+clock+' 报价已过期';
    else{
     const series=autoDay===latestCloseDay()?data?.[symbol]:null,prev=series?.at(-1)?.close;
     p.textContent=symbol+'　'+usd(q.price)+' · '+clock+(prev?'　较昨收 '+pct(q.price/prev-1):'');
     if(symbol==='SOXL'&&series?.length>=60){
      const recent=series.slice(-60),z=observeZone({low:Math.min(...recent.map(r=>r.low)),high:Math.max(...recent.map(r=>r.high))},q.price);
      const next=z?.lines.find(x=>x>q.price);
      if(z)p.textContent+='　60日 '+z.zone+(next?' · 上方分界 '+usd(next):'');
     }
    }
   }
  }
  const a=document.createElement('a');
  a.href='https://finance.yahoo.com/quote/'+symbol+'/';a.target='_blank';a.rel='noopener noreferrer';a.textContent='  核对报价 ↗';
  if(!q||!Number.isFinite(q.at)||now-q.at>(c.regular?10:20)*60000)p.append(a);
  observation.append(p);
 }
 return phase;
}
async function refreshObserved(force=false){
 const phase=drawObserved();
 if(!phase||observing||document.hidden||(!force&&observedPhase===phase&&Date.now()-observedAt<55000))return;
 observedPhase=phase;observedAt=Date.now();observing=true;
 try{
  const r=await fetch('https://raw.githubusercontent.com/blackrimmedlol-code/gnot-soxl-trading/gnot-observations/observation.json?m='+Math.floor(Date.now()/60000),{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(12000)});
  if(r.ok)observed=await r.json();
 }catch{}finally{observing=false;drawObserved()}
}
$('sync').addEventListener('click',()=>refreshObserved(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshObserved()});
setInterval(()=>{if(!document.hidden)refreshObserved()},30000);
refreshObserved();
