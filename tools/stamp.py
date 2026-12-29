"""
Cache busting for GitHub Pages: browsers keep ES modules for a while, so a returning visitor can
run new data against old code. This writes an import map into every page that maps each module to
itself with ?v=<content hash>, and stamps the page's entry script and its own stylesheets the same
way (a new page over a stylesheet the phone still held looked broken). Run before a push.

usage: python3 tools/stamp.py
"""
import hashlib
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent
ver = {p.relative_to(root).as_posix(): hashlib.sha1(p.read_bytes()).hexdigest()[:8]
       for p in sorted((root / "src").rglob("*.js"))}
css = {p.relative_to(root).as_posix(): hashlib.sha1(p.read_bytes()).hexdigest()[:8]
       for p in (root / "css").glob("*.css")}
imap = {"imports": {f"./{k}": f"./{k}?v={v}" for k, v in ver.items()}}
block = ('<!-- stamp:begin (tools/stamp.py) -->\n<script type="importmap">' + json.dumps(imap, separators=(",", ":"))
         + '</script>\n<!-- stamp:end -->')
for page in sorted(root.glob("*.html")):
    s = page.read_text("utf-8")
    if "<!-- stamp:begin" in s:
        s = re.sub(r"<!-- stamp:begin.*?<!-- stamp:end -->", lambda m: block, s, flags=re.S)
    else:
        s = s.replace("</head>", block + "\n</head>", 1)
    s = re.sub(r'(<script type="module" src=")(src/[^"?]+\.js)(\?v=[0-9a-f]+)?(")',
               lambda m: f'{m.group(1)}{m.group(2)}?v={ver.get(m.group(2), "0")}{m.group(4)}', s)
    s = re.sub(r'(<link rel="stylesheet" href=")(css/[^"?]+\.css)(\?v=[0-9a-f]+)?(")',
               lambda m: f'{m.group(1)}{m.group(2)}?v={css[m.group(2)]}{m.group(4)}', s)
    page.write_text(s, "utf-8")
    print(page.name)
