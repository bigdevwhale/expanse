"""Local Prostor companion. Run python tools/serve.py [--lan] [--port 8765]."""
import argparse
import base64
import io
import ipaddress
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'design'
LOCK = threading.Lock()
SESSIONS = {}
LIMIT = 48 * 1024 * 1024


def data_image(data, fmt='png'):
    return f'data:image/{fmt};base64,' + base64.b64encode(data).decode('ascii')


def pdf_pages(raw):
    import pymupdf
    pages = []
    with pymupdf.open(stream=raw, filetype='pdf') as pdf:
        if not 1 <= len(pdf) <= 40 or pdf.needs_pass:
            raise ValueError('Нужен PDF без пароля объёмом от 1 до 40 страниц')
        for page in pdf:
            scale = min(2, 1600 / max(page.rect.width, page.rect.height))
            pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
            pages.append(dict(w=pix.width, h=pix.height, src=data_image(pix.tobytes('jpeg', jpg_quality=90), 'jpeg')))
    return pages


def compile_ink():
    base = Path(os.environ['WINDIR']) / 'Microsoft.NET'
    fw = base / 'Framework64/v4.0.30319'
    gac = base / 'assembly/GAC_MSIL'
    kit = Path(os.environ['ProgramFiles(x86)']) / 'Windows Kits/10/UnionMetadata'
    refs = [fw / 'System.Runtime.WindowsRuntime.dll', sorted(kit.glob('10.*/Windows.winmd'))[-1]]
    for name in ['System.Runtime', 'System.Runtime.InteropServices.WindowsRuntime', 'System.Collections']:
        refs += list((gac / name).glob('*/*.dll'))
    (ROOT / 'build').mkdir(exist_ok=True)
    subprocess.run([fw / 'csc.exe', '/nologo', r'/out:build\Ink.exe', '/r:System.Web.Extensions.dll',
                    *['/r:' + str(p) for p in refs], r'tools\Ink.cs'], cwd=ROOT, check=True)


def recognize(data):
    exe = ROOT / 'build/Ink.exe'
    if os.name != 'nt':
        raise ValueError('Для рукописи нужен сервер на Windows')
    if not exe.exists():
        compile_ink()
    if len(data) > 1024 * 1024:
        raise ValueError('Выделите меньше штрихов')
    result = subprocess.run([exe], input=data, capture_output=True, timeout=15, check=True)
    return dict(text=result.stdout.decode('utf-8-sig').strip())


def address():
    try:
        hosts = socket.gethostbyname_ex(socket.gethostname())[2]
        return next(ip for ip in hosts if ipaddress.ip_address(ip).is_private and not ip.startswith(('127.', '169.254.')))
    except (OSError, StopIteration):
        return '127.0.0.1'


def weight(value):
    return len(value) if isinstance(value, (str, list)) else 8


class Session:
    """One shared board. Every field remembers the step it changed at, so each
    participant receives only what changed since their own step."""

    def __init__(self, board):
        self.seq = 1
        self.keys = {k: secrets.token_urlsafe(24) for k in ('view', 'edit', 'owner')}
        self.about = {k: (board[k], 1) for k in ('title', 'place')}
        self.items = {}   # id -> dict(born, fields={name: (value, step)}, gone={name: step})
        self.removed = {}
        self.ordered = 1
        self.size = 0
        self.peers = {}
        self.change(dict(set=[dict(id=i['id'], set=i) for i in board['items']]))

    def change(self, patch):
        """Check the whole patch first, a broken one must not leave half of itself."""
        sets = [(str(p['id']), dict(p.get('set', {})), [str(k) for k in p.get('drop', [])]) for p in patch.get('set', [])]
        dead = [str(i) for i in patch.get('del', [])]
        order = [str(i) for i in patch['order']] if 'order' in patch else None
        about = {k: str(patch[k]) for k in ('title', 'place') if k in patch}
        grow = sum(weight(v) for _, fields, _ in sets for v in fields.values())
        if self.size + grow > 2 * LIMIT or len(self.items) + len(sets) > 60000:
            raise ValueError('Доска слишком большая для обмена')
        n = self.seq
        for key in dead:
            old = self.items.pop(key, None)
            if old:
                self.size -= sum(weight(v) for v, _ in old['fields'].values())
                self.removed[key] = n
        for key, fields, drop in sets:
            item = self.items.get(key)
            if not item:
                item = self.items[key] = dict(born=n, fields={}, gone={})
                self.removed.pop(key, None)
            for name, value in fields.items():
                if name in item['fields']:
                    self.size -= weight(item['fields'][name][0])
                self.size += weight(value)
                item['fields'][name] = (value, n)
                item['gone'].pop(name, None)
            for name in drop:
                if name in item['fields']:
                    self.size -= weight(item['fields'].pop(name)[0])
                    item['gone'][name] = n
        if order is not None:
            known = dict.fromkeys(i for i in order if i in self.items)
            self.items = {k: self.items[k] for k in [*known, *(k for k in self.items if k not in known)]}
            self.ordered = n
        for name, value in about.items():
            self.about[name] = (value, n)

    def since(self, step):
        sets = []
        for key, item in self.items.items():
            fresh = item['born'] > step
            fields = {k: v for k, (v, at) in item['fields'].items() if fresh or at > step}
            drop = [] if fresh else [k for k, at in item['gone'].items() if at > step]
            if fields or drop:
                sets.append(dict(id=key, set=fields, drop=drop, new=fresh))
        out = dict(set=sets)
        out['del'] = [k for k, at in self.removed.items() if at > step]
        if self.ordered > step:
            out['order'] = list(self.items)
        out.update({k: v for k, (v, at) in self.about.items() if at > step})
        return out

    def meet(self, who, spot):
        """Pointer positions live for a few seconds and never touch the board."""
        now = time.monotonic()
        self.peers = {k: p for k, p in self.peers.items() if now - p['at'] < 5}
        key = str(who)[:24]
        if key and (key in self.peers or len(self.peers) < 24):
            self.peers[key] = dict(at=now, x=float(spot['x']), y=float(spot['y']), name=str(spot.get('name', ''))[:24])
        return [dict(id=k, x=p['x'], y=p['y'], name=p['name']) for k, p in self.peers.items() if k != key]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, *args):
        pass

    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def guess_type(self, path):
        if path.endswith('.js'):
            return 'application/javascript'
        if path.endswith('.webmanifest'):
            return 'application/manifest+json'
        return super().guess_type(path)

    def reply(self, body, status=200):
        raw = (json.dumps(body, ensure_ascii=False) if status == 200 else body).encode()
        self.send_response(status)
        self.send_header('Content-Type', ('application/json' if status == 200 else 'text/plain') + '; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if urlsplit(self.path).path.startswith('/api/'):
            self.api(False)
        else:
            super().do_GET()

    def do_POST(self):
        self.api(True)

    def api(self, post):
        path = urlsplit(self.path)
        op = path.path.removeprefix('/api/')
        host = self.headers.get('Host', '')
        local = ipaddress.ip_address(self.client_address[0]).is_loopback
        if self.headers.get('X-Prostor') != '1' or host.split(':')[0] not in self.server.hosts:
            return self.reply('Откройте приложение по адресу сервера', 403)
        if self.headers.get('Origin', 'http://' + host) != 'http://' + host:
            return self.reply('Другой источник', 403)
        if op not in ('sync', 'here', 'info') and not local:
            return self.reply('Эта команда доступна на компьютере с сервером', 403)
        try:
            n = int(self.headers.get('Content-Length', 0))
            if not 0 <= n <= LIMIT:
                return self.reply('Слишком большая доска или файл', 413)
            data = self.rfile.read(n)
            if op == 'info':
                return self.reply(dict(url=self.server.base, local=local))
            if op == 'pdf' and post:
                return self.reply(pdf_pages(data))
            if op == 'ink' and post:
                return self.reply(recognize(data))
            if op == 'qr' and post:
                import qrcode
                out = io.BytesIO()
                qrcode.make(data.decode()).save(out, format='PNG')
                return self.reply(dict(src=data_image(out.getvalue())))
            if op == 'create' and post:
                session = Session(json.loads(data))
                with LOCK:
                    for key in session.keys.values():
                        SESSIONS[key] = session
                return self.reply(dict(session.keys, seq=session.seq))
            token = self.headers.get('X-Session', '')
            with LOCK:
                s = SESSIONS.get(token)
                if not s:
                    return self.reply('Ссылка отключена или сервер перезапущен', 404)
                readonly = token == s.keys['view']
                if op == 'stop' and post and token == s.keys['owner']:
                    for key in s.keys.values():
                        SESSIONS.pop(key, None)
                    return self.reply({})
                if op == 'here' and post:
                    spot = json.loads(data)
                    return self.reply(dict(peers=s.meet(spot['id'], spot)))
                if op != 'sync' or (post and readonly):
                    return self.reply('Только просмотр', 403)
                if post:
                    patch = json.loads(data)
                    if patch['seq'] == s.seq:
                        s.seq += 1
                        s.change(patch)
                        return self.reply(dict(seq=s.seq, saved=True))
                    step = int(patch['seq'])
                else:
                    step = int(parse_qs(path.query).get('seq', ['0'])[0])
                response = dict(seq=s.seq, readonly=readonly)
                if step != s.seq:
                    response['patch'] = s.since(step)
            return self.reply(response)
        except (ValueError, KeyError, TypeError, ImportError, AttributeError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
            self.reply(str(exc)[:180], 400)


class AppServer(ThreadingHTTPServer):
    request_queue_size = 64
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # a closed tab is not an error
            super().handle_error(request, client_address)


def server(port, lan=False, ip=None):
    host = (ip or address()) if lan else '127.0.0.1'
    srv = AppServer(('0.0.0.0' if lan else '127.0.0.1', port), Handler)
    srv.hosts = {host, 'localhost', '127.0.0.1'}
    srv.base = f'http://{host}:{srv.server_port}/index.html'
    return srv


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--lan', action='store_true', help='Allow a trusted local network to connect')
    args.add_argument('--ip', help='Local network IPv4 shown in QR codes')
    args.add_argument('--port', type=int, default=8765)
    opts = args.parse_args()
    with server(opts.port, opts.lan, opts.ip) as srv:
        print(f'http://localhost:{srv.server_port}/index.html', flush=True)
        if opts.lan:
            print('LAN', srv.base, flush=True)
        srv.serve_forever()

