"""Start only on loopback by default. Pass --lan to share on a trusted network."""
import sys
import webbrowser
from tools.serve import server

if __name__ == '__main__':
    with server(8765, '--lan' in sys.argv) as app:
        local = 'http://localhost:8765/index.html'
        print('Простор', local, flush=True)
        if '--lan' in sys.argv:
            print('Адрес в локальной сети',app.base,flush=True)
        webbrowser.open(local)
        try:
            app.serve_forever()
        except KeyboardInterrupt:
            pass
