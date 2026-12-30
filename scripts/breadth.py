"""Optional closing observations. No account inputs or historical membership assumptions."""
import csv, datetime as dt, io, json, math, pathlib, re, urllib.request as u, zoneinfo
from concurrent.futures import ThreadPoolExecutor
ZONE=zoneinfo.ZoneInfo('America/New_York')
HOLDINGS='https://www.ishares.com/us/products/239705/fund/latest-holdings.csv'

def fetch(url):
    req=u.Request(url,headers={'User-Agent':'Mozilla/5.0'})
    with u.urlopen(req,timeout=6) as r:
        return r.read().decode('utf-8-sig')

def basket(raw,day):
    rows=list(csv.reader(io.StringIO(raw)))
    if 'iShares Semiconductor ETF' not in rows[0][0]: raise ValueError('fund mismatch')
    asof=dt.datetime.strptime(next(x[1] for x in rows if x and 'Holdings as of' in x[0]),'%b %d, %Y').date()
    if not 0<=(dt.date.fromisoformat(day)-asof).days<=7: raise ValueError('holdings date')
    i=next(i for i,x in enumerate(rows) if x and x[0]=='Ticker')
    stocks=[x[0] for x in rows[i+1:] if len(x)>3 and x[rows[i].index('Asset Class')]=='Equity']
    if not 20<=len(stocks)<=50 or len(stocks)!=len(set(stocks)) or not all(re.fullmatch('[A-Z]{1,6}',s) for s in stocks):
        raise ValueError('bad constituents')
    return str(asof),stocks

def series(symbol,dates):
    for host in ['query1','query2']:
        try:
            raw=fetch(f'https://{host}.finance.yahoo.com/v8/finance/chart/{symbol}?interval=1d&range=1y')
            r=json.loads(raw)['chart']['result'][0]
            if r['meta']['symbol']!=symbol or r['meta']['currency']!='USD':continue
            px={str(dt.datetime.fromtimestamp(t,ZONE).date()):c for t,c in zip(r['timestamp'],r['indicators']['quote'][0]['close'])}
            a=[px[d] for d in dates]
            if all(c and c>0 and math.isfinite(c) for c in a):return a
        except Exception: pass
    return None

def ema(a,n):
    v=a[0]
    for x in a[1:]:v+=(x-v)*2/(n+1)
    return v

def metrics(semi,asof,stocks,results):
    def change(a):return a[-1]/a[-21]-1
    out={'day':semi[-1]['day'],'asof':asof,'total':len(stocks)}
    market=[b['close'] for b in semi]
    if results.get('SPY'):out['relative']=(1+change(market))/(1+change(results['SPY']))-1
    ok=[results[s] for s in stocks if results.get(s)]
    out['count']=len(ok)
    if ok and len(ok)>=.8*len(stocks):
        for n in (20,50):out['above'+str(n)]=sum(a[-1]>ema(a,n) for a in ok)/len(ok)
        out['spread']=sum(change(a) for a in ok)/len(ok)-change(market)
    return out

def publish(semi):
    day=semi[-1]['day']
    try: asof,stocks=basket(fetch(HOLDINGS),day)
    except Exception as e:
        print('SOXX holdings unavailable:',e)
        asof,stocks=None,[]
    with ThreadPoolExecutor(max_workers=6) as pool:
        dates=[b['day'] for b in semi[-150:]]
        tasks={s:pool.submit(series,s,dates) for s in ['SPY',*stocks]}
        result=metrics(semi,asof,stocks,{s:f.result() for s,f in tasks.items()})
    print('Breadth coverage',result['count'],result['total'])
    pathlib.Path('dist/breadth.json').write_text(json.dumps(result,allow_nan=False))
