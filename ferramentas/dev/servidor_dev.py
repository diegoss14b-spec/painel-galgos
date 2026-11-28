#!/usr/bin/env python3
"""Servidor local de desenvolvimento: serve arquivos estaticos e grava em disco
o que a pagina receptora envia por POST /save?name=... (somente 127.0.0.1)."""
import http.server
import json
import os
import re
import sys
import urllib.parse

ROOT = os.path.abspath(sys.argv[1])
OUT = os.path.abspath(sys.argv[2])
PORT = int(sys.argv[3]) if len(sys.argv) > 3 else 8765
MAX = 64 * 1024 * 1024


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        if url.path != "/save":
            self.send_error(404)
            return
        query = urllib.parse.parse_qs(url.query)
        raw = (query.get("name") or ["sem_nome"])[0]
        name = re.sub(r"[^A-Za-z0-9_.-]", "_", raw)[:150].lstrip(".") or "sem_nome"
        size = int(self.headers.get("Content-Length") or 0)
        if size > MAX:
            self.send_error(413)
            return
        body = self.rfile.read(size)
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name), "wb") as handle:
            handle.write(body)
        payload = json.dumps({"ok": True, "bytes": size, "name": name}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s\n" % (fmt % args))


if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
