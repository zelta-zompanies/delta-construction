"""Preview the local pages with the same clean URLs as the production site."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Preview(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        target = Path(super().translate_path(path))
        if not target.suffix and not target.exists() and target.with_suffix('.html').is_file():
            return str(target.with_suffix('.html'))
        return str(target)


if __name__ == '__main__':
    from functools import partial
    import webbrowser

    root = Path(__file__).resolve().parent.parent
    with ThreadingHTTPServer(('127.0.0.1', 8000), partial(Preview, directory=str(root))) as server:
        webbrowser.open('http://127.0.0.1:8000/')
        server.serve_forever()
