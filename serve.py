"""Local server for Twin.

Pins MIME types (this PC's registry maps .js to text/plain, which breaks ES modules)
and turns caching off so edits show up on reload.

Usage:
  python serve.py [port]          -> http://localhost:5180 (this PC only)
  python serve.py [port] --lan    -> also reachable from your phone on the same Wi-Fi

Over plain http on the Wi-Fi address the phone treats Twin as an ordinary website:
no install, no camera, no offline. Use an https:// host (e.g. GitHub Pages) for that.
"""
import http.server
import socket
import sys
from pathlib import Path

ROOT = Path(__file__).parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT = int(args[0]) if args else 5180
BIND = '0.0.0.0' if '--lan' in sys.argv else '127.0.0.1'

TYPES = {
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
}


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TYPES}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, fmt, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 64
    daemon_threads = True


if __name__ == '__main__':
    srv = Server((BIND, PORT), Handler)
    print(f'Twin on http://localhost:{PORT}')
    if BIND == '0.0.0.0':
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(('10.255.255.255', 1))
            print(f'On your phone (same Wi-Fi): http://{s.getsockname()[0]}:{PORT}')
        except OSError:
            pass
    srv.serve_forever()
