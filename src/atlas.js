// Every finished board side by side, grouped by one property at a time.
import { ROLE_LABELS } from './scene.js';
import { FAMILIES } from './legend.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const idx = await (await fetch('data/renders/index.json')).json();
const ent = await (await fetch('data/entities/bat-kol/entity.json')).json();
const byScene = {};
for (const e of ent.events) (byScene[e.scene] ||= []).push(e);

const ringOf = (e) => String(e.counterpartLabel || '').startsWith('stam:') ? 'סתמא' : e.counterpartType === 'text' ? 'מקור כתוב'
  : e.era === 'tanna' && e.generation ? `תנאים, דור ${e.generation}` : e.era === 'amora' && e.generation ? `אמוראים, דור ${e.generation}`
  : e.era === 'tanna' || e.era === 'amora' ? 'דור לא ידוע' : 'ללא דור בנתונים'; // D28
// a scene's main event: the first where Bat Kol acts, else the first
const main = (id) => { const ev = byScene[id] || []; return ev.find((e) => e.batKolIs === 'agent') || ev[0]; };
const KEY = {
  group: (s) => s.group || 'אחר',
  role: (s) => (main(s.id) ? main(s.id).drRole_he || 'אין תפקיד אצל ווקסמן' : 'מקרי הסמינר'),
  function: (s) => main(s.id)?.function_he || 'מקרי הסמינר',
  family: (s) => FAMILIES[main(s.id)?.family]?.he || 'מקרי הסמינר',
  outcome: (s) => main(s.id)?.sceneFinding || 'מקרי הסמינר', // D29: what the window holds, not an outcome
  ring: (s) => (main(s.id) ? ringOf(main(s.id)) : 'מקרי הסמינר'),
  masechet: (s) => main(s.id)?.masechet_he || 'מקרי הסמינר',
};

function render() {
  const reading = $('#reading').value, by = $('#group-by').value;
  const groups = {};
  for (const s of idx) (groups[KEY[by](s)] ||= []).push(s);
  const names = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length);
  $('#groups').innerHTML = names.map((g) => `<h2>${esc(g)} · ${groups[g].length}</h2><div class="grid">${groups[g].map((s) => {
    const ev = byScene[s.id] || [], m = main(s.id);
    const who = m ? (m.batKolIs === 'agent' ? 'בת קול ← ' + m.counterpart : m.counterpart + ' ← בת קול') : '';
    const tag = m ? `<span class="tag${m.sceneFindingKey === 'challenge' ? ' rej' : m.sceneFindingKey === 'inquire' ? ' q' : ''}">${esc(m.sceneFinding)}</span><span class="tag">${esc(m.drRole_he || 'אין תפקיד')}</span>` : '';
    return `<a class="card" href="index.html#s=${encodeURIComponent(s.id)}&m=${reading}">
      <img loading="lazy" src="data/renders/${encodeURIComponent(s.id)}/${reading}.jpg" alt="">
      <div class="meta"><b>${esc(s.title)}</b>${m ? `<span class="s">${esc(who)} · ${esc(ROLE_LABELS[m.predicate] || m.predicate)}${ev.length > 1 ? ` · ${ev.length} קשתות` : ''}</span><br>${tag}` : ''}</div></a>`;
  }).join('')}</div>`).join('');
  history.replaceState(null, '', `#r=${reading}&g=${by}`);
}
const h = new URLSearchParams(location.hash.slice(1));
if (h.get('r')) $('#reading').value = h.get('r');
if (h.get('g')) $('#group-by').value = h.get('g');
$('#reading').addEventListener('change', render);
$('#group-by').addEventListener('change', render);
render();
