// Scene model: voices, sizes, home positions, and the role vocabulary.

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

export const ERA_LABELS = { tanna: 'תנא', amora: 'אמורא', stam: 'סתמא', text: 'מקור כתוב', other: 'ללא דור בנתונים' };

// Waxman's party types (interactions/<sugya>.json parties[].type), in his terms.
export const TYPE_LABELS = {
  sage: 'חכם (sage)', group: 'קבוצה (group)', text: 'טקסט (text)',
  unnamed_person: 'אדם לא בשם (unnamed_person)', anonymous_voice: 'קול אנונימי (anonymous_voice)',
};

const plainText = (h) => (h || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// scene@3 -> the app's working model. Nothing here decides anything: every field is read
// from Waxman's record (edges, endpoints, parties, name markers). See D1, D2.
export function prepare(raw) {
  if (raw.format !== 'sugya-choreography/scene@3') return raw;
  const w = raw.waxman;
  const segs = w.segments.map((sg) => ({ ...sg, plain: plainText(sg.he) }));
  const segOrder = new Map(segs.map((sg, i) => [sg.id, i]));
  const byLabel = {};
  for (const v of raw.voices) for (const l of v.labels || [v.label]) byLabel[l] = v.id;
  const idOf = (label, aid) => (aid ? 'a' + aid : byLabel[label] || label);
  const voices = raw.voices.map((v) => {
    const m = v.marker || {};
    // Ring placement: the value the importer chose by a fixed, logged order (D27), with its source.
    // Waxman is the reference for the coding; knowledge of who and when comes with its source.
    const pl = v.placement || (m.sageType ? { era: m.sageType, generation: m.generation, source: 'waxman:marker' } : null);
    const era = v.type === 'text' ? 'text'
      : pl?.era === 'tanna' || pl?.era === 'amora' ? pl.era
      : String(v.label).startsWith('stam:') ? 'stam' : 'other';
    const kind = { unnamed_person: 'unnamed', anonymous_voice: 'anonymous' }[v.type] || v.type;
    return {
      // Hebrew display only for the anonymous Gemara's English token; his label is kept beside it
      id: v.id, name_he: v.label === 'stam:gemara' ? 'סתמא' : v.name, label: v.label, labels: v.labels, type: v.type, kind, era,
      generation: pl?.generation ?? null, genSource: pl?.source || null, knowledge: v.knowledge || [],
      // a tanna or amora whose generation no source gives: generation unknown, which is not the
      // same as a voice that has no generation at all (Bat Kol). Own ring and own colour (D28).
      genUnknown: (pl?.era === 'tanna' || pl?.era === 'amora') && !pl?.generation,
      authorityId: v.authorityId ?? null,
      name_en: m.fullName || '', lexName: m.nameHe || '', title: m.title || '', hyman: v.hyman || [],
    };
  });
  const edges = [...w.edges].sort((a, b) =>
    (segOrder.get(a.segmentIds?.find((x) => segOrder.has(x))) ?? 1e9) - (segOrder.get(b.segmentIds?.find((x) => segOrder.has(x))) ?? 1e9) || a.index - b.index);
  const beats = edges.map((e) => {
    const segment = e.segmentIds?.find((x) => segOrder.has(x)) || segs[0]?.id;
    const [ag, pa] = e.endpoints || [];
    return {
      id: 'e' + e.index, edgeIndex: e.index, segment,
      role: e.predicate, stance: e.stance, certainty: e.certainty,
      speaker: idOf(e.agent, ag), to: e.patient ? [idOf(e.patient, pa)] : [],
      cue: e.cueHe || '', about: e.about || '', proposed: e.proposedPredicate || '',
      text: segs[segOrder.get(segment)]?.plain || '', edge: e,
    };
  });
  return {
    ...raw, voices, beats, segments: segs,
    source: { credit: raw.credit, waxman: { ...w.sugya, outsideWindow: w.outsideWindow, moves: w.moves, extras: w.extras, parties: w.parties } },
  };
}

export const SIZE_MODES = {
  era: 'לפי תקופה (תנא / אמורא / סתמא)',
  generation: 'לפי דור (רציף, מוקדם = גדול)',
  activity: 'לפי מספר קשתות יוצאות בסצנה',
  uniform: 'אחיד',
  manual: 'ידני',
};

// Chronological index used for ordering and for the generation size mode.
// A tanna or amora with no generation in any source gets no index: null, never a made-up
// generation. Callers place it with the voices that have no generation (D16, D28).
export function chronoIndex(v) {
  if (v.era === 'tanna') return v.generation ? v.generation : null;
  if (v.era === 'amora') return v.generation ? 6 + v.generation : null;
  if (v.era === 'stam') return 15;
  return null; // no generation in any source we hold: the outer ring (D16)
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
      const ci = chronoIndex(v);
      const t = ci == null ? 0.5 : (ci - 1) / 14; // no generation: middle size, not a generation (D28)
      d = maxD - (maxD - minD) * Math.max(0, Math.min(1, t));
    } else if (mode === 'activity') {
      d = minD + (maxD - minD) * ((speakCount[v.id] || 0) / maxCount);
    } else d = (minD + maxD) / 2;
    out[v.id] = d / 2; // radius
  }
  return out;
}

// Apply the user's local edits (speaker, targets, role, motion) to a scene.
export function applyEdits(scene, edits) {
  const s = structuredClone(scene);
  for (const b of s.beats) Object.assign(b, edits.beats?.[b.id] || {});
  return s;
}
