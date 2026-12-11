"""Ephemeral local HTTP static server for serving OpvangRadar NL dist/ during E2E tests."""

from __future__ import annotations

import functools
import http.server
import pathlib
import threading
from typing import Optional


class _QuietStaticHandler(http.server.SimpleHTTPRequestHandler):
    """Static file handler with explicit web-app MIME types and quiet logging."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".htm": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".webmanifest": "application/manifest+json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".ico": "image/x-icon",
        ".txt": "text/plain; charset=utf-8",
    }

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        """Suppress per-request stderr noise during automated E2E runs."""
        return

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class StaticDistServer:
    """Context manager serving a local directory on 127.0.0.1:<ephemeral-port>."""

    def __init__(self, dist_dir: str | pathlib.Path) -> None:
        self.dist_dir = pathlib.Path(dist_dir).resolve()
        self._server: Optional[http.server.ThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None
        self.base_url: str = ""

    def __enter__(self) -> "StaticDistServer":
        if not self.dist_dir.is_dir():
            raise FileNotFoundError(f"Static dist directory does not exist: {self.dist_dir}")

        handler = functools.partial(_QuietStaticHandler, directory=str(self.dist_dir))
        self._server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self._server.daemon_threads = True
        host, port = self._server.server_address
        self.base_url = f"http://{host}:{port}"

        self._thread = threading.Thread(
            target=self._server.serve_forever,
            name="opvangradar-e2e-static-server",
            daemon=True,
        )
        self._thread.start()
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None
