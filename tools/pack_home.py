"""Packs the site into one page that opens with a double-click. Usage: pack_home.py <site folder> <output.html>"""
import json, os, re, sys
site, out = sys.argv[1:]
read = lambda f: open(f'{site}/{f}', encoding='utf-8').read()
html = read('index.html')
html = re.sub(r'<meta name="claude:[^>]*>\n?', '', html)
html = re.sub(r'<claude-[a-z]+></claude-[a-z]+>', '', html)
parts = ['<script>window.LAB_HOME = true</script>']
for f in ('sim.js', 'import.js', 'hills.js', 'lang.js', 'view.js', 'app.js'):
    code = read(f)
    assert '</script' not in code.lower() and '<!--' not in code, f
    parts.append(f'<script id="own:{f}">{code}</script>')
for c in ('london', 'paris', 'newyork'):
    data = json.dumps(json.loads(read(f'data/{c}.json')), ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    parts.insert(1, f'<script type="application/json" id="own:data/{c}.json">{data}</script>')
for f in sorted(os.listdir(f'{site}/lang')):
    data = json.dumps(json.loads(read(f'lang/{f}')), ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    parts.insert(1, f'<script type="application/json" id="own:lang/{f}">{data}</script>')
tags = '<script src="sim.js"></script><script src="import.js"></script><script src="hills.js"></script><script src="lang.js"></script><script src="view.js"></script><script src="app.js"></script>'
assert html.count(tags) == 1
html = html.replace(tags, '\n'.join(parts))
open(out, 'w', encoding='utf-8', newline='\n').write(html)
print(out, len(html))
