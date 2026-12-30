// A questionnaire about Bat Kol for people who learn Talmud (D40). Each step gives the Gemara's
// words and three ways to stage them, taken from one dimension of the grammar (data/vocab/sand.json); choosing one plays it
// in the sand. No choice is marked right or wrong: afterwards the page says what our board and
// Waxman's coding hold. The visitor's page behind the printed QR (batkol.html) is a different page.
import { build, sandBoard } from './sand-board.js';

const $ = (s) => document.querySelector(s);
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const json = async (u) => (await fetch(u, { cache: 'no-cache' })).json();
const NONE = 'אף אחת מהן';

const [data, { collect }] = await Promise.all([json('data/vocab/sand.json'), json('data/vocab/keys.json')]);
const { steps, sugyot, voices } = data;
const board = sandBoard($('#board'), voices);
const pages = sugyot.flatMap((s, n) => [...(s.door ? [{ door: n }] : []), ...steps.flatMap((q, i) => (q.sugya === n ? [{ step: i }] : [])), ...(n === sugyot.length - 1 ? [{ last: true }] : []), { sum: n }]);

const mark = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => (x % 36).toString(36)).join('');
const shuffled = () => { const a = [0, 1, 2]; for (let i = 2; i; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fresh = () => ({ visit: mark(), at: -1, told: false, picks: [], notes: [], open: '', order: steps.map(shuffled), sent: [] });
const STORE = 'batkol-sand-1';
let state = (() => { try { return JSON.parse(sessionStorage.getItem(STORE)); } catch { return null; } })() || fresh();
const keep = () => { try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private window */ } };
const panel = (html) => { $('#panel').innerHTML = html; };
const on = (sel, f) => $(sel).addEventListener('click', f);
const titleOf = (i) => (state.picks[i] === 'none' ? NONE + (state.notes[i] ? `: ${state.notes[i]}` : '') : steps[i].options[state.picks[i]]?.title || '');
let view = null;                          // what the board shows once it stops, for a change of size

function still(step, option) { const tl = build(step, option, voices); view = [tl.end]; board.show(tl, tl.end); }
function play(step, option, from, then) {
  const tl = build(step, option, voices), t0 = tl[from]; view = [tl.end, t0];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { board.show(tl, tl.end); return then?.(); }
  board.play(tl, t0, tl.end, then);
}

function go(at, told = false) {
  Object.assign(state, { at, told }); keep();
  const page = pages[at];
  const n = page ? page.sum ?? page.door ?? (page.last ? sugyot.length - 1 : steps[page.step].sugya) : 0;
  const own = steps.map((s, i) => [s, i]).filter(([s]) => s.sugya === n);
  $('#dots').innerHTML = own.map(([, i]) => { const now = page?.step === i; return `<li class="${now ? 'now' : page && (page.sum === n || page.last || i < page.step) ? 'done' : ''}"${now ? ' aria-current="step"' : ''}><span hidden>${i + 1}</span></li>`; }).join('');
  $('#stage').hidden = page?.sum !== undefined;
  window.scrollTo(0, 0);
  if (!page) return welcome();
  if (page.door !== undefined) return door(page.door);
  if (page.last) return last();
  if (page.sum !== undefined) return summary(page.sum);
  return told ? explain(page.step) : ask(page.step);
}

function welcome() {
  still(steps[3], steps[3].options[0]);
  panel(`<h1 class="title">כוריאוגרפיה של שיח</h1>
    <p>בת קול יוצאת בשתי סוגיות. בעירובין יג ע"ב היא פוסקת כבית הלל. בבבא מציעא נט ע"ב היא פוסקת כרבי אליעזר, ורבי יהושע עומד על רגליו ואומר: לא בשמים היא.</p>
    <p>כאן הסוגיה היא לוח חול. הדוברים הם כדורים, והמעשים שלהם משאירים עקבות. בכל שלב תופיע לשון הגמרא ומתחתיה שלוש אפשרויות. לחיצה על אפשרות מראה אותה בחול. <b>איזו מהן אומרת הכי נכון את מה שקורה בסוגיה?</b></p>
    <p>העמוד מיועד למי שלומד גמרא. אנחנו בודקים את השפה של הלוח, לא אותך.</p>
    <p><b>תודה מראש, יוסף והקלוד שלו</b></p>
    <div class="row"><button class="main" id="next">התחלה</button></div>`);
  on('#next', () => go(0));
}
function door(n) {
  still(steps.find((s) => s.sugya === n));
  panel(`<p class="dim">${esc(sugyot[n].name)}</p><h2>${esc(sugyot[n].title)}</h2><p>${esc(sugyot[n].door)}</p><div class="row"><button class="main" id="next">להמשיך</button></div>`);
  on('#next', () => go(state.at + 1));
}
const head = (s) => `<p class="quote">${esc(s.words)}</p><p class="ref">${esc([s.ref, sugyot[s.sugya].name].filter(Boolean).join(', '))}</p>`;

function ask(i) {
  const s = steps[i];
  let pick = null;
  panel(`${head(s)}<h2 id="q">${esc(s.ask)}</h2>
    <div id="opts" role="group" aria-labelledby="q">${state.order[i].map((k) => `<button type="button" class="opt" data-k="${k}" aria-pressed="false"><b>${esc(s.options[k].title)}</b><span>${esc(s.options[k].text)}</span></button>`).join('')}
    <button type="button" class="opt none" data-k="none" aria-pressed="false"><b>${NONE}</b></button></div>
    <div id="why" hidden><label for="note">מה חסר? אפשר גם לא לכתוב.</label><textarea id="note" maxlength="300"></textarea></div>
    <div class="row"><button class="main" id="send" disabled>זו הבחירה שלי</button></div>`);
  if (s.setup.length) play(s, null, 't0'); else still(s, null);
  for (const b of document.querySelectorAll('.opt')) b.addEventListener('click', () => {
    pick = b.dataset.k === 'none' ? 'none' : +b.dataset.k;
    for (const o of document.querySelectorAll('.opt')) o.setAttribute('aria-pressed', o === b);
    $('#why').hidden = pick !== 'none'; $('#send').disabled = false;
    if (pick === 'none') still(s, null); else play(s, s.options[pick], 'live');
  });
  on('#send', () => { state.picks[i] = pick; state.notes[i] = pick === 'none' ? $('#note').value.trim() : ''; go(state.at, true); });
}
function explain(i) {
  const s = steps[i];
  still(s, s.options[state.picks[i]] || null);
  panel(`${head(s)}<dl><dt>הבחירה שלך</dt><dd><b>${esc(titleOf(i))}</b></dd>
    <dt>על הלוח שלנו היום</dt><dd>${esc(s.ours)}</dd><dt>בקידוד של ווקסמן</dt><dd>${esc(s.waxman)}</dd>${s.text ? `<dt>ובגמרא</dt><dd>${esc(s.text)}</dd>` : ''}</dl>
    <div class="row"><button class="main" id="next">להמשיך</button><button id="back">לבחור מחדש</button></div>`);
  on('#next', () => go(state.at + 1));
  on('#back', () => go(state.at));
}
function last() {
  const i = steps.length - 1; still(steps[i], steps[i].options[state.picks[i]] || null);
  panel(`<h2><label for="open">${esc(data.last)}</label></h2><p class="ref">שאלה פתוחה אחת, לא חובה.</p><textarea id="open" maxlength="400"></textarea><div class="row"><button class="main" id="next">לסיכום</button></div>`);
  $('#open').value = state.open;
  $('#open').addEventListener('input', (e) => { state.open = e.currentTarget.value; keep(); });
  on('#next', () => { state.open = $('#open').value.trim(); go(state.at + 1); });
}
function summary(n) {
  const own = steps.map((s, i) => [s, i]).filter(([s]) => s.sugya === n);
  panel(`<p class="dim">${esc(sugyot[n].name)}</p><h1>הלוח לפי הבחירות שלך</h1><div id="deliver"></div>
    ${own.map(([s, i]) => `<section class="sum"><p>${esc(s.words)}</p><p class="ref">${esc(s.ask)}</p><p><b>${esc(titleOf(i))}</b></p></section>`).join('')}`);
  deliver(n);
}
// Same sheet and same script as batkol.html. The script writes a row's cells from column 3 + start,
// so start 10 puts these answers in M to U, to the right of everything the other page writes.
// Every sending carries all the answers so far; the random visit id keeps them in one row.
function deliver(n, failed = false) {
  const more = n + 1 < sugyot.length, sent = !!state.sent[n];
  const next = more ? `<button${sent ? ' class="main"' : ''} id="onward">${sent ? 'לסוגיה השנייה' : 'להמשיך בלי לשלוח'}</button>` : '<button id="reset">להתחיל מחדש</button>';
  $('#deliver').innerHTML = sent ? `<p class="quote">התשובות נשלחו, תודה</p><div class="row">${next}</div>`
    : `<p class="ref">${failed ? '<b>התשובות לא נשלחו.</b> הן עדיין במכשיר הזה.' : 'נשמרות רק התשובות, בלי שם.'}</p><div class="row"><button class="main" id="send">${failed ? 'לנסות שוב' : 'שליחה'}</button>${next}</div>`;
  if (!sent) on('#send', async (e) => {
    const mine = state; e.currentTarget.disabled = true; e.currentTarget.textContent = 'שולח';
    let ok = false;
    try {
      const cells = steps.map((s, i) => (s.sugya <= n ? titleOf(i) : ''));
      const answers = more ? cells.filter((_, i) => steps[i].sugya <= n) : [...cells, mine.open];
      const res = await fetch(collect, { method: 'POST', body: JSON.stringify({ visit: mine.visit, start: data.start, answers }), signal: AbortSignal.timeout?.(20000) });
      ok = res.ok && (await res.json()).saved === true;
    } catch { /* told to the visitor below */ }
    if (ok) { mine.sent[n] = true; keep(); }
    if (state === mine && pages[state.at]?.sum === n) deliver(n, !ok);
  });
  if (more) on('#onward', () => go(state.at + 1)); else on('#reset', () => { state = fresh(); go(-1); });
}

window.addEventListener('resize', () => view && board.redraw(...view));
await Promise.race([document.fonts?.load('700 20px "Noto Sans Hebrew"', 'אבג'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
go(state.at < pages.length ? state.at : -1, state.told);
