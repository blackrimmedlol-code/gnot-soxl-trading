import {loadFrames,bindStructure,showStructure,history as structureHistory} from './structure-ui.js';
import {validBalance,exposure,fundView,KEY,books,distance,leverSize,trigger,monthly,signal,replay} from './duo.js';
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
import {assess,labels,proofValid,auditFill,rounds} from './assets.js';
let ticket=null,candidate=null,checkDay='';
const checked=k=>field('trade',k).checked;
function clearChecks(){
  for(const k of ['quote','events','accept','override'])field('trade',k).checked=false;
}
function protocol({pos,c,last,status,rest,soldDay,ok}){
  const tradingDate=c.day+'/'+last;
  if(checkDay!==tradingDate){
    clearChecks();checkDay=tradingDate;
    $('proof').reset();
  }
  const q=field('trade','quote');
  q.disabled=!c.regular||c.minute!==570;
  if(q.disabled)q.checked=false;
  const get=k=>number('trade',k);
  const input={
    cash:get('cash'),equity:get('equity'),price:get('price'),atr:get('atr'),resistance:get('resistance'),
    shape:{day:val('trade','day'),prior:get('prior'),low:get('low'),close:get('close'),ema:get('ema')},
    funding:val('trade','funding'),setup:val('trade','setup'),accept:checked('accept'),quote:checked('quote'),
    events:checked('events'),override:checked('override'),source:manual?'手动':'收盘快照',
    held:pos.qty,soldToday:soldDay===c.day,conflict:frozen?'本机记录异常':oldRisk||(validBalance(db.balance)&&db.balance.debt>0?'账户快照有融资，请核对余额':''),
    pause:rest&&(!last||last<rest)?'连亏休息至 '+rest+' 收盘':'',pending:status
  };
  const result=assess(input),{state,size,room,tight,qty,checks}=result;
  candidate={input,state,qty,size,room,structure:showStructure(input,last,replay(db).positions[3])};
  $('verdict').textContent=state;
  $('verdict').dataset.state=state;
  const issue=checks.find(x=>x.state===state);
  $('action').textContent=pos.qty?(ok?'持仓中 · 保护已核对':'持仓中 · 待核对保护单'):
    state==='PASS'?'可按计划开仓 · 最多 '+qty+' 股':state==='BLOCKED'?'禁止新增风险':'等待核对';
  $('why').textContent=pos.qty?'余股 '+pos.qty+' 股 · 暂停新增，仍可登记减仓或退出':
    state==='PASS'?'下单前冻结审核，成交后确认保护单。':issue.detail;
  $('steps').replaceChildren(...checks.map(({state,detail},i)=>{
    const a=document.createElement('article');
    const title=document.createElement('b'),letter=document.createElement('i'),tag=document.createElement('em'),desc=document.createElement('p');
    letter.textContent='ASSETS'[i];letter.dataset.state=state;
    tag.textContent={PASS:'通过',BLOCKED:'拦截',REVIEW:'复核'}[state];
    title.append(letter,labels[i],tag);desc.textContent=detail;a.append(title,desc);return a;
  }));
  $('space').textContent=room===null?'—':num(room)+' R';
  $('permitted').textContent=qty+' 股';
  $('milestones').textContent=size?[1,2,3].map(i=>usd(input.price+i*size.gap)).join(' / '):'—';
  $('acceptText').textContent='接受计划毛风险 '+(size?usd(size.risk):'（待测算）')+'，不撤销或放宽保护';
  $('exception').hidden=!tight;
  $('carry').disabled=state!=='PASS';
  $('jump').textContent=pos.qty?(ok?'查看持仓管理 ↓':'核对保护单 ↓'):'核对开仓条件 ↓';
  $('jump').onclick=()=>{
    if(!pos.qty)$('tools').open=true;
    $(pos.qty?(ok?'protect':'verify'):'tools').scrollIntoView();
  };
}
function fillHint(){
  const buy=val('fill','side')==='buy'&&val('fill','book')==='3';
  const extra=buy&&replay(db).positions[3].qty>0;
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
    '<p>V7 已平仓 '+all.length+' 笔 · 合规 '+good.length+' · 违规 '+bad.length+' · 待核对 '+pending.length+' · 历史未评 '+(list.length-all.length)+'</p>'+
    '<p>新增融资 '+count('新增融资')+' · 放宽止损 '+count('放宽止损')+' · 撤销保护 '+count('撤销保护')+' · 追涨 '+count('追涨')+' · 违规加仓 '+count('违规加仓')+' 笔</p>'+
    table(['执行结果','盈利','亏损','持平','平均净损益'],[good,bad,pending].map((a,i)=>[['合规','违规','待核对'][i],a.filter(x=>x.net>0).length,a.filter(x=>x.net<0).length,a.filter(x=>x.net===0).length,meanNet(a)]))+
    '<p>仅统计 V7 已平仓 SOXL。各次变动前均有有效保护核验才计完成。偏离按整笔归类，行为依赖实际登记与标签。</p>';
  if(!all.length)return;
  const details=document.createElement('details');
  details.innerHTML='<summary>逐笔核对记录</summary>';
  for(const r of all.slice().reverse()){
    const line=document.createElement('p');
    line.textContent=bj(Date.parse(r.at)).slice(0,10)+' · '+r.status+' · '+usd(r.net)+' / '+num(r.r)+'R · 保护 '+r.verified+'/'+r.required+
      (r.plan?' · 批准上限 '+r.plan.qty+' 股 · 初始参考 '+usd(r.plan.size?.stop)+' · 空间 '+num(r.plan.room)+'R':'')+
      (r.flags.size?' · '+[...r.flags].join('、'):'');
    details.append(line);
  }
  $('score').append(details);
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
    if(replace){for(const key of ['cash','equity'])field('trade',key).value='';field('core','equity').value='';$('openingBox').hidden=true}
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
for(const f of ['trade','core']){$(f).onsubmit=e=>e.preventDefault();$(f).oninput=update}
function update(){
  const c=marketClock();
  $('clock').textContent='美东 '+c.day+'　'+String(Math.floor(c.minute/60)).padStart(2,'0')+':'+String(c.minute%60).padStart(2,'0')+(c.regular?' · 常规时段':' · 非常规时段');
  const get=k=>number('trade',k),atr=get('atr');
  const o={day:val('trade','day'),prior:get('prior'),close:get('close'),ema:get('ema'),low:get('low')};
  $('signal').textContent=signal(o);
  const list=replay(db).positions,pos=list[0].qty?list[0]:list[3],issue=frozen?'本机数据未核对':pos.qty?'主动仓尚余 '+pos.qty+' 股，不重复开仓':oldRisk;
  $('holding').textContent=issue||'本机未记录在持主动仓，请以券商为准。';
  for(const k of ['gap','stop','qty','risk'])$(k).textContent='—';
  try{
    $('gap').textContent=usd(distance(atr,2.5));
    const z=leverSize({atr,price:get('price'),equity:get('equity'),cash:get('cash')});
    $('stop').textContent=usd(z.stop);
    $('qty').textContent=issue?'暂缓':z.qty+' 股';$('risk').textContent=issue?'—':usd(z.risk);
    $('limits').textContent=issue||'仓位 / 风险 / 现金分别容纳 '+z.caps.join(' / ')+' 股。理论值独立于形态，无开仓授权。';
  }catch(e){$('limits').textContent=e.message}
  dashboard(pos,issue,o,c);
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
$('initCore').onclick=$('initMonthly').onclick=()=>startOpening();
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
  $('saved').textContent=books[book]+' · '+(side==='buy'?'登记实际买入':'登记实际卖出')+'，请核对成交时间。';
  reveal('fillCard','journal');
}
for(const book of [1,2,3]){
  if(book!==3)$('init'+book).onclick=()=>startOpening(book);
  $('buy'+book).onclick=()=>quickFill(book,'buy');
  $('sell'+book).onclick=()=>quickFill(book,'sell');
}
$('toActive').onclick=()=>reveal('activeHead');
$('toProof').onclick=()=>reveal($('verify').hidden?'guard':'verify');
$('toCore').onclick=()=>{location.hash='monthly'};
$('toSnap').onclick=()=>{
  if(!val('snap','date'))field('snap','date').value=latestCloseDay()||'';
  reveal('snap','journal');
};
$('editBalance').onclick=()=>{
  $('balance').hidden=!$('balance').hidden;
  if(!$('balance').hidden){
    const b=validBalance(db.balance)?db.balance:null;
    field('balance','nav').value=val('trade','equity')||b?.nav||db.days?.at(-1)?.nav||'';
    field('balance','cash').value=val('trade','cash')||'';
    field('balance','debt').value='';
  }
};
$('cancelBalance').onclick=()=>{$('balance').hidden=true};
$('balance').onsubmit=task(async()=>{
  const balance={nav:number('balance','nav'),cash:number('balance','cash'),debt:number('balance','debt'),time:Date.now(),count:db.events.length};
  if(!validBalance(balance))throw Error('请核对净值、非融资可用现金与融资余额。可用现金须在 0 到净值之间。');
  await save({...db,balance,cleared:false});
  field('trade','equity').value=balance.nav;field('trade','cash').value=balance.cash;
  field('core','equity').value=balance.nav;
  $('balance').hidden=true;showMessage('');update();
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
    '<div class="fundMetrics">'+metrics.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>'+
    '<p class="fundSignal">'+status+' · 上限 '+Math.round(weight*100)+'%</p>';
  $('init'+book).hidden=known;$('sell'+book).disabled=!p.qty;
}
function portfolio(p,cur,dd,last){
  const b=validBalance(db.balance)?db.balance:null;
  const useBalance=b&&(!cur||latestCloseDay(b.time)>=cur.date);
  const equity=useBalance?b.nav:cur?.nav;
  const risk=exposure(p,data,equity);
  const hasRecords=db.events.length>0;
  const stale=b&&(b.count!==db.events.length||latestCloseDay(b.time)!==last);
  const values=[['账户净值',usd(equity)],['可用现金',usd(b?.cash)],['融资余额',usd(b?.debt)],
    ['已录市值',hasRecords?usd(risk.market):'—'],['等效敞口 / 净值',hasRecords?pct(risk.ratio):'—'],['收盘回撤',pct(dd)]];
  $('accountMetrics').innerHTML=values.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('');
  $('balanceInfo').textContent=(b?'快照 · 北京 '+bj(b.time).slice(0,16).replace('T',' ')+(stale?'，记录已变化，请更新现金与融资':''):'未登记现金与融资')+
    (!useBalance&&cur?' · 净值取 '+cur.date+' 收盘':'')+(b?.debt>0?' · 存在融资，暂停新增风险':'')+
    (active().qty?' · '+($('verify').hidden?'主动仓保护已核对':'主动仓保护待核对'):'');
  $('exposureInfo').textContent='仅含本机已登记持仓。按最近收盘估算，SOXL 按单日 3 倍折算，其他按市值。'+
    (hasRecords?'合计 '+usd(risk.gross)+'，其中半导体 '+usd(risk.chip)+'。':'')+(oldRisk?'另有旧账本需要核对。':'');
  for(const book of [1,2])basisCard(book,p[book],equity);
  const initialized=[1,2].every(i=>db.events.some(e=>e.book===i));
  $('initCore').hidden=$('initMonthly').hidden=initialized;
  $('toProof').disabled=!(p[0].qty||p[3].qty);
  $('toProof').textContent=!$('verify').hidden?'待核对保护单':'保护单核验';
  $('sell3').disabled=!p[3].qty;
  const z=p[3],amt=risk.values[2];
  $('activeSummary').textContent='持有 '+z.qty+' 股　·　含费均价 '+usd(z.qty?z.basis/z.qty:NaN)+'　·　市值 '+usd(amt)+'　·　浮盈亏 '+usd(z.qty?amt-z.basis:NaN)+'　·　仓位上限 20%';
}

function navigate(){
  const link=location.hash.slice(1),tab=['workspace','monthly','journal','playbook','lab'].includes(link)?link:'workspace';
  if(['performance','data'].includes(link)){location.replace('./legacy.html#'+link);return}
  for(const page of document.querySelectorAll('main>section'))page.hidden=page.id!==tab;
  for(const a of document.querySelectorAll('nav a'))a.classList.toggle('active',a.hash==='#'+tab);
  window.scrollTo(0,0);update();
}
window.addEventListener('hashchange',navigate);
function adjust(){
  const peak=['raise','peak'].includes(val('fill','side'));$('exitType').hidden=val('fill','side')!=='sell'||val('fill','book')!=='3';
  if(peak)field('fill','book').value=val('fill','side')==='peak'&&replay(db).positions[0].qty?'0':'3';
  for(const name of ['qty','fee','book'])field('fill',name).disabled=peak;
  field('fill','atr').disabled=val('fill','side')!=='buy'||!['0','3'].includes(val('fill','book'));
  fillHint();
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
  location.hash='journal';requestAnimationFrame(()=>$('auditHint').scrollIntoView());
};
$('fill').onsubmit=async e=>{
  e.preventDefault();
  const n=k=>number('fill',k),s=k=>val('fill',k),side=s('side'),peak=['peak','raise'].includes(side);
  try{
    const event={book:n('book'),side,price:n('price'),qty:peak?0:n('qty'),fee:peak?0:n('fee'),at:new Date(s('time')+'+08:00').toISOString(),note:s('note'),tag:s('tag'),reason:n('book')===3&&side==='sell'?s('reason'):null,atr:[0,3].includes(n('book'))&&side==='buy'?n('atr'):null};
    if(event.book===3){
      const p=active();
      if(p.qty&&proofValid(db.proof,token(),p.qty,trigger(p)))event.proofBefore=db.proof;
      if(side==='buy'){
        const extra=replay(db).positions[3].qty>0;
        const plan=extra?null:ticket;
        const issues=auditFill(plan,event);
        if(extra){
          if(['新增融资','追涨','放宽止损'].includes(event.tag))issues.push(event.tag);
          event.extra=true;event.tag='违规加仓';event.atr=null;
        }
        if(!plan&&!field('fill','exception').checked)throw Error('请先冻结计划，或勾选偏离后补录真实成交。');
        if(plan&&issues.length&&!confirm(issues.join('、')+'。仅按违规交易如实记录？'))return;
        event.audit={version:7,plan,issues};
      }
    }
    if(event.book===0&&side==='buy')throw Error('旧 SOXX 主动仓仅支持维护、退出和备份恢复');const next={...db,events:[...db.events,event]};
    replay(next);series(next.days??[]);
    if(!confirm('确认记录 '+books[event.book]+' · '+names[actions.indexOf(side)]+' '+usd(event.price)+(peak?'':' × '+event.qty+' 股')+'？仅记账，不会下单。'))return;
    await save({...next,proof:null,cleared:false});
    $('proof').reset();
    $('fill').reset();field('fill','time').value=day();adjust();$('saved').textContent='已保存。请立即核对券商余股及保护单。';
    if(event.book===3)$('saved').textContent+=' SOXL 剩余 '+replay(db).positions[3].qty+' 股。';
    if([1,2].includes(event.book))$('saved').textContent=books[event.book]+' 已保存，剩余 '+replay(db).positions[event.book].qty+' 股。'+(active().qty?'请重核主动仓保护。':'');
    showMessage('');for(const key of ['cash','equity'])field('trade',key).value='';
    update();
    if(event.book===3&&active().qty){
      location.hash='workspace';requestAnimationFrame(()=>$('verify').scrollIntoView());
    }
  }catch(err){$('saved').textContent=err.message}
};
function rowText(r){
  return [bj(Date.parse(r.at)).replace('T',' '),books[r.book],names[actions.indexOf(r.side)],r.price,r.qty||'—',r.fee,r.left,r.atr??'—',r.risk?usd(r.risk):'—',r.reason||'—',r.protectedAt?usd(r.protectedAt):'—',r.tag||'—',r.audit?.version===7?(r.audit.issues?.join('、')||'事前通过'):'—',r.proofBefore?usd(r.proofBefore.stop):'—',r.note];
}
const headers=['北京时间','分账','事件','价格','股数','费用','余股','ATR','初始 1R','退出原因','参考保护','标签','事前审核','变动前保护','备注'];
function render(){
  const {positions,rows}=replay(db),r=positions[3].results;
  for(const i of [0,1]){
    const held=field('core','f'+i+'3'),known=rows.some(e=>e.book===i+1);
    held.value=known?positions[i+1].qty:'';
    held.placeholder='未登记，请核对。空仓填 0';
  }
  quality(rows);structureHistory(rows);
  $('positions').innerHTML=positions.map((p,i)=>'<div class="card"><small>'+books[i]+'</small><h2>'+p.qty+' 股</h2><p>'+(p.qty?'含费均价 '+usd(p.basis/p.qty):'暂无持仓')+'</p>'+((i===3||!i)&&p.qty?'<p>距离 '+usd(p.gap)+' · 参考触发 '+usd(trigger(p))+'<br>已录高点 '+usd(p.high)+' · 初始 1R '+usd(p.risk)+'</p>':'')+'</div>').join('');
  const sum=r.reduce((a,x)=>a+x.net,0),avg=r.reduce((a,x)=>a+x.r,0)/r.length;
  $('stats').innerHTML='<div class="big">'+(r.length?usd(sum):'—')+'</div><p>已实现净损益 · 已扣录入费用</p><div class="line">平仓笔数<strong>'+r.length+'</strong></div><div class="line">胜率<strong>'+(r.length?(r.filter(x=>x.net>0).length/r.length*100).toFixed(1)+'%':'—')+'</strong></div><div class="line">平均每笔<strong>'+(r.length?avg.toFixed(2)+' R':'—')+'</strong></div>';
  $('history').replaceChildren();
  if(!rows.length)$('history').textContent='暂无记录。旧账本可从右上角进入。';
  else{
    const table=document.createElement('table');
    for(const row of [headers,...rows.reverse().map(rowText)]){
      const tr=table.insertRow();
      for(const item of row){const cell=document.createElement(row===headers?'th':'td');cell.textContent=String(item);tr.append(cell)}
    }
    $('history').append(table);
  }
  $('undo').disabled=!rows.length||frozen;
  update();
}
function download(content,ext){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:ext==='json'?'application/json':'text/csv;charset=utf-8'}));
  a.download='GNOT-V7-'+day().slice(0,10)+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('export').onclick=()=>download(raw??JSON.stringify(db),'json');
$('csv').onclick=()=>download('\ufeff'+[[...headers,'ASSETS 快照','保护核验快照'],...replay(db).rows.map(r=>[...rowText(r),JSON.stringify(r.audit??null),JSON.stringify(r.proofBefore??null)])].map(r=>r.map(v=>{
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
let data=null,manual=false,opened='',stamp='',autoDay='';
const pct=x=>Number.isFinite(x)?(100*x).toFixed(2)+'%':'—';
function chart(lines){
 const values=lines.flat(),lo=Math.min(...values),hi=Math.max(...values);
 return '<svg viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">'+lines.map((line,i)=>'<polyline fill="none" stroke="'+['#285ebb','#ba8426','#8491a4'][i]+'" stroke-width="2" vector-effect="non-scaling-stroke" points="'+line.map((x,k)=>[k*500/(line.length-1||1),95-90*(x-lo)/(hi-lo||1)].join(',')).join(' ')+'"/>').join('')+'</svg>';
}
function review(){
 const rows=db.days??[],path=series(rows),r=replay(db).positions[3].results;
 const checked=rows.filter(x=>x.review!=='未评价');
 let n=0,max=0;for(const x of r){n=x.net<0?n+1:0;max=Math.max(n,max)}
 const avg=sign=>{const a=r.filter(x=>sign*x.net>0);return a.reduce((v,x)=>v+x.net,0)/a.length};
 $('curve').innerHTML='<p>主动仓平均盈利 / 平均亏损绝对值　'+(Number.isFinite(avg(1)/avg(-1))?(-avg(1)/avg(-1)).toFixed(2):'—')+'　最长连亏 '+max+' 笔　守纪日占比 '+pct(checked.filter(x=>x.review==='守纪').length/checked.length)+'（已评价 '+checked.length+' 日）</p>';
 if(!rows.length)return;
 const values=path.map(x=>x.value),b=data?benchmark(data,rows,.5):[],c=data?benchmark(data,rows,.6):[];
 $('curve').innerHTML+='<p>'+rows[0].date+' 至 '+rows.at(-1).date+'　账户 '+pct(values.at(-1)-1)+'　最大回撤 '+pct(path.at(-1).dd)+'</p>'+chart([values,b,c])+(b.length?'<p>50/30 '+pct(b.at(-1)-1)+'　60/30 '+pct(c.at(-1)-1)+'　账户相对 50/30 收益差 '+pct(values.at(-1)-b.at(-1))+'</p>':'<p>对照行情覆盖不足，暂不显示基准。</p>')+'<p>仅按已记日期比较。基准从首条收盘开始，月初开盘再平衡，按价格近似，未含分红及费用。收益差含仓位和现金差异，不能直接归因于主动交易。</p>';
}
function dashboard(pos,issue,o,c){
 const last=latestCloseDay(),next=last&&nextTradingDay(last),rows=db.days??[],nav=number('trade','equity'),cash=number('trade','cash');
 if(autoDay!==last&&data){for(const k of ['atr','day','close','prior','low','ema'])field('trade',k).value='';manual=false;data=null;$('feed').textContent='新交易日已结束，需重新同步';$('quotes').replaceChildren()}
 const cur=rows.at(-1),dd=series(rows).at(-1)?.draw;
 const info=signal(o),ready=info.startsWith('形态符合'),pending=/等待|补全/.test(info);
 const missed=next===c.day&&c.minute>570;
 const month=next&&last.slice(0,7)!==next.slice(0,7);
 const alert=frozen||oldRisk||cash<0||cash>nav;
 const label=alert?'风险待核对':pos.qty?'核对主动仓保护单':month?'月初调仓核对':pending?'数据待核对':ready&&!missed?'形态符合，开盘核价':ready?'本次开盘已过':'主动仓继续等待';
 $('action').textContent=label;
 $('why').textContent=alert?(oldRisk||'请核对本机记录、净值和现金'):pos.qty?(replay(db).positions[0].qty?'旧 SOXX 主动仓 ':'SOXL 主动仓 ')+pos.qty+' 股，持仓期间不重复开仓。':info;
 $('next').innerHTML=(month?'<a href="#monthly">月末信号已到期核对 · 查看底仓 →</a>　':'')+(next?'信号对应美东 '+next+' 开盘':'请核对交易日历')+(manual?' · 手动输入':'');
 if(opened!==label){if(!opened||pos.qty)$('tools').open=!pos.qty&&(pending||ready&&!missed);opened=label}
 const p=replay(db).positions;
 const amounts=data?exposure(p,data,nav).values:[];
 const total=amounts.reduce((v,x)=>v+x,0),equity=nav>0?nav:validBalance(db.balance)&&(!cur||latestCloseDay(db.balance.time)>=cur.date)?db.balance.nav:cur?.nav;
 $('allocation').innerHTML='<h2>本机持仓 · 按收盘估值</h2><div class="row">'+[1,2,3,0].map((j,i)=>'<div>'+books[j]+'<b>'+p[j].qty+' 股</b>'+usd(amounts[i])+'　'+pct(amounts[i]/equity)+'</div>').join('')+'</div>'+(amounts.length&&equity>0?'<div class="bar">'+[...amounts,Math.max(0,equity-total)].map(v=>'<span style="flex:'+v+'"></span>').join('')+'</div>灰色为未归入上述持仓的净值，非可用现金。':'');
 $('protect').hidden=!pos.qty;
 const key=[last,db.events.length,pos.qty,pos.high,pos.floor,pos.basis,pos.gap].join('/');
 if(pos.qty&&stamp!==key){
  stamp=key;
  const first=db.events.findLast(e=>e.book===3&&e.side==='buy'&&!e.extra);
  const levels=!p[0].qty&&first?[1,2,3].map(i=>first.price+i*pos.gap):[];
  const stage=levels.filter(x=>pos.high>=x-1e-8).length;
  $('protect').innerHTML='<h2>'+ (p[0].qty?'旧 SOXX':'SOXL')+' · '+pos.qty+' 股主动仓</h2><p>含费均价 '+usd(pos.basis/pos.qty)+'　初始距离 '+usd(pos.gap)+'　已录高点 '+usd(pos.high)+'　参考触发 '+usd(trigger(pos))+'</p>'+
    (levels.length?'<p>'+levels.map((x,i)=>'+'+(i+1)+'R '+usd(x)).join('　')+'</p><p class="hint">按已录高点 · '+['等待 +1R，维持保护','已到 +1R，复核趋势，不自动保本','已到 +2R，可自主减仓','已到 +3R，继续跟踪余股'][stage]+'</p>':'')+
    '<a href="#journal">更新高点、上移保护或卖出 →</a>';
 }
 review();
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
 days.sort((a,b)=>a.date.localeCompare(b.date));await save({...db,days});$('snap').reset();
 }catch(err){alert(err.message)}
};
$('trade').addEventListener('input',e=>{
 const k=e.target.name;
 if(e.target.type!=='checkbox'){
   if(['day','low','close','ema','prior','atr'].includes(k))manual=true;
   for(const name of ['quote','accept','override'])field('trade',name).checked=false;
 }
 ticket=null;update();fillHint();
});
$('copy').onclick=async()=>{
 if(!$('qty').textContent.endsWith(' 股')||$('qty').textContent==='0 股')return alert('尚无有效测算');
 try{await navigator.clipboard.writeText('仅作测算，需另核信号、时段与风险 · SOXL '+$('qty').textContent+'　参考买价 '+val('trade','price')+'　跟踪金额 '+$('gap').textContent+'　风险 '+$('risk').textContent);$('copy').textContent='已复制'}catch{alert('剪贴板不可用，请手动复制')}
};
bindStructure(()=>update());
async function sync(){
 $('sync').disabled=true;clearChecks();ticket=null;fillHint();
 const asOf=latestCloseDay();
 const intraday=fetch('./structure.json',{cache:'no-store',signal:globalThis.AbortSignal?.timeout?.(6000)}).then(r=>r.json()).catch(()=>null);
 try{
 const r=await fetch('./daily.json',{cache:'no-store'});const d=await r.json(),last=latestCloseDay();
 if(!['SOXX','GLD','SOXL'].every(k=>valid(d[k],last)&&d[k].length===d.SOXX.length&&d[k].every((x,i)=>x.day===d.SOXX[i].day&&Number.isFinite(x.high)&&x.high>=x.close)))throw Error();
 data=d;autoDay=last;
 const a=d.SOXX.at(-1);
 if(!manual)for(const [k,v] of Object.entries({day:last,prior:d.SOXX.at(-2).low,low:a.low,close:a.close,ema:a.ema,atr:d.SOXL.at(-1).atr}))field('trade',k).value=v;
 $('quotes').innerHTML=['SOXX','GLD','SOXL'].map((k,i)=>{
 const arr=d[k],x=arr.at(-1),m=arr.findLast(t=>nextTradingDay(t.day)?.slice(0,7)!==t.day.slice(0,7));
 if(i===2)return '<article class="card" style="grid-column:1/-1"><div class="row"><h2>SOXL　'+usd(x.close)+'</h2><span class="badge">主动仓 · 每日 3×</span></div><p>日线 ATR '+usd(x.atr)+'　初始跟踪金额 '+usd(distance(x.atr,2.5))+'　仅供新仓</p><b>净值仓位上限 20% · 风险预算 2% · 自主止盈</b></article>';
 if(!m)throw Error();
 for(const [name,v] of Object.entries({day:m.day,['f'+i+'0']:m.close,['f'+i+'1']:m.ema}))if(!field('core',name).dataset.manual)field('core',name).value=v;
 return '<article class="card"><div class="row"><h2>'+k+'　'+usd(x.close)+'</h2><span class="badge">距均线 '+pct(x.close/x.ema-1)+'</span></div>'+chart(['close','ema'].map(f=>arr.slice(-63).map(v=>v[f])))+'<p>蓝线收盘 · 金线 EMA200 '+usd(x.ema)+'　ATR '+usd(x.atr)+'</p><b>'+m.day+' 月末目标 '+(m.close>m.ema?(i?30:50):0)+'%</b></article>';
 }).join('');
 $('feed').textContent='Yahoo Finance · 美东 '+last+' 收盘快照 · 仅刷新已发布数据';
 }catch{data=null;if(!manual)for(const k of ['atr','day','close','prior','low','ema'])field('trade',k).value='';$('quotes').replaceChildren();$('feed').textContent='日线缺失或过期，请展开手动核对。'}
 finally{
   const raw=await intraday;
   loadFrames(data?.SOXL||[],raw,asOf);
   $('sync').disabled=false;update()
 }
}
$('sync').onclick=sync;
import {guard,sim,stress} from './lab.js';
const num=x=>Number.isFinite(x)?x.toFixed(2):'—';
const table=(heads,rows)=>'<div class="scroll"><table>'+[heads,...rows].map((row,i)=>'<tr>'+row.map(t=>i?'<td>'+t+'</td>':'<th>'+t+'</th>').join('')+'</tr>').join('')+'</table></div>';
const token=(source=db)=>{
 const positions=replay(source).positions,p=positions[0].qty?positions[0]:positions[3],e=source.events.findLast(e=>e.book===0||e.book===3);
 return JSON.stringify([marketClock().day,latestCloseDay(),source.events.length,e?.at,e?.side,p.qty,p.high,p.gap,p.floor]);
};
const active=()=>{const p=replay(db).positions;return p[0].qty?p[0]:p[3]};
function task(fn){return async e=>{e.preventDefault();try{await fn(e)}catch(err){alert(err.message)}}}
$('proof').onsubmit=task(async()=>{
 const p=active(),qty=number('proof','size'),stop=number('proof','stop');
 if(!qty||qty!==p.qty||!(stop>=trigger(p)-.000001))throw Error('余股与有效保护数量不符，或券商保护价偏低。请检查实际委托。');
 if(db.proof?.token===token()&&stop<db.proof.stop)throw Error('保护价不能低于上次核验值');
 const proof={version:7,token:token(),qty,stop,time:Date.now(),session:val('proof','session'),duration:val('proof','duration'),checked:field('proof','checked').checked};
 if(!proofValid(proof,token(),p.qty,trigger(p)))throw Error('请逐项完成核验');
 const idx=db.events.findLastIndex(e=>e.book===3||e.book===0);
 const events=db.events.slice();
 if(events[idx].book===3){
   const prior=events[idx].brokerFloor||0;
   if(stop<prior)throw Error('保护价不得低于已确认保护价');
   events[idx]={...events[idx],brokerFloor:stop};
 }
 const next={...db,events};
 proof.token=token(next);
 await save({...next,proof});$('proof').reset();
});
$('proof').oninput=()=>{
 const session=val('proof','session'),duration=val('proof','duration');
 $('coverage').textContent=(session&&!session.startsWith('全时段')?'注意，未确认夜盘覆盖。':'')+(duration==='当日有效'?'当日有效不会自动延续到下个交易日。':'')+'以券商实际委托为准，限价止损可能不成交。';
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
 const {positions:p,rows}=replay(db),r=guard(p[3].results,dd),sold=rows.findLast(e=>e.book===3&&e.side==='sell'),proof=db.proof;
 const ok=proofValid(proof,token(),pos.qty,trigger(pos));
 $('verify').hidden=!pos.qty||!!ok;
 const due=(Array.isArray(db.agenda)?db.agenda:[]).filter(a=>typeof a?.when==='string'&&typeof a.what==='string').filter(a=>a.when>=c.day).sort((a,b)=>a.when.localeCompare(b.when));
 $('dates').textContent=due.map(x=>x.when+' '+x.what).join(' · ')||'尚未录入事件';
 const status=[];
 if(pos.qty&&!ok)status.push('保护单待确认 · 核对 '+pos.qty+' 股');
 if(db.cleared!==true||db.clearedFor!==last)status.push('旧仓、融资及未成交单待核对');
 const history=db.days||[];
 if(!last||history.at(-1)?.date!==last)status.push('收盘净值待更新');
 if(history.some((x,i)=>i&&nextTradingDay(history[i-1].date)!==x.date))status.push('净值记录缺少交易日，请补录');
 if(!data&&!manual)status.push('行情待刷新');
 if(sold&&marketClock(sold.at).day===c.day)status.push('今日已卖出，等下一次完整信号');
 const reviewKey=JSON.stringify([p[3].results.length,db.days?.at(-1)?.date]);
 const soldDay=sold&&marketClock(sold.at).day;
 const rest=soldDay&&r.losses>=2?nextTradingDay(soldDay,{full:true}):null;
 if(rest&&(!last||last<rest))status.push('连亏休息至 '+rest+' 收盘');
 if(r.level!=='常规观察'&&db.reviewed!==reviewKey)status.push(r.level+' · 连亏 '+r.losses+' 笔，回撤 '+pct(dd));
 if(status.length){$('action').textContent=status[0];$('why').textContent=status.slice(1).join(' · ')||'先完成核对，再考虑新增。'}
 protocol({pos,c,last,status,rest,soldDay,ok});
 $('guard').classList.toggle('warn',!!status.length);
 $('copy').disabled=!!pos.qty||!!oldRisk||frozen||!$('qty').textContent.endsWith(' 股')||$('qty').textContent==='0 股';
 $('copy').textContent='复制理论测算 · 非开仓许可';
 const exposure=amounts.length?amounts[0]+amounts[3]+3*amounts[2]:NaN;
 $('scenario').textContent='半导体单日等效敞口 '+usd(exposure)+'（净值 '+pct(exposure/equity)+'）。模拟损失 '+usd((exposure*Number($('shock').value)+amounts[1]*Number($('goldShock').value))/100)+'。按已录持仓线性近似，不计止损、跳空及跟踪差异。';
 let html='<small>风险复核　/　仅作提示 · 不修改 V5.2 仓位</small><p>连续亏损 '+r.losses+' 笔　已录回撤 '+pct(dd)+'　'+r.level+'。连亏 2 笔或回撤 9% 建议暂停，回撤 6% 建议半档。复盘后再评估，数据不全时不推定安全。</p>';
 if(ok)html+='<b id="proofText"></b> <button id="resetProof">重新核对</button>';
 if(data){
 const a=data.SOXX,x=a.at(-1),l=data.SOXL,z=l.at(-1);
 html+='<p>SOXX · '+(x.close<=x.ema?'均线下方':x.ema>a.at(-21).ema?'上升趋势':'反弹观察')+'　收复前低 '+(x.low<=a.at(-2).low&&x.close>a.at(-2).low?'是':'否')+'　20 日突破 '+(x.close>Math.max(...a.slice(-21,-1).map(t=>t.high))?'是':'否')+'</p>';
 html+='<details '+(p[3].qty?'open':'')+'><summary>SOXL 日线 · 前 20 日高点 '+usd(Math.max(...l.slice(-21,-1).map(t=>t.high)))+'</summary>'+candle(l,p[3])+'<p>收盘 '+usd(z.close)+'　前一日高点 '+usd(l.at(-2).high)+'　上方 1 ATR '+usd(z.close+z.atr)+(p[3].qty?'　蓝虚线成本，橙虚线参考保护，浮动 '+num((p[3].net+p[3].qty*z.close-p[3].basis)/p[3].risk)+' R':'')+'</p></details>';
 }
 html+='<button id="resetOld" class="light">'+(db.cleared&&db.clearedFor===last?'重查旧仓':'确认旧仓已隔离且无融资冲突')+'</button>';
 if(r.level!=='常规观察'&&db.reviewed!==reviewKey)html+='<button id="ack">记录风险复盘</button>';
 html+='<button id="fast" class="light">'+(pos.qty?'登记卖出':'核对开仓条件')+'</button>';
 if(p[3].qty)html+='<button id="lift" class="light">上移保护</button>';
 $('guard').innerHTML=html+'<p id="due"></p>';
 if(ok)$('proofText').textContent='已手动核对 '+pos.qty+' 股 · '+usd(proof.stop)+' · '+proof.session+' · '+proof.duration+' · 北京 '+bj(proof.time).slice(0,16);
 $('due').textContent=due.length?'下一事件 · '+due[0].when+' '+due[0].what:'';
 $('resetOld').onclick=task(async()=>{const clear=db.cleared&&db.clearedFor===last;if(clear||confirm('已核对旧仓、负债与挂单？若仍有融资或冲突，不要确认。'))await save({...db,cleared:!clear,clearedFor:last})});
 if($('resetProof'))$('resetProof').onclick=task(()=>save({...db,proof:null}));
 if($('ack'))$('ack').onclick=task(async()=>{const text=prompt('记录风险原因和后续措施，至少十字。只登记复核，不解除券商限制。');if(text?.trim().length>=10)await save({...db,reviewed:reviewKey,reviews:[...(db.reviews||[]),{text,time:Date.now()}]})});
 function quick(side){$('fill').reset();field('fill','side').value=side;field('fill','book').value=p[0].qty?'0':'3';field('fill','time').value=day();adjust();location.hash='journal';requestAnimationFrame(()=>$('fill').scrollIntoView())}
 $('fast').onclick=()=>pos.qty?quick('sell'):$('jump').click();if($('lift'))$('lift').onclick=()=>quick('raise');
 compare();
}
$('shock').oninput=$('goldShock').oninput=update;
function compare(){
 const days=db.days||[],rows=replay(db).rows.filter(x=>x.book===3);
 $('decision').textContent=['追涨','提前退出','撤销保护','超额仓位','漏执行'].map(k=>k+' '+rows.filter(e=>e.tag===k).length).join(' · ');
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
 if(exits.length)$('decision').innerHTML+=table(['卖出日','股数','实际','原轨迹退出','实际减模拟','后 5 日最高涨幅'],exits.reverse())+'<p>每批卖出按同一买入价独立比较，原轨迹从买入次日跟踪，忽略日内时序与费用。末尾不足五天仅取已有行情。</p>';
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
 const a=JSON.parse(await e.target.files[0].text()),p=replay(db).positions,t=Date.parse(a.time);
 if(!Number.isFinite(t)||t>Date.now()||Date.now()-t>300000||!Number.isFinite(a.usd)||a.usd<=0)throw Error('请使用五分钟内的有效快照');
 const labels=['SOXX','GLD','SOXL'].map((s,i)=>{const q=a.qty[s];if(!Number.isFinite(q))throw Error('持仓无效');return s+' '+q+' 股，差额 '+(q-[p[0].qty+p[1].qty,p[2].qty,p[3].qty][i])});
 $('balances').textContent='北京 '+bj(t)+' · '+usd(a.usd)+' · '+labels.join(' / ');
 if(confirm('仅将快照净值带入测算？持仓差异请人工复核。')){field('trade','equity').value=a.usd;ticket=null;clearChecks();update();fillHint()}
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
document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});
sync();
