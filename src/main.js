import { Board } from './board.js';
import { Sound } from './audio.js';
import { PathEditor } from './editor.js';
import { compile, beatAt, TEMPLATES, DEFAULT_GRAMMAR, resolveMotion } from './motion.js';
import { layout, MODES } from './layout.js';
import { renderLegend, markLegend } from './legend.js';
import { computeSizes, applyEdits, prepare, ROLE_LABELS, ERA_LABELS, SIZE_MODES, STANCE_LABELS } from './scene.js';

const $ = (s) => document.querySelector(s);
const STORE = 'sugya-choreography:v2';
// v1 used our own role coding; keep its drawn paths and size settings, drop the rest.
function loadStore() {
  try {
    const v2 = localStorage.getItem(STORE);
    if (v2) return JSON.parse(v2);
    const v1 = JSON.parse(localStorage.getItem('sugya-choreography:v1') || '{}');
    return { paths: v1.paths || [], ...(v1.sizeCfg ? { sizeCfg: v1.sizeCfg } : {}) };
  } catch { return {}; }
}

const state = Object.assign({
  sizeCfg: { mode: 'era', minD: 44, maxD: 96, manual: {} },
  grammar: { ...DEFAULT_GRAMMAR },
  paths: [],
  edits: {},
  hidden: {},
  mode: 'time',
  returnHome: true,
  rake: false,
}, loadStore());
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch {} };

let index = [];
let decisions = null;
const cache = {};
let base, scene, timeline, radii, visible;
let t = 0, playing = false, speed = 1, lastFrame = null, openBeat = null;

const board = new Board($('#board'));
const sound = new Sound();
let firedBeat = null;
const editor = new PathEditor(board, () => {});
board.overlay = (ctx, S, b) => editor.draw(ctx, S, b);

// ---------- loading
// The index is small; a scene file is fetched only when it is chosen, then kept.
// Recordings of every segment (data/audio, made with tools/voices.html), if there are any.
let audioIndex = null;
async function loadAudio() {
  try { audioIndex = window.__AUDIO__ || await (await fetch('data/audio/index.json')).json(); } catch { audioIndex = null; }
}
function withAudio(sc) {
  const d = audioIndex?.durations || {};
  for (const sg of sc.segments || []) if (d[sg.id]) sg.audio = { src: `data/audio/${sg.id}.mp3`, dur: d[sg.id] };
  return sc;
}
async function loadIndex() {
  if (window.__INDEX__) {
    for (const s of window.__SCENES__) cache[s.id] = withAudio(prepare(s));
    return window.__INDEX__;
  }
  return (await fetch('data/scenes/index.json')).json();
}
async function getScene(id) {
  const e = index.find((x) => x.id === id) || index[0];
  return (cache[e.id] ||= withAudio(prepare(await (await fetch('data/scenes/' + e.file)).json())));
}
// #s=<scene>&m=<reading>: a view can be linked to (the atlas and the entity page do)
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  return { s: h.get('s'), m: h.get('m') };
}
function writeHash() {
  history.replaceState(null, '', `#s=${encodeURIComponent(base.id)}&m=${state.mode}`);
}

// Local edits and hidden voices belong to the scene format they were made on. Edits made on an
// older format name voices and beats that may no longer exist, so they are kept aside
// (state.legacy) and not applied: preserved, not deleted.
function migrateLocal() {
  state.formats ||= {};
  const id = base.id, fmt = base.format || 'scene@2';
  if (state.formats[id] === fmt) return;
  if (state.edits[id] || state.hidden[id]) {
    (state.legacy ||= {})[id] = { format: state.formats[id] || 'scene@2', edits: state.edits[id], hidden: state.hidden[id], movedAt: new Date().toISOString() };
    delete state.edits[id]; delete state.hidden[id];
  }
  state.formats[id] = fmt;
  save();
}

function rebuild(keepTime = true) {
  migrateLocal();
  scene = applyEdits(base, state.edits[base.id] || {});
  const hidden = state.hidden[base.id] || {};
  visible = Object.fromEntries(scene.voices.map((v) => [v.id, !hidden[v.id]]));
  radii = computeSizes(scene, state.sizeCfg);
  const lay = layout(scene, state.mode, radii);
  timeline = compile(scene, { grammar: state.grammar, paths: state.paths, radii, homes: lay.homes, parks: lay.parks, visible, returnHome: state.returnHome, rake: state.rake });
  board.layoutInfo = lay;
  renderMode();
  board.visible = visible;
  sound.setScene(scene);
  board.setScene(scene, timeline, radii);
  board.resize();
  if (!keepTime) t = 0;
  t = Math.min(t, timeline.duration);
  board.rebuildTrails(t);
  renderBeats(); renderVoices(); renderGrammar(); renderPaths(); renderKey();
}

async function selectScene(id) {
  base = await getScene(id);
  $('#scene-select').value = base.id;
  $('#scene-credit').textContent = base.source?.credit || '';
  const L = base.links || {};
  $('#scene-links').innerHTML = L.sugya ? `עמוד ווקסמן: <a href="${esc(L.sugya)}" target="_blank" rel="noopener">הסוגיה</a>${(L.dafs || []).map((u) => ` · <a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.split('/').pop())}</a>`).join('')}` : '';
  rebuild(false);
  writeHash();
}

// ---------- beats tab
const voiceName = (id) => scene.voices.find((v) => v.id === id)?.name_he || id;
const roleLabel = (r) => ROLE_LABELS[r] || r;
const motionLabel = (m) => m.startsWith('path:')
  ? 'מסלול: ' + (state.paths.find((p) => p.id === m.slice(5))?.name || '?')
  : TEMPLATES[m] || m;

const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function opts(list, cur) {
  return list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('');
}

function renderBeats() {
  const ol = $('#beat-list');
  const voiceOpts = scene.voices.map((v) => [v.id, v.name_he]);
  const roleOpts = Object.keys(ROLE_LABELS).map((r) => [r, `${ROLE_LABELS[r]} (${r})`]);
  const motionOpts = [['', 'לפי הדקדוק'], ...Object.entries(TEMPLATES), ...state.paths.map((p) => ['path:' + p.id, 'מסלול: ' + p.name])];
  ol.innerHTML = '';
  scene.beats.forEach((b) => {
    const li = document.createElement('li');
    li.dataset.id = b.id;
    if (openBeat === b.id) li.classList.add('open');
    const tl = timeline.beats.find((x) => x.beat.id === b.id);
    const to = (b.to || []).map(voiceName).join(', ');
    li.innerHTML = `
      <div class="who ${b.coding === 'manual' ? 'manual' : ''}">${voiceName(b.speaker)}${to ? ' ← ' + to : ''}</div>
      <div class="role">${roleLabel(b.role)}${b.stance ? ' · ' + (STANCE_LABELS[b.stance] || b.stance) : ''} · ${motionLabel(b.motion || resolveMotion(b.role, state.grammar))}${tl ? '' : ' · מוסתר'}</div>
      <div class="gloss">${esc(b.cue || b.gloss || b.text.slice(0, 70))}</div>
      ${b.about ? `<div class="about">${esc(b.about)}</div>` : ''}
      ${b.proposed ? `<div class="about" title="הערת המקודד: פועל שהוצע">הערת המקודד: ${esc(b.proposed)}</div>` : ''}
      <div class="edit">
        <select data-k="speaker">${opts(voiceOpts, b.speaker)}</select>
        <select data-k="to0">${opts([['', 'ללא נמען'], ...voiceOpts], b.to?.[0] || '')}</select>
        <select data-k="to1">${opts([['', 'ללא נמען שני'], ...voiceOpts], b.to?.[1] || '')}</select>
        <select data-k="role">${opts(roleOpts, b.role)}</select>
        <select data-k="motion" style="grid-column: span 2">${opts(motionOpts, b.motion || '')}</select>
      </div>`;
    li.addEventListener('click', (e) => {
      if (e.target.closest('.edit')) return;
      openBeat = openBeat === b.id ? null : b.id;
      if (tl) seek(tl.t0 - 0.01);
      renderBeats();
    });
    li.querySelectorAll('select').forEach((sel) => sel.addEventListener('change', () => editBeat(b, sel.dataset.k, sel.value)));
    ol.appendChild(li);
  });
  highlightBeat();
}

function editBeat(b, k, v) {
  const ed = (state.edits[base.id] ||= { beats: {} });
  const cur = (ed.beats[b.id] ||= {});
  if (k === 'to0' || k === 'to1') {
    const to = [...(b.to || [])];
    to[k === 'to0' ? 0 : 1] = v;
    cur.to = to.filter(Boolean);
  } else if (k === 'motion' && !v) delete cur.motion;
  else cur[k] = v;
  cur.coding = 'manual';
  save(); rebuild();
}

let lastCur = null, lastNow = null, spokenSeg = null;
const segAt = (x) => (timeline.segments || []).findIndex((sg) => x >= sg.t0 && x < sg.t1);
function highlightBeat() {
  const cur = beatAt(timeline, t);
  // the pointer in the legend, and the full reading of each segment (D14)
  const si = segAt(t), seg = si >= 0 ? scene.segments[si] : null;
  const live = cur && t <= cur.t1 + 0.4 ? cur.beat : null;
  const key = `${si}|${live?.id}|${t >= (timeline.end ?? timeline.duration)}`;
  if (key !== lastNow) {
    lastNow = key;
    captionDirty = true;
    markLegend($('#legend'), { beat: live, index: scene.beats.indexOf(live), total: scene.beats.length,
      seg, segIndex: si, segTotal: scene.segments?.length || 0, voiceName, ended: t >= (timeline.end ?? timeline.duration) });
  }
  if (playing && seg && spokenSeg !== seg.id) { spokenSeg = seg.id; sound.speakSegment(seg, speed); }
  if (!seg) spokenSeg = null;
  const id = cur && t <= cur.t1 + 0.4 ? cur.beat.id : null;
  if (id !== lastCur) {
    document.querySelectorAll('#beat-list li').forEach((li) => li.classList.toggle('cur', li.dataset.id === id));
    lastCur = id;
  }
  if (cur && t <= cur.t1 + 0.4) {
    const b = cur.beat;
    $('#cap-meta').textContent = `${voiceName(b.speaker)} · ${roleLabel(b.role)}${b.to?.length ? ' ' + b.to.map(voiceName).join(', ') : ''}${b.stance ? ' · ' + (STANCE_LABELS[b.stance] || b.stance) : ''}`;
    $('#cap-text').textContent = seg?.plain || b.cue || b.text;
  } else {
    $('#cap-meta').textContent = t >= timeline.rakeStart ? 'מגרפה' : seg ? 'קריאה' : '';
    $('#cap-text').textContent = seg?.plain || '';
  }
  if (captionDirty) { captionDirty = false; fitCaption(); }
}
// In the full view a long segment is set smaller, so that all of it is on screen (it scrolls below 12px).
let captionDirty = false;
function fitCaption() {
  const box = $('#caption'), text = $('#cap-text');
  text.style.fontSize = '';
  if (!document.body.classList.contains('full')) return;
  box.scrollTop = 0;
  for (let px = 22; px >= 12; px--) {
    text.style.fontSize = px + 'px';
    if (box.scrollHeight <= box.clientHeight) break;
  }
}

// ---------- legend tab
function renderKey() {
  lastNow = null;
  renderLegend($('#legend'), {
    scene, grammar: state.grammar, hues: board.hues, focus: board.focus, decisions,
    onFocus: (id) => { board.focus = board.focus === id ? null : id; renderKey(); },
  });
}

// ---------- voices tab
function renderVoices() {
  $('#size-mode').innerHTML = opts(Object.entries(SIZE_MODES), state.sizeCfg.mode);
  $('#min-d').value = state.sizeCfg.minD; $('#min-d-out').textContent = state.sizeCfg.minD;
  $('#max-d').value = state.sizeCfg.maxD; $('#max-d-out').textContent = state.sizeCfg.maxD;
  const manual = state.sizeCfg.mode === 'manual';
  $('#voice-table').innerHTML = scene.voices.map((v) => `
    <tr>
      <td><label class="check" style="margin:0"><input type="checkbox" data-vis="${v.id}" ${visible[v.id] ? 'checked' : ''}> ${v.name_he}</label>
        <small>${ERA_LABELS[v.era] || v.era}${v.generation ? ' ' + v.generation : ''}${v.authorityId ? ' · #' + v.authorityId : ''}</small></td>
      <td>${manual
        ? `<input type="range" min="20" max="200" step="2" data-man="${v.id}" value="${Math.round(radii[v.id] * 2)}">`
        : `<span class="note">${Math.round(radii[v.id] * 2)} מ"מ</span>`}</td>
    </tr>`).join('');
  $('#voice-table').querySelectorAll('[data-vis]').forEach((el) => el.addEventListener('change', () => {
    const h = (state.hidden[base.id] ||= {});
    h[el.dataset.vis] = !el.checked; save(); rebuild();
  }));
  $('#voice-table').querySelectorAll('[data-man]').forEach((el) => el.addEventListener('change', () => {
    state.sizeCfg.manual[el.dataset.man] = +el.value; save(); rebuild();
  }));
}
$('#size-mode').addEventListener('change', (e) => {
  if (e.target.value === 'manual') for (const v of scene.voices) state.sizeCfg.manual[v.id] ??= Math.round(radii[v.id] * 2);
  state.sizeCfg.mode = e.target.value; save(); rebuild();
});
for (const k of ['min-d', 'max-d']) {
  $('#' + k).addEventListener('input', (e) => { $('#' + k + '-out').textContent = e.target.value; });
  $('#' + k).addEventListener('change', (e) => { state.sizeCfg[k === 'min-d' ? 'minD' : 'maxD'] = +e.target.value; save(); rebuild(); });
}

// ---------- grammar tab
function renderGrammar() {
  const used = new Set([...Object.keys(DEFAULT_GRAMMAR), ...Object.keys(state.grammar), ...scene.beats.map((b) => b.role)]);
  const motionOpts = [...Object.entries(TEMPLATES), ...state.paths.map((p) => ['path:' + p.id, 'מסלול: ' + p.name])];
  $('#grammar-table').innerHTML = [...used].sort().map((r) => `
    <tr><td>${roleLabel(r)}<small>${r}</small></td>
    <td><select data-role="${r}">${opts([['', 'יורש מההורה'], ...motionOpts], state.grammar[r] || '')}</select></td></tr>`).join('');
  $('#grammar-table').querySelectorAll('select').forEach((sel) => sel.addEventListener('change', () => {
    if (sel.value) state.grammar[sel.dataset.role] = sel.value; else delete state.grammar[sel.dataset.role];
    save(); rebuild();
  }));
}
$('#reset-grammar').addEventListener('click', () => { state.grammar = { ...DEFAULT_GRAMMAR }; save(); rebuild(); });

// ---------- paths tab
function renderPaths() {
  $('#path-list').innerHTML = state.paths.length ? state.paths.map((p) => `
    <li><span>${p.name}<small>${p.frame === 'relative' ? 'יחסי' : 'מוחלט'}</small></span>
    <span><button data-edit="${p.id}" class="quiet">עריכה</button> <button data-del="${p.id}" class="quiet">מחיקה</button></span></li>`).join('')
    : '<li class="note">אין עדיין מסלולים שמורים.</li>';
  $('#path-list').querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const p = state.paths.find((x) => x.id === b.dataset.edit);
    editor.load(p); $('#path-name').value = p.name; $('#path-smooth').checked = editor.smooth; startEditing();
  }));
  $('#path-list').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
    state.paths = state.paths.filter((x) => x.id !== b.dataset.del);
    for (const k of Object.keys(state.grammar)) if (state.grammar[k] === 'path:' + b.dataset.del) delete state.grammar[k];
    save(); rebuild();
  }));
}
function startEditing() { editor.active = true; pause(); $('#path-idle').hidden = true; $('#path-edit').hidden = false; }
function stopEditing() { editor.active = false; $('#path-idle').hidden = false; $('#path-edit').hidden = true; }
$('#new-rel').addEventListener('click', () => { editor.reset('relative'); $('#path-name').value = ''; startEditing(); });
$('#new-abs').addEventListener('click', () => { editor.reset('absolute'); $('#path-name').value = ''; startEditing(); });
$('#path-smooth').addEventListener('change', (e) => { editor.smooth = e.target.checked; });
$('#path-preview').addEventListener('click', () => editor.playPreview());
$('#path-clear').addEventListener('click', () => editor.reset(editor.frame));
$('#path-cancel').addEventListener('click', stopEditing);
$('#path-save').addEventListener('click', () => {
  if (editor.pts.length < 2) return;
  const p = editor.toPath($('#path-name').value.trim() || 'מסלול ' + (state.paths.length + 1));
  const i = state.paths.findIndex((x) => x.id === p.id);
  if (i >= 0) state.paths[i] = p; else state.paths.push(p);
  save(); stopEditing(); rebuild();
});

// Downloads are blocked inside some embedded viewers, so the JSON is also copied to the clipboard.
function download(name, obj) {
  const text = JSON.stringify(obj, null, 1);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  navigator.clipboard?.writeText(text).catch(() => {});
}
$('#export-lib').addEventListener('click', () => download('motion-library.json',
  { format: 'sugya-choreography/library@1', grammar: state.grammar, paths: state.paths, sizeCfg: state.sizeCfg }));
$('#import-lib').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const lib = JSON.parse(await f.text());
  if (lib.grammar) state.grammar = lib.grammar;
  if (lib.paths) state.paths = lib.paths;
  if (lib.sizeCfg) state.sizeCfg = lib.sizeCfg;
  save(); rebuild(); e.target.value = '';
});
$('#export-scene').addEventListener('click', () => download(base.id + '.json', scene));
$('#reset-edits').addEventListener('click', () => { delete state.edits[base.id]; delete state.hidden[base.id]; save(); rebuild(); });

// ---------- reading mode + description panel
function renderMode() {
  const m = MODES[state.mode];
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === state.mode));
  $('#desc-title').textContent = m.title;
  const look = base?.readings?.[state.mode];
  $('#desc-body').innerHTML = m.text.map((p) => `<p>${esc(p)}</p>`).join('') + (look ? `<p class="look">${esc(look)}</p>` : '');
  $('#desc-cite').textContent = m.cite;
}
document.querySelectorAll('#modes button').forEach((b) => b.addEventListener('click', () => {
  state.mode = b.dataset.mode; save(); rebuild(); writeHash();
}));
$('#desc-toggle').addEventListener('click', () => $('#desc').classList.toggle('closed'));
$('#rake').addEventListener('change', (e) => { state.rake = e.target.checked; save(); rebuild(); });
$('#return-home').addEventListener('change', (e) => { state.returnHome = e.target.checked; save(); rebuild(); });

// ---------- tabs, layers, transport
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab !== 'paths') stopEditing();
}));
document.querySelectorAll('[data-opt]').forEach((el) => el.addEventListener('change', () => {
  board.opts[el.dataset.opt] = el.checked;
  if (el.dataset.opt === 'grooves') board.rebuildTrails(t);
}));
function play() {
  if (t >= timeline.duration) seek(0);
  const si = segAt(t);
  if (si >= 0 && (sound.mode === 'speech' || sound.mode === 'both')) seek(timeline.segments[si].t0);
  spokenSeg = null; sound.ensure(); firedBeat = beatAt(timeline, t); playing = true; $('#play').textContent = '❚❚'; }
function pause() { playing = false; spokenSeg = null; sound.stop(); $('#play').textContent = '▶'; }
function seek(v) { t = Math.max(0, Math.min(timeline.duration, v)); board.advance(t); }
$('#play').addEventListener('click', () => (playing ? pause() : play()));
$('#scrub').addEventListener('input', (e) => { seek((e.target.value / 1000) * timeline.duration); });
$('#speed').addEventListener('change', (e) => { speed = +e.target.value; });
sound.onError = (src) => { $('#sound-status').textContent = `ההקראה לא נטענה: ${src.split('/').pop()}`; };
$('#sound-test').addEventListener('click', () => { $('#sound-status').textContent = sound.test(); });
window.speechSynthesis?.addEventListener?.('voiceschanged', () => {});
$('#sound-mode').addEventListener('change', (e) => { sound.mode = e.target.value; sound.stop(); if (sound.mode !== 'off') sound.ensure(); });
$('#scene-select').addEventListener('change', (e) => selectScene(e.target.value));
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); playing ? pause() : play(); }
});
window.addEventListener('resize', () => { board.resize(); captionDirty = true; });

// ---------- full view
// The page itself hides everything but the board and the text; the browser's own fullscreen is added
// where it exists (iPhone Safari has none for a page). The controls fade, a touch brings them back.
const root = document.documentElement;
let idleTimer = null;
const isFull = () => document.body.classList.contains('full');
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  if (isFull()) idleTimer = setTimeout(() => document.body.classList.add('idle'), 3000);
}
function setFull(on) {
  if (on === isFull()) return;
  document.body.classList.toggle('full', on);
  $('#full-exit').hidden = !on;
  if (on) root.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $(on ? '#full-exit' : '#full-enter').focus({ preventScroll: true });
  wake();
  board.resize(); captionDirty = true;
}
$('#full-enter').addEventListener('click', () => setFull(true));
$('#full-exit').addEventListener('click', () => setFull(false));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') setFull(false); });
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'input']) window.addEventListener(ev, () => { if (isFull()) wake(); });
// On a phone the description covers the board and its controls, so it starts folded; its button opens it.
if (matchMedia('(max-width: 860px)').matches) $('#desc').classList.add('closed');

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function frame(now) {
  if (lastFrame != null && playing) {
    t += ((now - lastFrame) / 1000) * speed;
    if (t >= timeline.duration) { t = timeline.duration; pause(); }
    board.advance(t);
    const cb = beatAt(timeline, t);
    if (cb && cb !== firedBeat && t - cb.t0 < 0.5) sound.beat(cb.beat, voiceName);
    firedBeat = cb;
  }
  lastFrame = now;
  board.draw(t);
  $('#scrub').value = Math.round((t / timeline.duration) * 1000);
  $('#clock').textContent = `${fmt(t)} / ${fmt(timeline.duration)}`;
  highlightBeat();
  requestAnimationFrame(frame);
}

// ---------- start
await loadAudio();
index = await loadIndex();
try { decisions = window.__DECISIONS__ || await (await fetch('data/decisions.json')).json(); } catch { decisions = null; }
const groups = [...new Set(index.map((e) => e.group || ''))];
$('#scene-select').innerHTML = groups.map((g) => `<optgroup label="${esc(g)}">${index.filter((e) => (e.group || '') === g)
  .map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join('')}</optgroup>`).join('');
const fromHash = readHash();
if (fromHash.m && MODES[fromHash.m]) state.mode = fromHash.m;
$('#return-home').checked = state.returnHome !== false;
$('#rake').checked = !!state.rake;
await selectScene(fromHash.s || index[0].id);
window.addEventListener('hashchange', () => { const h = readHash(); if (h.m && MODES[h.m]) state.mode = h.m; if (h.s && h.s !== base.id) selectScene(h.s); else rebuild(); });
window.__app = { get t() { return t; }, seek, play, pause, get timeline() { return timeline; }, board, state, sound };
requestAnimationFrame(frame);
