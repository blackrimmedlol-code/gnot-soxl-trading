import {KEY,books,distance,sizing,monthly,signal,replay} from './duo.js';
import {loadStorage} from './storage.js';
import {accounting} from './core.js';
import {marketClock} from './market.js';
const $=id=>document.getElementById(id), field=(form,key)=>$(form).elements.namedItem(key);
const usd=v=>Number.isFinite(v)?v.toLocaleString('en-US',{style:'currency',currency:'USD'}):'—';
const val=(form,k)=>field(form,k).value;
const number=(form,k)=>val(form,k).trim()===''?NaN:Number(val(form,k));
const names=['买入','卖出','跟踪高点'],actions=['buy','sell','peak'];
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
  if(raw!==null){const loaded=JSON.parse(raw);replay(loaded);db=loaded}
}catch{fail('本机数据无法读取，已暂停写入')}
old();
async function save(next){
  const write=()=>{
    if(frozen)throw Error('当前只读，请刷新核对');
    if(localStorage.getItem(KEY)!==raw){fail('其他窗口已修改账本');throw Error('保存已中止')}
    replay(next);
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
  const pos=replay(db).positions[0],issue=frozen?'本机数据未核对':pos.qty?'主动仓尚余 '+pos.qty+' 股，不重复开仓':oldRisk;
  $('holding').textContent=issue||'本机未记录在持主动仓，请以券商为准。';
  for(const k of ['gap','stop','qty','risk'])$(k).textContent='—';
  try{
    $('gap').textContent=usd(distance(atr));
    const z=sizing({atr,price:get('price'),equity:get('equity'),cash:get('cash')});
    $('stop').textContent=usd(z.stop);
    $('qty').textContent=issue?'暂缓':z.qty+' 股';$('risk').textContent=issue?'—':usd(z.risk);
    $('limits').textContent=issue||'仓位 / 风险 / 现金分别容纳 '+z.caps.join(' / ')+' 股。理论值独立于形态，无开仓授权。';
  }catch(e){$('limits').textContent=e.message}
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
  const peak=val('fill','side')==='peak';
  if(peak)field('fill','book').value='0';
  for(const name of ['qty','fee','book'])field('fill',name).disabled=peak;
  field('fill','atr').disabled=val('fill','side')!=='buy'||val('fill','book')!=='0';
}
$('fill').onchange=adjust;
$('carry').onclick=()=>{
  $('fill').reset();field('fill','time').value=day();
  for(const k of ['price','atr'])field('fill',k).value=val('trade',k);
  adjust();$('saved').textContent='仅带入参考价和 ATR，请核对实际成交时间、均价、费用及股数。';
};
$('fill').onsubmit=async e=>{
  e.preventDefault();
  const n=k=>number('fill',k),s=k=>val('fill',k),side=s('side'),peak=side==='peak';
  try{
    const event={book:n('book'),side,price:n('price'),qty:peak?0:n('qty'),fee:peak?0:n('fee'),at:new Date(s('time')+'+08:00').toISOString(),note:s('note'),atr:!n('book')&&side==='buy'?n('atr'):null};
    const next={schema:db.schema,events:[...db.events,event]};
    replay(next);
    if(!confirm('确认记录 '+books[event.book]+' · '+names[actions.indexOf(side)]+' '+usd(event.price)+(peak?'':' × '+event.qty+' 股')+'？仅记账，不会下单。'))return;
    await save(next);
    $('fill').reset();field('fill','time').value=day();adjust();$('saved').textContent='已保存在此浏览器。请核对券商持股与保护单。';
    for(const key of ['cash','equity'])field('trade',key).value='';
    update();
  }catch(err){$('saved').textContent=err.message}
};
function rowText(r){
  return [bj(Date.parse(r.at)).replace('T',' '),books[r.book],names[actions.indexOf(r.side)],r.price,r.qty||'—',r.fee,r.left,r.atr??'—',r.risk?usd(r.risk):'—',r.note];
}
const headers=['北京时间','分账','事件','价格','股数','费用','余股','ATR','初始 1R','备注'];
function render(){
  const {positions,rows}=replay(db),r=positions[0].results;
  $('positions').innerHTML=positions.map((p,i)=>'<div class="card"><small>'+books[i]+'</small><h2>'+p.qty+' 股</h2><p>'+(p.qty?'含费均价 '+usd(p.basis/p.qty):'暂无持仓')+'</p>'+(!i&&p.qty?'<p>距离 '+usd(p.gap)+' · 参考触发 '+usd(p.high-p.gap)+'<br>已录高点 '+usd(p.high)+' · 初始 1R '+usd(p.risk)+'</p>':'')+'</div>').join('');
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
    const next=JSON.parse(await f.text());replay(next);
    if(confirm('用备份中的 '+next.events.length+' 条事件覆盖此浏览器 V4 的 '+db.events.length+' 条事件？请先另存当前 JSON。旧版记录不会变动。'))await save(next);
  }catch(err){alert(err.message)}finally{e.target.value=''}
};
$('undo').onclick=async()=>{
  if(!db.events.length||!confirm('仅在误录时撤回最后一条，建议先备份。是否撤回？'))return;
  try{await save({schema:db.schema,events:db.events.slice(0,-1)})}catch(e){alert(e.message)}
};
$('print').onclick=()=>window.print();
field('fill','time').value=day();adjust();navigate();render();setInterval(update,30000);
