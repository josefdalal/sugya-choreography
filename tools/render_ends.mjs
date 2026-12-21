// Render the finished board of every scene in every reading to a fixed image, for the atlas.
// The end state (balls in place, every trace and line) is what scenes are compared on.
//
// usage: (serve the repo on :8765) node tools/render_ends.mjs
//   PLAYWRIGHT=<path to playwright> CHROME=<path to chrome> URL=<page>  (optional)
// writes data/renders/<scene>/<reading>.jpg and data/renders/index.json
import { createRequire } from 'module';
import { mkdirSync, writeFileSync } from 'fs';

const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT || 'playwright');
const root = new URL('..', import.meta.url).pathname;
const PAGE = process.env.URL || 'http://localhost:8765/index.html';
const SIZE = 640;

const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto(PAGE);
await page.waitForFunction(() => window.__app && window.__app.board.scene);
const idx = await page.evaluate(async () => (await fetch('data/scenes/index.json')).json());
const out = [];
for (const e of idx) {
  mkdirSync(`${root}data/renders/${e.id}`, { recursive: true });
  for (const m of ['time', 'network', 'dispute']) {
    await page.evaluate(([s, m]) => { location.hash = `s=${s}&m=${m}`; }, [e.id, m]);
    await page.waitForFunction(([s, m]) => window.__app.board.scene?.id === s && window.__app.state.mode === m, [e.id, m]);
    const data = await page.evaluate((SIZE) => {
      const app = window.__app, b = app.board;
      app.seek(app.timeline.duration);
      b.draw(app.timeline.duration);
      const r = b.R * b.scale * 1.04;
      const c = document.createElement('canvas');
      c.width = c.height = SIZE;
      const g = c.getContext('2d');
      g.fillStyle = '#0b0b0a'; g.fillRect(0, 0, SIZE, SIZE);
      g.drawImage(b.canvas, b.cx - r, b.cy - r, 2 * r, 2 * r, 0, 0, SIZE, SIZE);
      return c.toDataURL('image/jpeg', 0.84);
    }, SIZE);
    writeFileSync(`${root}data/renders/${e.id}/${m}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  }
  out.push({ id: e.id, title: e.title, group: e.group || '' });
  process.stdout.write('.');
}
writeFileSync(`${root}data/renders/index.json`, JSON.stringify(out, null, 1));
console.log(`\n${out.length} scenes rendered`, errs.length ? errs : '');
await browser.close();
