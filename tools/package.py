"""Build the portable offline HTML and the full source distribution."""
import base64
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'design'
OUTPUT = ROOT / 'Простор.html'


def inline(path):
    kind = {'.woff2':'font/woff2', '.webp':'image/webp'}[path.suffix]
    return f'data:{kind};base64,' + base64.b64encode(path.read_bytes()).decode('ascii')


def stylesheet(match):
    css = (WEB / match[1]).read_text('utf-8')
    css = re.sub(r'url\(((?:fonts|art)/[^)]+)\)',lambda m:'url('+inline(WEB/m[1])+')',css)
    return '<style>\n'+css+'\n</style>'


def script(match):
    code = (WEB / match[1]).read_text('utf-8')
    return '<script>\n'+code.replace('</script>',r'<\/script>')+'\n</script>'


def build():
    html = (WEB/'index.html').read_text('utf-8')
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">',stylesheet,html)
    assets = {f'art/{p.name}':inline(p) for p in (WEB/'art').glob('*_*.webp')}
    html = html.replace('<script src="engine.js">','<script>window.prostorAssets='+json.dumps(assets)+'</script><script src="engine.js">')
    html = re.sub(r'<script src="([^"]+)"></script>',script,html)
    OUTPUT.write_text(html,encoding='utf-8')
    print(OUTPUT, OUTPUT.stat().st_size)


def package():
    files = [ROOT / n for n in ('README.md','requirements.txt','start.py','tools/serve.py',
             'tools/studio_check.py','tools/sync_check.py','tools/Ink.cs','tools/widget.py','tools/check.py',
             'tools/package.py','build/Ink.exe','build/Prostor-Widget.apk')]
    files.append(OUTPUT)
    for folder in (WEB, ROOT/'widget'):
        files.extend(p for p in folder.rglob('*') if p.is_file())
    target = ROOT/'build/Prostor.zip'
    tmp = target.with_suffix('.tmp.zip')
    with ZipFile(tmp,'w',compression=ZIP_DEFLATED) as a:
        for p in files:
            a.write(p,p.relative_to(ROOT).as_posix())
    with ZipFile(tmp) as a:
        assert not a.testzip()
        assert all(a.read(name)==(ROOT/name).read_bytes() for name in a.namelist())
    tmp.replace(target)
    print(target,target.stat().st_size)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    build()
    package()

