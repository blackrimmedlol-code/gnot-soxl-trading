export function stats(v){
 let peak=v[0],dd=0
 const r=v.slice(1).map((x,i)=>{peak=Math.max(x,peak);dd=Math.min(dd,x/peak-1);return x/v[i]-1})
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length,m=mean(r),vol=Math.sqrt(mean(r.map(x=>(x-m)**2))),down=Math.sqrt(mean(r.map(x=>Math.min(0,x)**2)))
 const ann=(v.at(-1)/v[0])**(252/r.length)-1
 return {ann,dd,sh:m*Math.sqrt(252)/vol,sort:m*Math.sqrt(252)/down,cal:ann/-dd,r}
}
export function stress(r){
 if(r.length<20)return NaN
 let seed=83
 const scores=Array.from({length:500},()=>{
  let v=1,peak=1,d=0
  for(let i=0;i<252;i++){
   seed=seed*16807%2147483647
   v*=1+r[Math.floor(seed/2147483647*r.length)]
   peak=Math.max(peak,v);d=Math.min(d,v/peak-1)
  }
  return d
 })
 return scores.sort((a,b)=>a-b)[24]
}
export function sim(data,start,end,o={}){
 const {SOXX:S,GLD:G,SOXL:L}=data
 const {fee=.0005,weight=.5,gold=.3,active=true,rate=0,mult=2.5,cap=.2,risk=.02,mode='pull',freq='month',bars,step=1}=o
 let cash=o.seed||30000,s=0,g=0,l=0,top=0,gap=0,cost=0,added=false,source='',exit=-100
 let entry=0,initial=0,taken=false,proceeds=0,trail=0;
 // Research variants keep original share risk, including after a partial exit.
 const protect=()=>{
   const level=(top-entry)/gap;
   const tightened=o.exitRule==='tight'&&level>=2-1e-9;
   const floor=o.exitRule==='steps'&&level>=2-1e-9?entry+(level>=3-1e-9?1.5:.5)*gap:0;
   return Math.max(floor,top-(tightened?trail:gap));
 };
 const path=[cash],trades=[],days={}
 for(let i=start;i<=end;i++){
  const x=S[i],y=G[i],z=L[i],p=S[i-1],q=G[i-1],prev=L[i-1]
  if(y.day!==x.day||z.day!==x.day||!z.high)throw Error('日线缺失或日期不匹配')
  if(i>start)cash*=1+rate/252
  const nav=cash+s*x.op+g*y.op+l*z.op
  const month=x.day.slice(0,7)!==p.day.slice(0,7)
  if(i===start||freq==='day'||(freq==='week'?new Date(x.day).getUTCDay()<=new Date(p.day).getUTCDay():month)){
   const j=i===start&&freq==='month'?S.findLastIndex(t=>t.day.slice(0,7)<x.day.slice(0,7)):i-1
   if(j<0)throw Error('缺少前月数据')
   const a=S[j].close>S[j].ema?Math.floor(weight*nav/x.op):0,b=G[j].close>G[j].ema?Math.floor(gold*nav/y.op):0
   cash+=(Math.max(0,s-a)*x.op+Math.max(0,g-b)*y.op)*(1-fee);s=Math.min(s,a);g=Math.min(g,b)
   const buy=(qty,op)=>{const n=Math.min(qty,Math.floor(cash/(op*(1+fee))));cash-=n*op*(1+fee);return n}
   s+=buy(a-s,x.op);g+=buy(b-g,y.op)
  }
  const up=p.close>p.ema, strong=up&&p.ema>S[i-21].ema
  const pull=p.low<=S[i-2].low&&p.close>S[i-2].low
  const br=p.close>Math.max(...S.slice(i-21,i-1).map(t=>t.high))
  let slot=active&&!l&&up&&i-exit>(o.cool||0)&&(mode==='break'?br:mode==='both'?pull||br:pull)?0:-1
  let candles=[[z.op,z.high,z.low,z.close]]
  if(bars){
   slot=-1
   const a=bars[0][x.day],b=bars[1][x.day]
   if(a&&b){
    candles=b
    if(!l&&up)for(let j=step;j<13;j+=step){
     if(Math.min(...a.slice(j-step,j).map(t=>t[2]))<=p.low&&a[j-1][3]>p.low){slot=j;break}
    }
   }
  }
  if(l&&o.add&&!added&&prev.close>=cost/l+gap&&top-gap>cost/l){
   const n=Math.max(0,Math.floor(Math.min(cash,nav*cap-l*z.op,nav*.05)/(z.op*(1+fee))))
   if(n&&z.op>top-gap){cost+=n*z.op*(1+fee);cash-=n*z.op*(1+fee);l+=n;added=true}
  }
  for(let j=0;j<candles.length;j++){
   const [op,h,lo,cl]=candles[j]
   if(j===slot){
    gap=Math.ceil((o.dynamic?(prev.atr/prev.close>.08?3:2):mult)*prev.atr*100-1e-8)/100
    const scale=o.scale&&!strong?.5:1
    l=gap>0&&gap<op?Math.floor(Math.min(nav*risk*scale/gap,Math.min(cash,nav*cap*scale)/(op*(1+fee)))):0
    if(o.size)l=o.size({i,price:op,atr:prev.atr,equity:cash+s*x.op+g*y.op,cash,chip:s*x.op,fee})
    entry=op;initial=l;taken=false;proceeds=0;trail=Math.ceil(prev.atr*200-1e-8)/100;
    cost=l*op*(1+fee);cash-=cost;top=op;added=false;source=mode==='break'||mode==='both'&&!pull?'突破':'回踩'
   }
   if(!l)continue
   const touch=(price,opening=false)=>{
    const stop=protect();
    if(price<=stop)return opening?price:stop;
    top=Math.max(price,top);
    if(o.exitRule==='partial'&&!taken&&price>=entry+2*gap){
      const n=Math.floor(initial/3);
      proceeds=n*(opening?price:entry+2*gap)*(1-fee);
      cash+=proceeds;l-=n;taken=true;
    }
    return null;
   };
   let fill=touch(op,true);
   for(const price of (o.lowFirst?[lo,h,cl]:[h,lo,cl])){
     if(fill!==null)break;
     fill=touch(price);
   }
   if(fill!==null){
     const out=l*fill*(1-fee),pnl=out+proceeds-cost;
     cash+=out;trades.push({source,pnl,r:pnl/((o.add?l:initial)*gap),date:x.day});
     l=0;exit=i;break
   }
  }
  if(cash<-.001)throw Error('现金校验失败')
  days[x.day]=cash+s*x.close+g*y.close+l*z.close;path.push(days[x.day]);o.onClose?.(i,days[x.day],trades)
 }
 return {days,path,trades,...stats(path)}
}
export function guard(results,draw){
 let losses=0
 for(const x of results)if(x.net<0)losses++;else if(x.net>0)losses=0
 return {losses,level:draw<=-.09||losses>=2?'暂停复核':draw<=-.06?'建议半档':'常规观察'}
}
