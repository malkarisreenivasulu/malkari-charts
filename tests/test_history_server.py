"""Read-only adapter regression checks; all records are synthetic."""
import importlib.util
import json
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from functools import partial
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from http.server import ThreadingHTTPServer

spec=importlib.util.spec_from_file_location('history_server',Path(__file__).resolve().parents[1]/'scripts/history_server.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.db=Path(self.temp.name)/'history.db'
        with closing(sqlite3.connect(self.db)) as db:
            db.execute('CREATE TABLE daily_price_history(symbol,trade_date,open,high,low,close,volume)')
            db.executemany('INSERT INTO daily_price_history VALUES(?,?,?,?,?,?,?)',[('RELIANCE','2026-05-05',100,105,99,103,1000),('RELIANCE','2026-05-06',103,106,102,104,None)])
            db.commit()
        self.before=self.db.read_bytes()
    def tearDown(self):
        self.assertEqual(self.db.read_bytes(),self.before);self.temp.cleanup()
    def test_mirror_date_bounds_and_no_volume_fabrication(self):
        result=m.history({'provider':'sqlite','symbol':'RELIANCE','interval':'day'},self.db)
        self.assertEqual(result['count'],2);self.assertFalse(result['synthetic']);self.assertEqual(result['mirrorLatestDate'],'2026-05-06');self.assertNotIn('volume',result['bars'][1]);self.assertNotIn(str(self.db),json.dumps(result))
        self.assertEqual(m.history({'from':'2026-05-06','to':'2026-05-06'},self.db)['count'],1)
    def test_invalid_queries(self):
        for query in [{'symbol':"RELIANCE' OR 1=1"},{'interval':'minute'},{'provider':'orders'},{'from':'2026-06-01','to':'2026-01-01'},{'from':'2020-01-01','to':'2026-01-01'},{'from':'no-date'}]:
            with self.subTest(query=query),self.assertRaises(m.HistoryError):m.history(query,self.db)
    def test_missing_database_not_created(self):
        path=Path(self.temp.name)/'absent.db'
        with self.assertRaises(m.HistoryError):m.history({},path)
        self.assertFalse(path.exists())
    def test_invalid_rows_and_order(self):
        good={'time':1,'open':100,'high':105,'low':99,'close':103,'volume':0}
        for patch in [{'time':True},{'close':float('nan')},{'volume':-1},{'high':102},{'open':0}]:
            with self.assertRaises(m.HistoryError):m.clean_rows([{**good,**patch}])
        with self.assertRaises(m.HistoryError):m.clean_rows([good,good])
    def test_kite_existing_session_adapter(self):
        from unittest.mock import Mock, patch
        from types import ModuleType
        import sys
        config=ModuleType('app.config');config.Settings=Mock(return_value=object())
        clientmod=ModuleType('app.core.kite_client');clientmod.OfflineKiteClient=type('Offline',(),{})
        client=Mock();client.get_historical_data.return_value=[{'date':m.datetime(2026,5,6,9,15,tzinfo=m.IST),'open':100,'high':105,'low':99,'close':103,'volume':10}];clientmod.build_kite_client=Mock(return_value=client)
        with patch.dict(sys.modules,{'app.config':config,'app.core.kite_client':clientmod}):
            result=m.kite_history(Path(self.temp.name),None,'RELIANCE','day',{'instrument':'123','from':'2026-05-06','to':'2026-05-06'})
            self.assertEqual(result[0]['time'],1778039100);self.assertEqual(client.get_historical_data.call_args.args[:2],('123','day'))
            client.get_historical_data.return_value=[{'date':m.datetime(2026,5,6),'open':100,'high':105,'low':99,'close':103}]
            with self.assertRaises(m.HistoryError):m.kite_history(Path(self.temp.name),None,'RELIANCE','day',{'instrument':'123'})
    def test_xts_existing_session_adapter(self):
        from unittest.mock import Mock, patch
        from types import ModuleType
        from contextlib import nullcontext
        import sys
        config=ModuleType('app.integrations.xts_jainam.config');config.load_xts_jainam_config=Mock(return_value=object())
        clientmod=ModuleType('app.integrations.xts_jainam.client');client=Mock();client.get_ohlc.return_value={'result':{'dataReponse':'1778039100|100|105|99|103|10|0'}};clientmod.XTSJainamClient=Mock(return_value=nullcontext(client))
        with patch.dict(sys.modules,{'app.integrations.xts_jainam.config':config,'app.integrations.xts_jainam.client':clientmod}),patch.dict(m.os.environ,{'MALKARI_XTS_MARKETDATA_TOKEN':'synthetic-test-session'}):
            result=m.xts_history(Path(self.temp.name),'RELIANCE','day',{'instrument':'456','from':'2026-05-06','to':'2026-05-06'})
            self.assertEqual(result[0]['volume'],10);self.assertEqual(client.get_ohlc.call_args.kwargs['exchange_segment'],1);self.assertEqual(client.get_ohlc.call_args.kwargs['compression_value'],86400)
            self.assertNotIn('synthetic-test-session',json.dumps(result))
    def test_http_readonly_and_sanitized_errors(self):
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(m.Handler,directory=self.temp.name));server.history_db=self.db;server.kubera_root=None
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();base=f'http://127.0.0.1:{server.server_port}'
        try:
            with urlopen(base+'/api/history?symbol=RELIANCE') as response:
                self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(json.load(response)['count'],2)
            with self.assertRaises(HTTPError) as caught:urlopen(Request(base+'/api/history',method='POST'))
            self.assertEqual(caught.exception.code,405);caught.exception.close()
            with self.assertRaises(HTTPError) as caught:urlopen(base+'/api/history?provider=kite')
            self.assertEqual(caught.exception.code,400);caught.exception.close()
            server.history_db=Path(self.temp.name) # provider filesystem errors are not echoed
            with self.assertRaises(HTTPError) as caught:urlopen(base+'/api/history')
            self.assertNotIn(self.temp.name,caught.exception.read().decode());caught.exception.close()
        finally:server.shutdown();thread.join();server.server_close()
if __name__=='__main__':unittest.main()
