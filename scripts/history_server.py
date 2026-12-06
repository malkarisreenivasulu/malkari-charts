#!/usr/bin/env python3
"""Loopback-only static demo + read-only India history adapter. No credentials in responses."""
from __future__ import annotations
import argparse
import json
import os
import re
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from functools import partial
from contextlib import closing
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT = Path(__file__).resolve().parent.parent
IST = timezone(timedelta(hours=5, minutes=30))
SYMBOLS = ('RELIANCE', 'HDFCBANK', 'INFY', 'TCS', 'SBIN')
INTERVALS = {'day', 'minute', '3minute', '5minute', '10minute', '15minute', '30minute', '60minute'}
class HistoryError(Exception): pass

def clean_bar(row):
    import math
    t = row['time']
    if isinstance(t, bool) or not isinstance(t, int) or not 0 <= t <= 8640000000000:
        raise HistoryError('Provider returned an invalid timestamp.')
    out = {'time': t}
    for key in ('open', 'high', 'low', 'close', 'volume'):
        if key not in row or row[key] is None:
            if key != 'volume': raise HistoryError('Incomplete OHLC data.')
            continue
        v = float(row[key])
        if not math.isfinite(v) or v < 0 or (key != 'volume' and v == 0):
            raise HistoryError('Provider returned invalid numeric data.')
        out[key] = v
    if out['low'] > min(out['open'], out['close']) or out['high'] < max(out['open'], out['close']) or out['low'] > out['high']:
        raise HistoryError('Provider returned invalid OHLC ranges.')
    return out

def clean_rows(rows):
    out = [clean_bar(r) for r in rows]
    if len(out) > 10000 or any(a['time'] >= b['time'] for a, b in zip(out, out[1:])):
        raise HistoryError('History must contain at most 10000 unique ordered candles.')
    return out

def query_dates(params, end_default=None):
    end = params.get('to') or end_default or datetime.now(IST).date().isoformat()
    try:
        last = datetime.strptime(end, '%Y-%m-%d').date()
        first = datetime.strptime(params.get('from') or (last - timedelta(days=90)).isoformat(), '%Y-%m-%d').date()
    except (ValueError, TypeError): raise HistoryError('Use YYYY-MM-DD dates.')
    if first > last or (last-first).days > 730:
        raise HistoryError('Use an ordered date range of at most 730 days.')
    return first, last

def read_sqlite(path, symbol, params):
    if not path or not Path(path).is_file(): raise HistoryError('Read-only local history mirror is not configured.')
    # Never initialize/migrate/write the existing trading database.
    with closing(sqlite3.connect(Path(path).resolve().as_uri() + '?mode=ro', uri=True, timeout=5)) as db:
        latest = db.execute('SELECT max(trade_date) FROM daily_price_history WHERE symbol=?', (symbol,)).fetchone()[0]
        if not latest: return [], None
        first, last = query_dates(params, latest)
        raw = db.execute('SELECT trade_date, open, high, low, close, volume FROM daily_price_history WHERE symbol=? AND trade_date BETWEEN ? AND ? ORDER BY trade_date LIMIT 10001', (symbol,first.isoformat(),last.isoformat())).fetchall()
    rows = [dict(time=int(datetime.fromisoformat(r[0]).replace(hour=9,minute=15,tzinfo=IST).timestamp()), open=r[1],high=r[2],low=r[3],close=r[4],volume=r[5]) for r in raw]
    return clean_rows(rows), latest

def kite_history(kubera_root, db_path, symbol, interval, params):
    if not kubera_root: raise HistoryError('Kite requires the configured local KuberaOS environment.')
    sys.path.insert(0, str(kubera_root)) if str(kubera_root) not in sys.path else None
    from app.config import Settings
    from app.core.kite_client import build_kite_client, OfflineKiteClient
    settings = Settings(_env_file=str(Path(kubera_root)/'.env'))
    client = build_kite_client(settings)
    if isinstance(client, OfflineKiteClient): raise HistoryError('Kite is offline or not configured. No login/token refresh is performed here.')
    token = params.get('instrument')
    if not token and db_path and Path(db_path).is_file():
        with closing(sqlite3.connect(Path(db_path).resolve().as_uri()+'?mode=ro',uri=True)) as db:
            row = db.execute('SELECT instrument_token FROM local_symbol_references WHERE symbol=?',(symbol,)).fetchone()
        token = row[0] if row else None
    if not token or not str(token).isdigit() or int(token)<=0: raise HistoryError('Provide a current Kite instrument token or local symbol reference.')
    if interval!='day' and not params.get('from'):
        params={**params,'from':(datetime.now(IST).date()-timedelta(days=7)).isoformat()}
    first,last = query_dates(params)
    if interval != 'day' and (last-first).days>30: raise HistoryError('Intraday requests are limited to 30 days per call.')
    rows = client.get_historical_data(str(token),interval,datetime.combine(first,datetime.min.time(),IST),datetime.combine(last,datetime.max.time(),IST))
    out=[]
    for row in rows:
        date=row.get('date')
        if isinstance(date,str): date=datetime.fromisoformat(date)
        if not isinstance(date,datetime) or date.utcoffset() is None: raise HistoryError('Kite timestamps require an explicit timezone.')
        out.append(dict(time=int(date.timestamp()),**{k:row[k] for k in ('open','high','low','close','volume') if k in row}))
    return clean_rows(out)

def xts_history(kubera_root, symbol, interval, params):
    if not kubera_root: raise HistoryError('XTS requires the configured local KuberaOS environment.')
    sys.path.insert(0,str(kubera_root)) if str(kubera_root) not in sys.path else None
    from app.integrations.xts_jainam.config import load_xts_jainam_config
    from app.integrations.xts_jainam.client import XTSJainamClient
    config=load_xts_jainam_config(Path(kubera_root)/'.env')
    token=os.environ.get('MALKARI_XTS_MARKETDATA_TOKEN') or os.environ.get('XTS_JAINAM_MARKETDATA_TOKEN')
    instrument=params.get('instrument','')
    if not token: raise HistoryError('Provide an existing XTS marketdata token in the server environment. No session login/rotation is performed.')
    if not instrument.isdigit() or int(instrument)<=0: raise HistoryError('Provide the current XTS exchange instrument ID for the selected NSE equity.')
    if interval!='day' and not params.get('from'):
        params={**params,'from':(datetime.now(IST).date()-timedelta(days=7)).isoformat()}
    first,last=query_dates(params)
    if interval != 'day' and (last-first).days>30: raise HistoryError('Intraday requests are limited to 30 days per call.')
    compression={'day':86400,'minute':60,'3minute':180,'5minute':300,'10minute':600,'15minute':900,'30minute':1800,'60minute':3600}[interval]
    with XTSJainamClient(config) as client:
        result=client.get_ohlc(token,exchange_segment=1,exchange_instrument_id=int(instrument),start_time=datetime.combine(first,datetime.min.time()).strftime('%b %d %Y %H%M%S'),end_time=datetime.combine(last,datetime.max.time()).strftime('%b %d %Y %H%M%S'),compression_value=compression)
    text=result.get('result',{}).get('dataReponse')
    if not isinstance(text,str) or len(text)>2000000: raise HistoryError('XTS returned an unsupported OHLC format.')
    rows=[]
    for record in text.rstrip(',').split(',') if text.strip() else []:
        values=record.split('|')
        if len(values)<6: raise HistoryError('XTS returned malformed OHLC data.')
        rows.append(dict(time=int(values[0]),open=values[1],high=values[2],low=values[3],close=values[4],volume=values[5]))
    return clean_rows(rows)

def history(params, db_path=None, kubera_root=None):
    provider=params.get('provider','sqlite');symbol=params.get('symbol','RELIANCE');interval=params.get('interval','day')
    if symbol not in SYMBOLS or interval not in INTERVALS: raise HistoryError('Unsupported NSE equity or interval.')
    if provider=='sqlite':
        if interval!='day': raise HistoryError('The local mirror contains daily history only.')
        rows,latest=read_sqlite(db_path,symbol,params)
    elif provider=='kite': rows=kite_history(kubera_root,db_path,symbol,interval,params);latest=None
    elif provider=='xts': rows=xts_history(kubera_root,symbol,interval,params);latest=None
    else: raise HistoryError('Unsupported history provider.')
    return {'provider':provider,'symbol':symbol,'interval':interval,'timezone':'Asia/Kolkata','synthetic':False,'bars':rows,'mirrorLatestDate':latest,'count':len(rows),'first':rows[0]['time'] if rows else None,'last':rows[-1]['time'] if rows else None,'note':'Historical OHLCV only; no trade-level flow, depth, adjustment or current-price guarantee.'}

class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def do_GET(self):
        parsed=urlparse(self.path)
        if parsed.path!='/api/history': return super().do_GET()
        try:
            params={k:v[0] for k,v in parse_qs(parsed.query).items()}
            data=history(params,self.server.history_db,self.server.kubera_root);status=200
        except HistoryError as exc: data={'error':str(exc)};status=400
        except Exception: data={'error':'History read failed. Check local provider configuration, token validity, entitlement and identifier mapping. Provider details are not exposed.'};status=503
        payload=json.dumps(data).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
    def do_POST(self): self.send_error(405,'Read-only history service')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--port',type=int,default=4176);parser.add_argument('--history-db',default=os.environ.get('MALKARI_HISTORY_DB'));parser.add_argument('--kubera-root',default=os.environ.get('MALKARI_KUBERA_ROOT'));args=parser.parse_args()
    if not (ROOT/'site-dist/index.html').is_file(): raise SystemExit('Run npm run site first.')
    root=Path(args.kubera_root).expanduser().resolve() if args.kubera_root else None
    db=args.history_db or (str(root/'data/kuberaos.db') if root else None)
    server=ThreadingHTTPServer(('127.0.0.1',args.port),partial(Handler,directory=str(ROOT/'site-dist')));server.history_db=db;server.kubera_root=root
    print(f'India integration lab: http://127.0.0.1:{args.port}/integration.html (read-only)',flush=True)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()
