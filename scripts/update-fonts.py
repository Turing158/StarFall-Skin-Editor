"""Refresh the local Noto Sans SC UI subset after changing interface copy."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / 'public' / 'fonts'
text = ''.join(path.read_text() for path in (ROOT / 'src').rglob('*') if path.suffix in ('.ts', '.tsx'))
text += (ROOT / 'CHANGELOG.md').read_text()
characters = ''.join(sorted(set(re.findall(r'[^\x00-\x7f]', text))))
query = urllib.parse.urlencode({'family': 'Noto Sans SC:wght@400;600', 'text': characters, 'display': 'swap'})
request = urllib.request.Request('https://fonts.googleapis.com/css2?' + query, headers={'User-Agent': 'Mozilla/5.0'})
css = urllib.request.urlopen(request, timeout=30).read().decode()
urls = re.findall(r'src: url\(([^)]+)\)', css)
if len(urls) != 2:
    raise RuntimeError('Expected two font faces from Google Fonts')
OUTPUT.mkdir(parents=True, exist_ok=True)

def download(item):
    weight, url = item
    content = urllib.request.urlopen(url, timeout=30).read()
    (OUTPUT / f'NotoSansSC-UI-{weight}.ttf').write_bytes(content)
    print(f'Noto Sans SC {weight}: {len(content)} bytes')

with ThreadPoolExecutor(max_workers=2) as pool:
    list(pool.map(download, zip((400, 600), urls)))
