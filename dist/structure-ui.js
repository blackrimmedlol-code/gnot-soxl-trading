import {frames,periods,snapshot} from './structure.js';
const el=id=>document.getElementById(id);
const dollars=n=>Number.isFinite(n)?'$'+n.toFixed(2):'—';
const pct=n=>Number.isFinite(n)?(100*n).toFixed(1)+'%':'—';
const multiple=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'R':'—';
const trade=k=>el('trade').elements.namedItem(k);
const levelNames=['区间低点','19.1%','38.2%','50% 中轴','61.8%','80.9%','区间高点'];
let official=null;
let period='4小时',feed={},day='',loaded=false;
function reset(){
  el('rangeLow').value=el('rangeHigh').value='';
  el('useRange').checked=false;el('rangeFields').hidden=true;
}
export function loadFrames(daily,raw,last){
  reset();day=last;feed={};loaded=true;official=daily.at(-1)?.day===last?daily.at(-1).close:null;
  try{feed=frames(daily,raw,last)}catch{feed={}}
}
export function bindStructure(change){
  for(const name of periods){
    const b=document.createElement('button');
    b.type='button';b.onclick=()=>{
      el('levels').open=true;
      if(name!==period){reset();period=name;change()}
    };
    el('frames').append(b);
  }
  const toggle=el('expandFrames');
  toggle.onclick=()=>{
    const open=toggle.getAttribute('aria-expanded')!=='true';
    toggle.setAttribute('aria-expanded',String(open));
    toggle.textContent=open?'收起短周期':'展开 1 小时与 30 分钟';
    el('frames').classList.toggle('expanded',open);
    if(!open&&periods.indexOf(period)>1){reset();period='4小时';change()}
  };
  el('useRange').onchange=()=>{el('levels').open=true;el('rangeFields').hidden=!el('useRange').checked;change()};
  for(const key of ['rangeLow','rangeHigh'])el(key).oninput=change;
  el('seeLevels').onclick=e=>{e.preventDefault();el('levels').open=true;el('structure').scrollIntoView()};
  el('trade').addEventListener('input',e=>{
    if(e.target===trade('resistance')&&e.isTrusted)trade('basis').value='';
  },true);
}
function take(value,label){
  const t=trade('resistance');
  t.value=value.toFixed(2);
  trade('basis').value=period+' · '+label+' · '+(el('useRange').checked?'手填区间':'收盘快照');
  t.dispatchEvent(new Event('input',{bubbles:true}));
  el('levels').open=false;el('tools').open=true;t.focus();t.scrollIntoView({block:'center'});
}
export function showStructure(input,last,position){
  if(day!==last){reset();day=last;feed={};official=null}
  const source={...feed},manual=el('useRange').checked;
  if(manual)source[period]={source:'手填',quote:feed[period]?.close,low:el('rangeLow').valueAsNumber,high:el('rangeHigh').valueAsNumber};
  const s=snapshot({...input,dailyClose:official,source,period,last,position,reason:trade('basis').value.trim()});
  const {views,price,gap,support,stop,qty,resistance,caps,held}=s;
  const target=views[period],out=el('landscape');
  const diff=v=>gap&&Number.isFinite(v)?multiple((v-price)/gap):'—';
  const cap=v=>v?dollars(v)+(price&&price>v?'（高出 '+dollars(price-v)+'）':''):'无可用价';
  const limits=held?'持仓中 · 不新增仓位':!resistance||!gap?'填写参考价、有效 ATR 和压力位，查看入场上限。':
    (resistance<=price?'压力位未高于参考价，请复核。':'')+'按压力位 '+dollars(resistance)+' 测算 · 1.5R 上限 '+cap(caps[0])+' · 2R 上限 '+cap(caps[1]);
  el('entryLimits').textContent=limits;
  periods.forEach((key,i)=>{
    const v=views[key],b=el('frames').children[i];
    b.setAttribute('aria-pressed',String(period===key));
    b.innerHTML=key+'<strong>'+pct(v?.fraction)+'</strong><span>'+(v?v.zone+(v.source==='手填'?' · 手填':''):loaded?'数据不足':'同步中')+'</span>';
  });
  const caption='<p>美东 '+(last||'待核实')+' · '+s.reference+' '+dollars(price)+' · '+(manual?'手填区间':'常规时段 60 根')+' · 非实时</p>';
  if(!target){
    out.innerHTML=caption+'<p>'+(manual?'请填写有效高低点及参考价，高点须大于低点。':'此周期缺少连续收盘数据或区间无波幅。可切换周期或手填高低点。')+'</p><b>'+limits+'</b>';
    return s;
  }
  const {fraction,zone,stage,lines,pivot,close}=target;
  const row=(name,v,r,active=false)=>'<div class="level'+(active?' mark':'')+'"><div>'+name+'</div><b>'+dollars(v)+'</b><span>'+r+'</span></div>';
  const ladder=lines.map((v,i)=>[levelNames[i],v,diff(v)]).concat([[s.reference,price,'基准',true]]);
  if(stop)ladder.push([held?'持仓保护参考':'初始止损',stop,diff(stop)]);
  const candidates=[['最近分界',lines.slice(1,-1).find(x=>x>price)],['最近确认前高',pivot],['区间高点',target.high]];
  const choices=candidates.map(([label,v],i)=>{
    const can=!el('tools').hidden&&!held&&Number.isFinite(v)&&+v.toFixed(2)>price;
    return '<div class="level"><div>'+label+'</div>'+(can?'<button type="button" data-choice="'+i+'" aria-label="带入'+label+dollars(v)+'">'+dollars(v)+' ↗</button>':'<b>'+dollars(v)+'</b>')+'<span>'+(v&&v<=price?'已达':diff(v))+'</span></div>';
  }).join('');
  const comparison=support&&stop?'保护参考比下方分界'+(stop>=support?'高 ':'低 ')+dollars(Math.abs(stop-support))+'。':'暂无可对照的下方分界或保护价。';
  const alt=!held&&support&&resistance>price?'若在分界退出，至所填压力位为 '+multiple((resistance-price)/(price-support))+'。':'';
  out.innerHTML=caption+'<h3>'+period+' · '+zone+'　'+pct(fraction)+'</h3>'+
    '<div class="track" aria-hidden="true"><i style="left:'+Math.max(0,Math.min(100,fraction*100))+'%"></i></div>'+
    '<div class="row"><span>'+dollars(target.low)+'</span><span>'+dollars(target.high)+'</span></div>'+
    '<p>'+(held?'持仓观察':'收盘阶段')+' · '+period+'收盘 '+dollars(close)+'　'+stage+(s.reference==='日线收盘'&&close&&Math.abs(close-price)>=.005?'。日内末根与日线收盘不同，分区位置统一按日线收盘计算。':'')+'</p>'+
    '<div class="split"><div><h3>价格分界与距离</h3>'+ladder.sort((a,b)=>b[1]-a[1]).map(r=>row(...r)).join('')+
    '<p>相对参考价的距离 · 每股 1R '+dollars(gap)+(held?'（持仓原始距离）':'（2.5 × 日线 ATR）')+'。价格显示到美分。</p></div>'+
    '<aside><h3>候选压力位</h3>'+choices+'<p>'+(held?'仅供持仓观察。':'点击 ↗ 带入开仓核对，仍需人工确认。')+'分界不代表一定遇阻。</p>'+
    '<b>'+limits+'</b><h3 style="margin-top:16px">结构与保护对照</h3>'+
    row('下方分界',support,diff(support))+row(held?'持仓保护参考':'ATR 初始止损',stop,diff(stop))+
    '<p>'+comparison+alt+'仅供对照。</p></aside></div>';
  for(const b of out.querySelectorAll('[data-choice]')){
    const [label,v]=candidates[b.dataset.choice];
    b.onclick=()=>take(v,label);
  }
  return s;
}
export function history(rows){
  const root=el('frozenStructures');root.replaceChildren();
  for(const row of rows.slice().reverse()){
    const s=row.audit?.plan?.structure;
    if(!s||s.version!==1)continue;
    const item=document.createElement('details'),title=document.createElement('summary'),text=document.createElement('p');
    const v=s.views?.[s.period];
    title.textContent=(s.last||'—')+' 信号 · '+s.period+' '+(v?.zone||'无分区')+' · 计划 '+dollars(s.price)+' / 成交 '+dollars(row.price);
    text.textContent=periods.map(k=>{
      const f=s.views?.[k];
      return k+' · '+(f?f.source+' '+dollars(f.low)+' – '+dollars(f.high)+' · '+pct(f.fraction)+' '+f.zone+' · '+f.stage:'未取得');
    }).join('\n')+'\n压力 '+dollars(s.resistance)+' · '+(s.reason||'未填依据')+'\n1.5R / 2R 上限 '+dollars(s.caps?.[0])+' / '+dollars(s.caps?.[1])+' · 分界 '+dollars(s.support)+' · 初始保护 '+dollars(s.stop);
    text.style.whiteSpace='pre-line';item.append(title,text);root.append(item);
  }
  if(!root.children.length)root.textContent='暂无 V7.1 事前结构快照，历史交易不追补。';
}
