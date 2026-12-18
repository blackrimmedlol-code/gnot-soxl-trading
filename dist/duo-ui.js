import {KEY,books,distance,leverSize,trigger,monthly,signal,replay} from './duo.js';
import {loadStorage} from './storage.js';
import {accounting} from './core.js';
import {marketClock} from './market.js';
const $=id=>document.getElementById(id), field=(form,key)=>$(form).elements.namedItem(key);
const usd=v=>Number.isFinite(v)?v.toLocaleString('en-US',{style:'currency',currency:'USD'}):'—';
const val=(form,k)=>field(form,k).value;
const number=(form,k)=>val(form,k).trim()===''?NaN:Number(val(form,k));
const names=['买入','卖出','跟踪高点','上移保护'],actions=['buy','sell','peak','raise'];
const bj=t=>new Date(t+8*3600000).toISOString().slice(0,19);
const day=()=>bj(Date.now());
const notify=m=>{$('alert').textContent=m;$('alert').hidden=!m};
let db={schema:'duo-4',events:[]},raw=null,frozen=false,oldRisk='';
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
    if(raw)localStorage.setItem(KEY+'-previous',raw);
    localStorage.setItem(KEY,str);raw=str;db=next;render();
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
function navigate(){
  const link=location.hash.slice(1),tab=['workspace','monthly','journal','playbook'].includes(link)?link:'workspace';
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
}
$('fill').onchange=adjust;
$('carry').onclick=()=>{
  $('fill').reset();field('fill','time').value=day();
  for(const k of ['price','atr'])field('fill',k).value=val('trade',k);
  adjust();$('saved').textContent='仅带入参考价和 ATR，请核对实际成交时间、均价、费用及股数。';
};
$('fill').onsubmit=async e=>{
  e.preventDefault();
  const n=k=>number('fill',k),s=k=>val('fill',k),side=s('side'),peak=['peak','raise'].includes(side);
  try{
    const event={book:n('book'),side,price:n('price'),qty:peak?0:n('qty'),fee:peak?0:n('fee'),at:new Date(s('time')+'+08:00').toISOString(),note:s('note'),reason:n('book')===3&&side==='sell'?s('reason'):null,atr:[0,3].includes(n('book'))&&side==='buy'?n('atr'):null};
    if(event.book===0&&side==='buy')throw Error('旧 SOXX 主动仓仅支持维护、退出和备份恢复');const next={...db,events:[...db.events,event]};
    replay(next);series(next.days??[]);
    if(!confirm('确认记录 '+books[event.book]+' · '+names[actions.indexOf(side)]+' '+usd(event.price)+(peak?'':' × '+event.qty+' 股')+'？仅记账，不会下单。'))return;
    await save(next);
    $('fill').reset();field('fill','time').value=day();adjust();$('saved').textContent='已保存。请立即核对券商余股及保护单。';
    if(event.book===3)$('saved').textContent+=' SOXL 剩余 '+replay(db).positions[3].qty+' 股。';for(const key of ['cash','equity'])field('trade',key).value='';
    update();
  }catch(err){$('saved').textContent=err.message}
};
function rowText(r){
  return [bj(Date.parse(r.at)).replace('T',' '),books[r.book],names[actions.indexOf(r.side)],r.price,r.qty||'—',r.fee,r.left,r.atr??'—',r.risk?usd(r.risk):'—',r.reason||'—',r.protectedAt?usd(r.protectedAt):'—',r.note];
}
const headers=['北京时间','分账','事件','价格','股数','费用','余股','ATR','初始 1R','退出原因','参考保护','备注'];
function render(){
  const {positions,rows}=replay(db),r=positions[3].results;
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
  a.download='GNOT-V4-'+day().slice(0,10)+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('export').onclick=()=>download(raw??JSON.stringify(db),'json');
$('csv').onclick=()=>download('\ufeff'+[headers,...replay(db).rows.map(rowText)].map(r=>r.map(v=>{
  const t=String(v);return '"'+(/^[\s]*[+=@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"';
}).join(',')).join('\r\n'),'csv');
$('restore').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    if(f.size>10*1024*1024)throw Error('文件超过 10 MB');
    const next=JSON.parse(await f.text());replay(next);series(next.days??[]);
    if(confirm('用备份中的 '+next.events.length+' 条事件覆盖此浏览器 V4 的 '+db.events.length+' 条事件？请先另存当前 JSON。旧版记录不会变动。'))await save(next);
  }catch(err){alert(err.message)}finally{e.target.value=''}
};
$('undo').onclick=async()=>{
  if(!db.events.length||!confirm('仅在误录时撤回最后一条，建议先备份。是否撤回？'))return;
  try{await save({...db,events:db.events.slice(0,-1)})}catch(e){alert(e.message)}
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
 if(autoDay!==last&&data){if(!manual)for(const k of ['atr','day','close','prior','low','ema'])field('trade',k).value='';data=null;$('feed').textContent='新交易日已结束，需重新同步';$('quotes').replaceChildren()}
 const cur=rows.at(-1),dd=series(rows).at(-1)?.draw;
 const info=signal(o),ready=info.startsWith('形态符合'),pending=/等待|补全/.test(info);
 const missed=next===c.day&&c.minute>570;
 const month=next&&last.slice(0,7)!==next.slice(0,7);
 const alert=frozen||oldRisk||cash<0||cash>nav;
 const label=alert?'风险待核对':pos.qty?'核对主动仓保护单':month?'月初调仓核对':pending?'数据待核对':ready&&!missed?'形态符合，开盘核价':ready?'本次开盘已过':'主动仓继续等待';
 $('action').textContent=label;
 $('why').textContent=alert?(oldRisk||'请核对本机记录、净值和现金'):pos.qty?(replay(db).positions[0].qty?'旧 SOXX 主动仓 ':'SOXL 主动仓 ')+pos.qty+' 股，持仓期间不重复开仓。':info;
 $('next').innerHTML=(month?'<a href="#monthly">月末信号已到期核对 · 查看底仓 →</a>　':'')+(next?'信号对应美东 '+next+' 开盘':'请核对交易日历')+(manual?' · 手动输入':'');
 if(opened!==label){$('tools').open=!pos.qty&&(pending||ready&&!missed);opened=label}
 const p=replay(db).positions;
 const amounts=data?[p[1].qty*data.SOXX.at(-1).close,p[2].qty*data.GLD.at(-1).close,p[3].qty*data.SOXL.at(-1).close,p[0].qty*data.SOXX.at(-1).close]:[];
 const total=amounts.reduce((v,x)=>v+x,0),equity=nav>0?nav:cur?.nav;
 const cards=[['净值'+(nav>0?'':' · 最近记录'),usd(equity)],['手填现金',usd(cash)],['已录持仓估值',amounts.length?usd(total):'—'],['最近记录回撤',pct(dd)]];
 $('assets').innerHTML='<div class="row">'+cards.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div><p>只含 V4 起本机记录 · 最近收盘 '+(cur?.date||'未登记')+'　<a href="#journal">登记净值 →</a></p>';
 $('allocation').innerHTML='<h2>本机持仓 · 按收盘估值</h2><div class="row">'+[1,2,3,0].map((j,i)=>'<div>'+books[j]+'<b>'+p[j].qty+' 股</b>'+usd(amounts[i])+'　'+pct(amounts[i]/equity)+'</div>').join('')+'</div>'+(amounts.length&&equity>0?'<div class="bar">'+[...amounts,Math.max(0,equity-total)].map(v=>'<span style="flex:'+v+'"></span>').join('')+'</div>灰色为未归入上述持仓的净值，非可用现金。':'');
 $('protect').hidden=!pos.qty;
 const key=[last,db.events.length,pos.qty,pos.high,pos.floor].join('/');
 if(pos.qty&&stamp!==key){
  stamp=key;$('protect').innerHTML='<h2>'+ (p[0].qty?'旧 SOXX':'SOXL')+' · '+pos.qty+' 股主动仓</h2><p>含费均价 '+usd(pos.basis/pos.qty)+'　初始距离 '+usd(pos.gap)+'　已录高点 '+usd(pos.high)+'　参考触发 '+usd(trigger(pos))+'</p>'+['券商保护单有效','股数与主动仓一致','保护未放宽，余股已覆盖'].map(t=>'<label><input type="checkbox">'+t+'</label>').join('')+'<p>本次人工核对，刷新后清空</p><a href="#journal">更新高点、上移保护或卖出 →</a>';
 }
 review();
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
$('trade').addEventListener('input',e=>{if(!['price','equity','cash'].includes(e.target.name)){manual=true;update()}});
$('copy').onclick=async()=>{
 if(!$('qty').textContent.endsWith(' 股')||$('qty').textContent==='0 股')return alert('尚无有效测算');
 try{await navigator.clipboard.writeText('仅作测算 · SOXL '+$('qty').textContent+'　参考买价 '+val('trade','price')+'　跟踪金额 '+$('gap').textContent+'　风险 '+$('risk').textContent);$('copy').textContent='已复制'}catch{alert('剪贴板不可用，请手动复制')}
};
async function sync(){
 $('sync').disabled=true;
 try{
 const r=await fetch('./daily.json',{cache:'no-store'});const d=await r.json(),last=latestCloseDay();
 if(!['SOXX','GLD','SOXL'].every(k=>valid(d[k],last)))throw Error();
 data=d;autoDay=last;
 const a=d.SOXX.at(-1);
 if(!manual)for(const [k,v] of Object.entries({day:last,prior:d.SOXX.at(-2).low,low:a.low,close:a.close,ema:a.ema,atr:d.SOXL.at(-1).atr}))field('trade',k).value=v;
 $('quotes').innerHTML=['SOXX','GLD','SOXL'].map((k,i)=>{
 const arr=d[k],x=arr.at(-1),m=arr.findLast(t=>nextTradingDay(t.day)?.slice(0,7)!==t.day.slice(0,7));
 if(i===2)return '<article class="card" style="grid-column:1/-1"><div class="row"><h2>SOXL　'+usd(x.close)+'</h2><span class="badge">主动仓 · 每日 3×</span></div><p>日线 ATR '+usd(x.atr)+'　初始跟踪金额 '+usd(distance(x.atr,2.5))+'　仅供新仓</p><b>净值仓位上限 20% · 风险预算 2% · 自主止盈</b></article>';
 if(!m)throw Error();
 for(const [name,v] of Object.entries({day:m.day,['f'+i+'0']:m.close,['f'+i+'1']:m.ema}))if(!val('core',name))field('core',name).value=v;
 return '<article class="card"><div class="row"><h2>'+k+'　'+usd(x.close)+'</h2><span class="badge">距均线 '+pct(x.close/x.ema-1)+'</span></div>'+chart(['close','ema'].map(f=>arr.slice(-63).map(v=>v[f])))+'<p>蓝线收盘 · 金线 EMA200 '+usd(x.ema)+'　ATR '+usd(x.atr)+'</p><b>'+m.day+' 月末目标 '+(m.close>m.ema?(i?30:50):0)+'%</b></article>';
 }).join('');
 $('feed').textContent='Yahoo Finance · 美东 '+last+' 收盘快照 · 仅刷新已发布数据';
 }catch{data=null;if(!manual)for(const k of ['atr','day','close','prior','low','ema'])field('trade',k).value='';$('quotes').replaceChildren();$('feed').textContent='日线缺失或过期，请展开手动核对。'}
 finally{$('sync').disabled=false;update()}
}
$('sync').onclick=sync;
field('fill','time').value=day();adjust();navigate();render();setInterval(update,30000);sync();
