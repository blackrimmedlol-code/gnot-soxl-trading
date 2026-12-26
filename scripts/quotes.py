import json,datetime as dt,urllib.request as u,zoneinfo,time,pathlib,math
zone=zoneinfo.ZoneInfo('America/New_York')
def get(symbol):
 for host in ['query1','query2']:
  try:
   url=f'https://{host}.finance.yahoo.com/v8/finance/chart/{symbol}?interval=1d&range=5y'
   data=json.load(u.urlopen(u.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=12))['chart']['result'][0]
   if data['meta']['symbol']!=symbol:raise ValueError()
   q=data['indicators']['quote'][0];out=[];prev=None
   for t,o,h,l,c in zip(data['timestamp'],q['open'],q['high'],q['low'],q['close']):
    d=dt.datetime.fromtimestamp(t,zone);now=dt.datetime.now(zone)
    if d.date()>=now.date() and (d.date()!=now.date() or now.hour<16):continue
    if not all(x and math.isfinite(x) for x in (o,h,l,c)) or not 0<l<=c<=h:raise ValueError()
    tr=max(h,prev or h)-min(l,prev or l)
    ema=c if prev is None else ema+(c-ema)*2/201
    atr=tr if prev is None else atr+(tr-atr)/14
    prev=c;out.append(dict(high=h,op=o,day=str(d.date()),close=c,low=l,ema=ema,atr=atr))
   if len(out)>750:return out[-1050:]
  except Exception as e:print(symbol,str(e))
 return []
if __name__=='__main__':
 pathlib.Path('dist/daily.json').write_text(json.dumps({s:get(s) for s in ('SOXX','GLD','SOXL')}))

def bars(s):
 try:
  url=f'https://query1.finance.yahoo.com/v8/finance/chart/{s}?interval=30m&range=1mo'
  r=json.load(u.urlopen(u.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=12))['chart']['result'][0]
  out={};q=r['indicators']['quote'][0]
  for j,t in enumerate(r['timestamp']):
   d=dt.datetime.fromtimestamp(t,zone);b=[q[k][j] for k in ['open','high','low','close']]
   if d.minute in [0,30] and 570<=d.hour*60+d.minute<960 and all(b):
    out.setdefault(str(d.date()),{})[(d.hour*60+d.minute-570)//30]=b
  return {k:[v[j] for j in range(13)] for k,v in out.items() if len(v)==13}
 except Exception as e:print('intraday unavailable',s,e);return {}
if __name__=='__main__':
 pathlib.Path('dist/bars.json').write_text(json.dumps([bars('SOXX'),bars('SOXL')]))

# Separate from the original one-month lab sample. Keep shortened sessions.
def structure_bars():
 for host in ('query1','query2'):
  try:
   now=dt.datetime.now(zone)
   start=now-dt.timedelta(days=58)
   url=(f'https://{host}.finance.yahoo.com/v8/finance/chart/SOXL?interval=30m'
        f'&period1={int(start.timestamp())}&period2={int(now.timestamp())}&includePrePost=false')
   with u.urlopen(u.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=15) as res:
    r=json.load(res)['chart']['result'][0]
   if r['meta']['symbol']!='SOXL': continue
   q=r['indicators']['quote'][0]
   sessions={}
   for i,t in enumerate(r['timestamp']):
    d=dt.datetime.fromtimestamp(t,zone)
    offset=d.hour*60+d.minute-570
    if not 0<=offset<390 or offset%30 or d.second: continue
    b=[q[k][i] for k in ('open','high','low','close')]
    if not all(x and math.isfinite(x) for x in b): continue
    sessions.setdefault(str(d.date()),[]).append([offset//30,*b])
   if sessions: return sessions
  except Exception as err: print('SOXL structure unavailable',err)
 return {}

if __name__=='__main__':
 pathlib.Path('dist/structure.json').write_text(json.dumps(structure_bars(),allow_nan=False))
