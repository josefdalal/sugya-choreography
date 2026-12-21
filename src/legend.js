// The legend: what every mark on the board stands for, counted for the scene on screen,
// and each voice read against it. Waxman's predicates are grouped by family, as in his
// mi va-mi coding; the motion and sound columns are this pilot's own choices.
import { ROLE_LABELS, STANCE_LABELS, ERA_LABELS } from './scene.js';
import { TEMPLATES, resolveMotion } from './motion.js';

export const FAMILIES = {
  transmit: { he: 'מסירה', desc: 'אומר בשם, מביא מקור, מוסר נוסח.', sound: 'הד של צליל הנמען; נקישה כשהמקור כתוב' },
  inquire: { he: 'שאלה', desc: 'שואל לפירוש, לטעם, למה שבין השיטות.', sound: 'צליל עולה, כמו שאלה' },
  challenge: { he: 'קושיה', desc: 'מקשה, סותר, דוחה הצעה או ראיה.', sound: 'טריטון: מתח' },
  respond: { he: 'מענה', desc: 'משיב, מיישב, מגן על שיטה.', sound: 'קווינטה: פתרון' },
  interpret: { he: 'פירוש', desc: 'מפרש, מעמיד, מדייק, מבאר מילה.', sound: 'צליל הנמען' },
  align: { he: 'עמדה', desc: 'חולק על, פוסק כ־, מסכים עם.', sound: 'מחלוקת: שני צלילים מתחככים; הכרעה: אוקטבה' },
  social: { he: 'מעשה', desc: 'אמר ל־, ישב לפני, נזף: יחס בין אנשים ולא בין שיטות.', sound: 'צליל הנמען' },
};

const STANCE_DESC = {
  direct_address: ['פנייה ישירה', 'קו מלא ועבה', 'הדובר פונה לנמען בגוף שני.'],
  reported: ['מדווח', 'קו מקווקו', 'הגמרא מספרת שהקשר התקיים.'],
  implicit: ['משתמע', 'קו מנוקד', 'הקשר עולה מן ההקשר ולא נאמר.'],
  editorial: ['עריכה', 'קו דק', 'הסתמא מארגן: מביא מקור, שואל, מעמיד.'],
};

function waxmanNotes(scene) {
  const w = scene.source?.waxman;
  if (!w) return '';
  const inWin = new Set((w.segments || []).map((x) => x.id));
  const unresolved = (w.unresolved || []).map((u) => ({ ...u, here: (u.segmentIds || []).some((x) => inWin.has(x)) }))
    .sort((a, b) => b.here - a.here);
  const proposed = [...new Set(scene.beats.filter((b) => b.proposed).map((b) => b.proposed))];
  return `<h3>הערות המקודד (ווקסמן)</h3>
    <p class="note">כך ווקסמן מתעד את הקידוד שלו: מה נשאר פתוח, ואילו פעלים הוצעו ולא נכנסו לרשימה. מוצג כפי שהוא.</p>
    ${w.outcomeNote ? `<p><b>תוצאת הסוגיה</b> <span class="lg-sub">${esc(w.outcome || '')}</span><br><span class="lg-sub" dir="ltr">${esc(w.outcomeNote)}</span></p>` : ''}
    ${proposed.length ? `<p><b>פעלים שהוצעו</b></p><ul class="lg-list">${proposed.map((x) => `<li class="lg-sub" dir="ltr">${esc(x)}</li>`).join('')}</ul>` : ''}
    ${unresolved.length ? `<p><b>לא הוכרע אצלו</b> <span class="lg-n">${unresolved.length}</span></p><ul class="lg-list">${unresolved.map((u) => `<li class="lg-sub" dir="ltr">${u.here ? '' : '<span title="מחוץ לחלון הסצנה">○ </span>'}${esc(u.issue)}${u.note ? ' — ' + esc(u.note) : ''} <span class="lg-code">${esc((u.segmentIds || []).join(', '))}</span></li>`).join('')}</ul>` : ''}
    ${(w.principlesInvoked || []).length ? `<p><b>עקרונות בסוגיה</b><br><span class="lg-sub">${w.principlesInvoked.map(esc).join(' · ')}</span></p>` : ''}`;
}

function kept(scene) {
  const w = scene.source?.waxman;
  if (!w) return '';
  const ex = w.extras || [];
  return `<h3>נשמר ולא מוצג על הלוח</h3>
    <p class="note">שום דבר לא נמחק. מה שאין לו מקום על הלוח נשמר בקובץ הסצנה (source.waxman), כולל כל שדות הקשת המקורית בכל פעימה.</p>
    <ul class="lg-list">
      <li>${w.outsideWindow?.edges ?? 0} קשתות ו־${w.outsideWindow?.segments ?? 0} קטעים של הסוגיה מחוץ לחלון הסצנה <span class="lg-sub">(D1)</span></li>
      <li>${(w.moves || []).length} מהלכי שיח בחלון, עם הסיכום, העומק וההורה שלהם</li>
      ${ex.length ? `<li><details><summary>${ex.length} קשתות בלי מקום בטקסט (extras)</summary><ul class="lg-list">${ex.map((e) => `<li class="lg-sub"><bdi>${esc(e.agent)}</bdi> ← <bdi>${esc(e.patient)}</bdi> · ${esc(ROLE_LABELS[e.predicate] || e.predicate)}${e.cueHe ? ' · ' + esc(e.cueHe) : ''}</li>`).join('')}</ul></details></li>` : ''}
    </ul>`;
}

function decisionsHtml(scene, decisions) {
  if (!decisions) return '';
  const ids = new Set([...(scene.decisions || []), 'D9', 'D10', 'D11', 'D12']);
  const ds = decisions.decisions.filter((d) => ids.has(d.id));
  return `<h3>ההחלטות שלנו בסצנה</h3>
    <p class="note">${esc(decisions.principle)}</p>
    <ul class="lg-list">${ds.map((d) => `<li><b>${d.id}</b> <span class="lg-sub">${esc({ data: 'נתונים', ours: 'שלנו', reading: 'קריאה', display: 'תצוגה' }[d.layer] || d.layer)}</span><br>${esc(d.what)}<br><span class="lg-sub">נשמר: ${esc(d.keeps)}</span></li>`).join('')}</ul>`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fam = (role) => (role || '').split('.')[0];
const count = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});

export function renderLegend(el, { scene, grammar, hues, onFocus, focus, decisions }) {
  const beats = scene.beats;
  const byFam = {};
  for (const b of beats) (byFam[fam(b.role)] ||= []).push(b);
  const stances = count(beats.map((b) => b.stance || 'editorial'));
  const CERT = { explicit: 'מפורש', strong: 'חזק', likely: 'סביר', weak: 'חלש' };
  const certs = count(beats.map((b) => CERT[b.certainty] || b.certainty || 'לא צוין'));

  const famHtml = Object.entries(FAMILIES).filter(([k]) => byFam[k]).map(([k, f]) => {
    const preds = count(byFam[k].map((b) => b.role));
    const rows = Object.entries(preds).sort((a, b) => b[1] - a[1]).map(([p, n]) => {
      const motion = resolveMotion(p, grammar);
      return `<li><span class="lg-n">×${n}</span><b>${esc(ROLE_LABELS[p] || p)}</b> <span class="lg-code">${esc(p.split('.')[1] || p)}</span><br><span class="lg-sub">תנועה: ${esc(TEMPLATES[motion] || motion)}</span></li>`;
    }).join('');
    return `<div class="lg-fam"><h4>${f.he} <span class="lg-n">${byFam[k].length}</span></h4>
      <p>${esc(f.desc)} <span class="lg-sub">צליל: ${esc(f.sound)}</span></p><ul>${rows}</ul></div>`;
  }).join('');

  const stanceHtml = Object.entries(STANCE_DESC).filter(([k]) => stances[k]).map(([k, [he, line, d]]) =>
    `<li><svg width="44" height="10"><line x1="2" y1="5" x2="42" y2="5" stroke="#ddd" stroke-width="${k === 'direct_address' ? 2.5 : 1.2}" ${k === 'reported' ? 'stroke-dasharray="6 4"' : k === 'implicit' ? 'stroke-dasharray="1.5 4"' : ''}/></svg>
      <b>${he}</b> <span class="lg-n">×${stances[k]}</span><br><span class="lg-sub">${line}. ${d}</span></li>`).join('');

  const voices = scene.voices.map((v) => {
    const said = beats.filter((b) => b.speaker === v.id);
    const heard = beats.filter((b) => (b.to || []).includes(v.id));
    const fams = count(said.map((b) => fam(b.role)));
    const hue = hues?.[v.id];
    const swatch = v.kind === 'text' ? '<span class="lg-sq"></span>'
      : v.kind === 'heavenly' ? `<span class="lg-ring" style="border-color:hsl(${hue ?? 40},100%,65%)"></span>`
      : `<span class="lg-dot" style="background:hsl(${hue ?? 40},100%,65%)"></span>`;
    const who = [ERA_LABELS[v.era] || v.era, v.generation ? `דור ${v.generation}` : '', v.kind === 'group' ? 'קבוצה' : '', v.kind === 'heavenly' ? 'מחוץ לזמן' : '']
      .filter(Boolean).join(' · ');
    const acts = Object.entries(fams).map(([k, n]) => `${FAMILIES[k]?.he || k} ${n}`).join(' · ');
    return `<li class="lg-voice${focus === v.id ? ' on' : ''}" data-voice="${esc(v.id)}">
      ${swatch}<b>${esc(v.name_he)}</b> <span class="lg-sub">${esc(who)}</span>
      ${v.inferred ? `<br><span class="lg-warn">הדור משוער (D3). בנתונים: ${esc(v.data?.era ?? '')}${v.data?.generation ? ' ' + v.data.generation : ', בלי דור'}</span>` : ''}
      ${v.party || v.aliases ? `<br><span class="lg-sub">בקידוד: ${[v.party, ...(v.aliases || [])].filter(Boolean).map((x) => `<bdi>${esc(x)}</bdi>`).join(' · ')}${v.match && v.match !== 'exact' ? ` · זיהוי (D2): ${v.match === 'none' ? 'לא זוהה, נשאר בלי מזהה' : v.match === 'with-rabbi' ? 'בתוספת "רבי"' : 'לפי השם המלא בדף, ' + esc(v.match.replace(/^prefix:/, ''))}` : ''}</span>` : ''}
      <br><span class="lg-sub">${said.length ? `פועל ${said.length}: ${esc(acts)}` : 'אינו פועל'} · ${heard.length ? `נמען ${heard.length}` : 'אינו נמען'}${v.authorityId ? ` · ווקסמן #${v.authorityId}` : ''}${v.name_en ? ` · <bdi>${esc(v.name_en)}</bdi>` : ''}</span></li>`;
  }).join('');

  el.innerHTML = `
    <h3>תפקידי השיח <span class="lg-n">${beats.length} פעולות</span></h3>
    <p class="note">כל פעולה היא קשת אחת בקידוד של ווקסמן: מי, אל מי, ובאיזה פועל. המשפחה קובעת את סוג התנועה והצליל.</p>
    ${famHtml}
    <h3>קווים: מעמד הקשר</h3>
    <ul class="lg-list">${stanceHtml}
      <li><svg width="44" height="14"><line x1="2" y1="7" x2="42" y2="7" stroke="#ddd" stroke-width="1.2" stroke-dasharray="1.5 4"/><path d="M17 2l10 10M27 2l-10 10" stroke="#fff" stroke-width="1.4"/></svg>
        <b>הכרעה שנדחתה</b><br><span class="lg-sub">מישהו הקשה על מי שפסק; הצד שעלה חוזר למקומו.</span></li></ul>
    <h3>צורות</h3>
    <ul class="lg-list">
      <li><span class="lg-dot" style="background:#eee"></span><b>כדור מלא</b> <span class="lg-sub">חכם או קבוצה. הגודל לפי הבחירה בלשונית "קולות".</span></li>
      <li><span class="lg-ring" style="border-color:#eee"></span><b>טבעת</b> <span class="lg-sub">קול מחוץ לזמן: בת קול, אליהו.</span></li>
      <li><span class="lg-sq"></span><b>ריבוע</b> <span class="lg-sub">מקור כתוב: משנה, ברייתא, פסוק. אינו זז.</span></li>
      <li><span class="lg-dot" style="background:transparent;box-shadow:0 0 0 2px hsl(190,100%,65%)"></span><b>הילה</b> <span class="lg-sub">הקול המדבר כעת.</span></li>
      <li><span class="lg-trace"></span><b>עקבה</b> <span class="lg-sub">התנועה של כל קול נחרטת בחול בצבע שלו.</span></li>
    </ul>
    <h3>הקולות <span class="lg-n">${scene.voices.length}</span></h3>
    <p class="note">לחיצה על קול מדגישה אותו על הלוח; לחיצה נוספת מבטלת.</p>
    <ul class="lg-list">${voices}</ul>
    ${waxmanNotes(scene)}
    ${kept(scene)}
    ${decisionsHtml(scene, decisions)}
    <h3>מקור ומהימנות</h3>
    <p class="note">הקשתות, הפעלים והמעמד: הקידוד של ווקסמן (Girsology / Mi vaMi), כפי שהוא, בלי בדיקה שלנו.
      ודאות לפי הקידוד: ${Object.entries(certs).map(([k, n]) => `${esc(k)} ${n}`).join(' · ')}.
      התנועה, הצליל והפריסה על הלוח הן בחירות של הפיילוט ולא חלק מן הנתונים.</p>`;

  el.querySelectorAll('[data-voice]').forEach((li) => li.addEventListener('click', () => onFocus?.(li.dataset.voice)));
}
