// Build dist/index.html: one self-contained file (JS, CSS and scenes inlined).
// Usage: node tools/build_single.mjs   (needs esbuild: npx -y esbuild is used)
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { execSync } from 'child_process';
const root = new URL('..', import.meta.url).pathname;
const js = execSync(`npx -y esbuild@0.24.0 ${root}src/main.js --bundle --format=esm --target=es2022`, { encoding: 'utf8' });
const css = readFileSync(root + 'css/app.css', 'utf8');
const idx = JSON.parse(readFileSync(root + 'data/scenes/index.json', 'utf8'));
const decisions = readFileSync(root + 'data/decisions.json', 'utf8');
const scenes = idx.map((e) => JSON.parse(readFileSync(root + 'data/scenes/' + e.file, 'utf8')));
let html = readFileSync(root + 'index.html', 'utf8');
html = html.replace('<link rel="stylesheet" href="css/app.css">', () => `<style>\n${css}\n</style>`);
// the single file holds the scene board only: no links to the entity and atlas pages
html = html.replace(/<link rel="stylesheet" href="css\/views.css">\n?/, '').replace(/<nav class="views">.*?<\/nav>\n?/, '');
html = html.replace(/<!-- stamp:begin[\s\S]*?<!-- stamp:end -->\n?/, '');
html = html.replace(/<script type="module" src="src\/main\.js(\?v=[0-9a-f]+)?"><\/script>/, () =>
  `<script>window.__DECISIONS__ = ${decisions.replace(/</g, '\\u003c')}; window.__INDEX__ = ${JSON.stringify(idx).replace(/</g, '\\u003c')}; window.__SCENES__ = ${JSON.stringify(scenes).replace(/</g, '\\u003c')};</script>\n<script type="module">\n${js.replace(/<\/script/g, '<\\/script')}\n</script>`);
mkdirSync(root + 'dist', { recursive: true });
writeFileSync(root + 'dist/index.html', html);
console.log('dist/index.html', html.length, 'bytes');
