// Scene model: voices, sizes, home positions, and the role vocabulary.
import { polar } from './geometry.js';

export const ROLE_LABELS = {
  'assert': 'קביעה',
  'assert.statement': 'מימרא',
  'assert.citation': 'ציטוט / מסירה',
  'assert.narrative': 'מעשה',
  'assert.suggestion': 'הצעה',
  'assert.interpretation': 'פירוש',
  'assert.exposition': 'דרשה',
  'assert.mishna': 'משנה',
  'probe': 'קושיא',
  'probe.question': 'שאלה',
  'probe.question.reason': 'מאי טעמא',
  'probe.question.source': 'מנא הני מילי',
  'probe.question.dilemma': 'איבעיא',
  'probe.question.implied': 'קושיא מכללא',
  'probe.attack': 'קושיא',
  'probe.attack.objection': 'מיתיבי',
  'probe.attack.contradiction': 'ורמינהו',
  'probe.attack.difficulty': 'מתקיף',
  'probe.attack.rejection': 'דחייה',
  'probe.attack.refutation': 'פירכא',
  'respond': 'מענה',
  'respond.answer': 'תירוץ',
  'respond.conclusion': 'מסקנא / הכרעה',
  'respond.conclusion.teiku': 'תיקו',
  'respond.conclusion.refuted': 'תיובתא',
  'respond.conclusion.accepted': 'שמע מינה',
  'adduce': 'ראיה',
  'adduce.proof': 'סיוע',
  'adduce.inference': 'דיוק',
  'x.dispute': 'מחלוקת',
  'x.both': 'אלו ואלו',
  'x.consensus': 'נמנו וגמרו',
};

export const ERA_LABELS = { tanna: 'תנא', amora: 'אמורא', stam: 'סתמא', other: 'אחר' };

export const SIZE_MODES = {
  era: 'לפי תקופה (תנא / אמורא / סתמא)',
  generation: 'לפי דור (רציף, מוקדם = גדול)',
  activity: 'לפי מספר אמירות בסצנה',
  uniform: 'אחיד',
  manual: 'ידני',
};

// Chronological index used for ordering and for the generation size mode.
export function chronoIndex(v) {
  if (v.era === 'tanna') return v.generation ?? 3;
  if (v.era === 'amora') return 6 + (v.generation ?? 4);
  if (v.era === 'stam') return 15;
  return 0;
}

export function computeSizes(scene, cfg) {
  const { mode, minD, maxD, manual = {} } = cfg;
  const out = {};
  const speakCount = {};
  for (const b of scene.beats) speakCount[b.speaker] = (speakCount[b.speaker] || 0) + 1;
  const maxCount = Math.max(1, ...Object.values(speakCount));
  for (const v of scene.voices) {
    let d;
    if (mode === 'manual' && manual[v.id]) d = manual[v.id];
    else if (mode === 'era') {
      const tier = { tanna: 1, amora: 0.55, stam: 0.1, other: 0.4 }[v.era] ?? 0.4;
      d = minD + (maxD - minD) * tier;
    } else if (mode === 'generation') {
      const t = (chronoIndex(v) - 1) / 14;
      d = maxD - (maxD - minD) * Math.max(0, Math.min(1, t));
    } else if (mode === 'activity') {
      d = minD + (maxD - minD) * ((speakCount[v.id] || 0) / maxCount);
    } else d = (minD + maxD) / 2;
    out[v.id] = d / 2; // radius
  }
  return out;
}

// Home positions: chronological order clockwise from the top on an inner ring.
// The anonymous Gemara sits near the centre, a heavenly voice at the rim.
export function computeHomes(scene) {
  const R = scene.board.radius_mm;
  const homes = {}, parks = {};
  const ring = scene.voices.filter((v) => v.kind !== 'heavenly' && v.era !== 'stam')
    .sort((a, b) => chronoIndex(a) - chronoIndex(b) || a.id.localeCompare(b.id));
  ring.forEach((v, i) => {
    const ang = -Math.PI / 2 + (i / ring.length) * Math.PI * 2;
    homes[v.id] = polar(R * 0.58, ang);
    parks[v.id] = polar(R * 0.86, ang + Math.PI / ring.length);
  });
  for (const v of scene.voices) {
    if (homes[v.id]) continue;
    if (v.kind === 'heavenly') { homes[v.id] = polar(R * 0.8, -Math.PI / 2 - 0.4); parks[v.id] = polar(R * 0.86, -Math.PI / 2 - 0.4); }
    else { homes[v.id] = { x: 0, y: R * 0.3 }; parks[v.id] = polar(R * 0.86, Math.PI / 2 + 0.25); }
  }
  return { homes, parks };
}

// Apply the user's local edits (speaker, targets, role, motion) to a scene.
export function applyEdits(scene, edits) {
  const s = structuredClone(scene);
  for (const b of s.beats) Object.assign(b, edits.beats?.[b.id] || {});
  return s;
}
