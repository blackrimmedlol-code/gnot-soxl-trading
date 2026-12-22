"""Run locally with futu-api installed. stdout is not a credential store."""
import datetime,json,os
from futu import OpenSecTradeContext,TrdMarket,TrdEnv,Currency,RET_OK
ctx=OpenSecTradeContext(filter_trdmarket=TrdMarket.US,host='127.0.0.1',port=11111)
def ok(r):
 if r[0]!=RET_OK:raise RuntimeError('OpenD query failed')
 return r[1]
try:
 accounts=ok(ctx.get_acc_list())
 ids=accounts.loc[accounts.trd_env==TrdEnv.REAL,'acc_id'].tolist()
 if len(ids)!=1:raise ValueError('Require exactly one real account')
 args=dict(acc_id=ids[0],trd_env=TrdEnv.REAL,refresh_cache=True)
 a=ok(ctx.accinfo_query(currency=Currency.USD,**args))
 p=ok(ctx.position_list_query(**args))
 d=dict(time=datetime.datetime.now(datetime.timezone.utc).isoformat(),usd=float(a.total_assets.iloc[0]),qty={s:float(p.loc[p.code=='US.'+s,'qty'].sum()) if len(p) else 0 for s in ['SOXX','GLD','SOXL']})
 file=os.path.expanduser('~/GNOT-'+datetime.datetime.now().strftime('%Y%m%d%H%M%S')+'.json')
 with os.fdopen(os.open(file,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w') as f:json.dump(d,f,allow_nan=False)
 print(file)
finally:ctx.close()
