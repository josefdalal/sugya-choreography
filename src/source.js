// Which words of the source belong to each act (D44). The coding gives every edge a cue, the words it
// rests on. The part of an act runs from its cue to the next cue in the same segment, or to its end.
const bare = (w) => w.replace(/[\u0591-\u05C7]/g, '').replace(/[^\u05D0-\u05EA]/g, '');
const list = (s) => s.split(/\s+/).map(bare).filter(Boolean);

// where the cue begins among the segment's words: the longest run of its first words, at or after `from` when it can be
function find(words, cue, from) {
  const parts = cue.split(/\.{2,}|…/).map(list).filter((p) => p.length);
  for (const p of parts) for (let skip = 0; skip < Math.min(3, p.length); skip++) {
    const c = p.slice(skip);
    for (let n = c.length; n >= Math.min(2, p.length); n--) {
      const hits = [];
      for (let i = 0; i + n <= words.length; i++) if (c.slice(0, n).every((w, k) => words[i + k] === w)) hits.push(i);
      if (hits.length) return hits.find((i) => i >= from) ?? hits[0];
    }
  }
  return -1;
}

export function readings(segments, acts) {
  const out = segments.map((s) => ({ id: s.id, words: s.he.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean) }));
  const by = Object.fromEntries(out.map((s, i) => [s.id, { ...s, i, bare: s.words.map(bare), last: 0 }]));
  const parts = acts.map((a) => {
    const s = by[a.segment];
    if (!s) return null;
    const at = find(s.bare, a.cueHe || '', s.last);
    if (at >= 0) s.last = at;
    return { seg: s.i, from: at, found: at >= 0 };
  });
  parts.forEach((p) => {
    if (!p) return;
    if (!p.found) { p.from = 0; p.to = out[p.seg].words.length; return; } // no cue in the text: the whole segment
    const next = parts.filter((q) => q?.found && q.seg === p.seg && q.from > p.from).map((q) => q.from);
    p.to = Math.min(out[p.seg].words.length, ...next);
  });
  return { segments: out, parts };
}
