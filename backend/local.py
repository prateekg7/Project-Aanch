"""Local persistent server and background worker. Run with python3 -m backend.local."""
from urllib.parse import parse_qsl, urlsplit
import argparse
import json
import os
import secrets
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from .api import handler
from .areas import live_enabled
from .service import list_areas, store, transaction


def maintain(area):
    from .domain import apply
    def run(state, now):
        def internal(path, **body):
            return apply(state, '/internal/'+path, body, 'SYSTEM','system',now)
        internal('sweep')
        for cid, cell in list(state['cells'].items()):
            if cell['status'] == 'WATCHLIST' and not state['meta'].get('live'):
                internal('promote',cell_id=cid)
        for event in list(state['outbox'].values()):
            if event.get('processed_at') is not None:
                continue
            if event['type'] == 'RECOVERY':
                args = {'event_id':event['id']}
                internal('expire',**args)
                if not internal('standby',**args)['matched']:
                    internal('reserve',**args)
            event['processed_at'] = now
    transaction(area,run)


def work(stop):
    while not stop.wait(1):
        try:
            initialized = store().initialized_areas()
        except Exception as error:
            print(json.dumps({'event':'local_registry_retry','type':type(error).__name__}),flush=True)
            continue
        for area in list_areas():
            try:
                if area['id'] in initialized:
                    maintain(area['id'])
            except Exception as error:
                print(json.dumps({'event':'local_job_retry','type':type(error).__name__}),flush=True)


class Server(BaseHTTPRequestHandler):
    def dispatch(self):
        size = int(self.headers.get('Content-Length','0'))
        if size < 0 or size > 65536:
            self.send_error(413)
            return
        event = {'rawPath':self.path.split('?',1)[0],
                 'requestContext':{'http':{'method':self.command,'sourceIp':self.client_address[0]}},
                 'queryStringParameters':dict(parse_qsl(urlsplit(self.path).query)),
                 'headers':dict(self.headers), 'body':self.rfile.read(size)}
        reply = handler(event,None)
        payload = reply['body'].encode()
        self.send_response(reply['statusCode'])
        for name,value in reply['headers'].items():
            self.send_header(name,value)
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = dispatch

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8000)
    args = parser.parse_args()
    if os.environ.get('TABLE_NAME'):
        parser.error('Unset TABLE_NAME for the local SQLite server.')
    from .air_key import openaq_key
    os.environ['OPENAQ_API_KEY']=openaq_key()
    os.environ.setdefault('ENABLE_DEMO_AUTH','true')
    if live_enabled():
        os.environ.setdefault('LOCAL_DB', '.local/operations.sqlite3')
    # Local reporter identity stays stable across restarts without recording source IPs.
    path = store().path.with_suffix('.salt')
    if not path.exists():
        try:
            fd=os.open(path,os.O_WRONLY | os.O_CREAT | os.O_EXCL,0o600)
            with os.fdopen(fd,'w') as secret:
                secret.write(secrets.token_hex(32))
        except FileExistsError:
            pass
    os.environ.setdefault('PIN_SALT',path.read_text())
    stop = threading.Event()
    with ThreadingHTTPServer(('127.0.0.1',args.port),Server) as server:
        threading.Thread(target=work,args=(stop,),daemon=True).start()
        print(f'Project Aanch API listening at http://127.0.0.1:{args.port}',flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            stop.set()


if __name__ == '__main__':
    main()
