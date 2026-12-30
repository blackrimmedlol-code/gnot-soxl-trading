// SOXX official session open. A later intraday bounce cannot replace it.
const positive=x=>Number.isFinite(x)&&x>0;
export function openingCheck(price,shape){
  if(![price,shape?.low,shape?.prior].every(positive)||shape.low>shape.prior)
    return {state:'REVIEW',detail:'核对 SOXX 正式开盘价、信号日低点与收复线，空仓也须填价'};
  // Allow for binary noise in vendor float32 OHLC, not a tick of price slippage.
  if(price+1e-5<shape.low)return {state:'BLOCKED',detail:'SOXX 开盘跌破信号日低点，原信号失效'};
  if(price+1e-5<shape.prior)return {state:'REVIEW',detail:'SOXX 开盘未守住收复线，复核原始报价，确认属实则跳过'};
  return {state:'PASS',detail:'SOXX 开盘守住收复线'};
}

// All observations end at "end" inclusive. No unconfirmed pivots.
export function environment(bars,end=bars.length-1){
  const a=bars.slice(Math.max(0,end-149),end+1);
  if(a.length<50||a.some(b=>![b.high,b.low,b.close].every(positive)))return null;
  let fast=a[0].close,slow=fast;
  const highs=[],lows=[];
  for(let i=0;i<a.length-1;i++){
    const b=a[i];
    fast+=(b.close-fast)*2/21;slow+=(b.close-slow)*2/51;
    if(i<2||i<a.length-60||i+2>=a.length)continue;
    const near=[a[i-2],a[i-1],a[i+1],a[i+2]];
    if(near.every(x=>x.high<b.high))highs.push(b.high);
    if(near.every(x=>x.low>b.low))lows.push(b.low);
  }
  const b=a.at(-1),h=highs.at(-1),l=lows.at(-1),prior=a.at(-2);
  const falling=h<highs.at(-2)&&l<lows.at(-2);
  const rising=h>highs.at(-2)&&l>lows.at(-2);
  const atr=b.atr/b.close;
  const label=b.close<l&&b.close<fast&&atr>prior.atr/prior.close?'加速下跌':
    b.close>h&&l>=lows.at(-2)&&!rising?'右侧修复':
    falling&&b.close<=h?'下跌中继':
    rising&&b.close>fast?'上升趋势':
    b.close>slow&&b.close>=l?'回调 / 整理':'结构未明';
  return {label,h,l,atr,ema20:fast+(b.close-fast)*2/21,ema50:slow+(b.close-slow)*2/51};
}

export function overnight({chip,gold,price,qty,budget,shock,goldShock}){
  if(![chip,gold,qty,shock,goldShock].every(x=>Number.isFinite(x)&&x>=0)||
     !Number.isSafeInteger(qty)||!positive(price)||shock>100||goldShock>100)return null;
  const base=(chip*shock+gold*goldShock)/100,per=price*Math.min(1,3*shock/100);
  const loss=base+qty*per;
  const known=Number.isFinite(budget)&&budget>=0;
  const baseOver=known&&base>budget+1e-8;
  const keep=!known||baseOver?null:per?Math.min(qty,Math.floor((budget-base+1e-8)/per)):qty;
  return {loss,base,baseOver,keep,over:known?loss>budget+1e-8:null};
}

// Only explicitly tagged sales. A new independent trade closes the observation
// window. Match the next tagged buy FIFO, never value excess shares as T profit.
export function attribution(rows,mark){
  const legs=[],unpaired=[];
  let queue=[];
  for(const e of rows){
    if(e.book!==3)continue;
    if(e.side==='sell'&&e.reason==='做 T 卖出'){
      queue.push({sale:e,left:e.qty});continue;
    }
    if(e.side!=='buy'||e.extra)continue;
    const rebuy=e.audit?.plan?.input?.setup==='rebuy'||e.intent==='rebuy';
    let need=rebuy?e.qty:0;
    for(const q of queue){
      const s=q.sale,n=Math.min(need,q.left);
      if(n)legs.push(leg(s,e,n,e.price,true));
      if(q.left>n)legs.push(leg(s,e,q.left-n,e.price,false));
      need-=n;
    }
    if(need)unpaired.push({at:e.at,qty:need});
    queue=[];
  }
  for(const q of queue)legs.push(leg(q.sale,null,q.left,mark,false));
  function leg(s,b,n,price,matched){
    const fee=n*(s.fee/s.qty+(matched?b.fee/b.qty:0));
    const value=positive(price)?n*(s.price-price)-fee:null;
    return {s,b,n,price,fee,matched,value};
  }
  const sum=items=>items.every(t=>t.value!==null)?items.reduce((v,t)=>v+t.value,0):null;
  return {legs,unpaired,net:sum(legs),done:sum(legs.filter(t=>t.matched)),
    open:sum(legs.filter(t=>!t.matched)),fees:legs.reduce((v,t)=>v+t.fee,0)};
}

// Sample account P&L along each SOXL round, including realized partial exits.
// Exclude full-day ranges on transaction dates to avoid using pre/post-fill prices.
export function excursions(rows,bars,dayOf){
  const out=[];
  let a;
  for(const e of rows){
    if(e.book!==3)continue;
    const day=dayOf(e.at);
    if(e.side==='buy'&&!e.extra)a={day,at:e.at,day0:day,cash:0,qty:0,hi:0,lo:0,samples:0};
    if(!a)continue;
    const sample=p=>{
      const pnl=a.cash+a.qty*p;
      a.hi=Math.max(a.hi,pnl);a.lo=Math.min(a.lo,pnl);
    };
    if(a.qty&&day>a.day){
      for(const b of bars)if(b.day>a.day&&b.day<day){
        sample(b.high);sample(b.low);a.samples++;
      }
    }
    if(e.side==='buy'||e.side==='sell'){
      const sign=e.side==='buy'?1:-1;
      a.cash-=sign*e.qty*e.price+e.fee;a.qty+=sign*e.qty;sample(e.price);
    }else if(e.side==='peak')sample(e.price);
    a.day=day;
    if(!a.qty){
      out.push({...a,net:e.net,mfe:a.hi/e.risk,mae:a.lo/e.risk,
        capture:a.hi>0?e.net/a.hi:null});
      a=null;
    }
  }
  return out;
}
