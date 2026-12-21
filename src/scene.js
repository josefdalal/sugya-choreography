// Scene model: voices, sizes, home positions, and the role vocabulary.
import { polar } from './geometry.js';

// Waxman's interaction predicates (mi va-mi). Unknown keys show as-is.
export const ROLE_LABELS = {
  'align.agrees_with': 'מסכים עם',
  'align': 'עמדה',
  'align.disputes_with': 'חולק על',
  'align.rules_like': 'פוסק כ־',
  'align.parallels_position_of': 'מקביל לשיטת',
  'challenge': 'קושיה',
  'challenge.challenges': 'מתריס כלפי',
  'challenge.objects_to': 'מקשה על',
  'challenge.objects_to_redundancy': 'מקשה: היינו הך',
  'challenge.contradicts': 'רומי (סתירה)',
  'challenge.raises_difficulty_against': 'מתקיף',
  'challenge.refutes': 'מפריך',
  'challenge.rejects_proposal_of': 'דוחה את הצעת',
  'challenge.proposes_alternative_derivation': 'מציע לימוד אחר',
  'inquire': 'שאלה',
  'inquire.asks': 'שואל',
  'inquire.asks_meaning_of': 'שואל לפירוש',
  'inquire.asks_reason_of': 'שואל לטעם',
  'inquire.asks_what_divides': 'מאי בינייהו',
  'interpret': 'פירוש',
  'interpret.construes': 'מפרש',
  'interpret.emends_statement_of': 'מגיה את דברי',
  'interpret.glosses_term_of': 'מבאר מילה ב־',
  'interpret.establishes_case_of': 'מעמיד את',
  'interpret.infers_from': 'מדייק מ־',
  'interpret.interprets': 'מפרש את',
  'interpret.interprets_verse': 'דורש פסוק',
  'respond': 'מענה',
  'respond.answers': 'משיב',
  'respond.proposes_resolution': 'מציע יישוב',
  'respond.concedes_to': 'מודה ל־',
  'respond.falls_silent': 'שותק',
  'respond.defends_position_of': 'מגן על שיטת',
  'respond.resolves_contradiction': 'מיישב סתירה',
  'social.sat_before': 'יושב לפני',
  'social.taught_before': 'שונה לפני',
  'social.was_present_with': 'נוכח עם',
  'social.appointed': 'מינה את',
  'social.interacts_with': 'פוגש את',
  'social': 'יחס',
  'social.came_before': 'בא לפני',
  'social.praised': 'משבח את',
  'social.rebuked': 'נוזף ב־',
  'social.said_to': 'אומר ל־',
  'social.served': 'שימש את',
  'social.studied_under': 'למד אצל',
  'transmit.transmits': 'מוסר',
  'transmit': 'מסירה',
  'transmit.attributes_position_to': 'מייחס שיטה ל־',
  'transmit.cites_source': 'מביא מקור',
  'transmit.cites_teaching_of': 'מביא את דברי',
  'transmit.reports_practice_of': 'מספר על מעשה של',
  'transmit.reports_variant_attribution': 'איכא דאמרי (ייחוס)',
  'transmit.reports_variant_version': 'ואמרי לה (נוסח)',
  'transmit.transmits_from': 'אומר משמו של',
};

export const STANCE_LABELS = {
  direct_address: 'פנייה ישירה', reported: 'מדווח', editorial: 'עריכה', implicit: 'משתמע',
};

export const ERA_LABELS = { tanna: 'תנא', amora: 'אמורא', stam: 'סתמא', text: 'מקור כתוב', other: 'אחר' };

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
  return -1; // no generation in the data (biblical figures, people in a story)
}

export function computeSizes(scene, cfg) {
  const { mode, minD, maxD, manual = {} } = cfg;
  const out = {};
  const speakCount = {};
  for (const b of scene.beats) speakCount[b.speaker] = (speakCount[b.speaker] || 0) + 1;
  const maxCount = Math.max(1, ...Object.values(speakCount));
  for (const v of scene.voices) {
    let d;
    if (v.kind === 'text') { out[v.id] = minD * 0.3; continue; }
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
  const ring = scene.voices.filter((v) => v.kind !== 'heavenly' && v.kind !== 'text' && v.era !== 'stam')
    .sort((a, b) => chronoIndex(a) - chronoIndex(b) || a.id.localeCompare(b.id));
  ring.forEach((v, i) => {
    const ang = -Math.PI / 2 + (i / ring.length) * Math.PI * 2;
    homes[v.id] = polar(R * 0.58, ang);
    parks[v.id] = polar(R * 0.86, ang + Math.PI / ring.length);
  });
  // Written sources (mishna, baraita, verses) are fixed anchors along the lower rim.
  const texts = scene.voices.filter((v) => v.kind === 'text');
  texts.forEach((v, i) => {
    const ang = Math.PI / 2 + (i - (texts.length - 1) / 2) * 0.32;
    homes[v.id] = parks[v.id] = polar(R * 0.95, ang);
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
