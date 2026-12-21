#!/usr/bin/env python3
"""Seder HaDorot (Yechiel Heilprin), part 1 "Seder Yemot Olam" (Almanac), as a dated layer (D25).

Sefaria serves the Almanac as one section per Hebrew year (AM); years with no entry return 404.
This tool
  1. fetches the sections for a year range from the Sefaria API (cached raw in data/people/sources/),
  2. proposes, for each paragraph, the sage it is about: the paragraph's opening words matched
     against Waxman's labels and aliases (data/people/sages.json). Only the opening is used: in the
     Almanac a paragraph opens with its subject ("רפרם מת ד"א ר"ג"). Names mentioned later in a
     paragraph are not matched.
Nothing is decided: every link is a proposal with its tier, the paragraph text is kept verbatim,
and the year is Heilprin's (the section number). CE = AM - 3760, or AM - 3761 before CE 1 (no year 0) (the Hebrew year starts in the
autumn, so the event may fall in CE year - 1; kept as the AM year, shown as CE).

Usage: python3 tools/build_seder_hadorot.py [--from 3560] [--to 4300] [--refetch]
"""
import argparse, json, re, time, urllib.error, urllib.request, concurrent.futures as cf
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'data/people/sources/seder-hadorot-almanac.json'
OUT = ROOT / 'data/people/seder-hadorot.json'
API = 'https://www.sefaria.org/api/v3/texts/Seder_HaDorot,_Almanac.{}?version=hebrew'

NIK = re.compile('[\u0591-\u05C7]')
def P(s):
    s = NIK.sub('', s or '')
    s = re.sub(r'[^\u05d0-\u05ea ]', ' ', s)
    return ' '.join(s.split())

# abbreviations at the head of a paragraph, expanded only to try a match; the text itself is kept
ABBR = [('ר ', ['רבי ', 'רב ', 'רבן ']), ('ריב ז', ['רבן יוחנן בן זכאי']), ('ר ע ', ['רבי עקיבא ']), ('ר מ ', ['רבי מאיר ']), ('רשב ג', ['רבן שמעון בן גמליאל']), ('רשב י', ['רבי שמעון בן יוחאי'])]
PATRON = {'בן', 'בר', 'ברי', 'בריה', 'ברבי', 'בנו', 'הג', 'השני', 'השלישי', 'תוספאה', 'קמא', 'הזקן'}
COMMON_WORDS = {'אחר', 'תודה'}  # Waxman names that are also ordinary words opening a sentence
EVENTS = [('נולד', 'birth'), ('מת', 'death'), ('נפטר', 'death'), ('נהרג', 'death'), ('נתמנה', 'appointment'),
          ('מלך', 'reign'), ('קבל', 'received'), ('נעשה', 'appointment'), ('עלה', 'moved'), ('ירד', 'moved')]

def fetch_one(y):
    for a in range(4):
        try:
            d = json.load(urllib.request.urlopen(API.format(y), timeout=30))
            v = (d.get('versions') or [None])[0]
            return y, ({'ref': d.get('ref'), 'heRef': d.get('heRef'), 'version': v.get('versionTitle'), 'text': v.get('text')} if v else None)
        except urllib.error.HTTPError as e:
            if e.code == 404: return y, None
        except Exception:
            pass
        time.sleep(2 * (a + 1))
    raise SystemExit(f'fetch failed for {y}')

def strip_tags(t): return re.sub('<[^>]+>', '', t)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--from', dest='y0', type=int, default=3560)
    ap.add_argument('--to', dest='y1', type=int, default=4300)
    ap.add_argument('--refetch', action='store_true')
    a = ap.parse_args()
    if RAW.exists() and not a.refetch:
        raw = json.loads(RAW.read_text())
    else:
        with cf.ThreadPoolExecutor(6) as ex:
            got = dict(ex.map(fetch_one, range(a.y0, a.y1 + 1)))
        raw = {'source': 'Sefaria API, Seder HaDorot, Almanac (סדר ימות עולם)', 'api': API, 'fetched': time.strftime('%Y-%m-%d'),
               'range': [a.y0, a.y1], 'years': {str(y): v for y, v in sorted(got.items()) if v}}
        RAW.write_text(json.dumps(raw, ensure_ascii=False, indent=0))

    S = json.loads((ROOT / 'data/people/sages.json').read_text())['sages']
    # Waxman's labels carry his disambiguators: an ordinal ("רבי עקיבא א׳ (בן יוסף)") and a parenthesis.
    # Three keys per sage, strongest first: label with the parenthesis read as words, label without the
    # parenthesis (several sages may share it: then the proposal lists them all), and his aliases.
    ORD = re.compile(r"\s[\u05d0-\u05ea][׳']\s*(?=\(|$)")
    def keys(l):
        l = NIK.sub('', l)
        base = ORD.sub(' ', l)
        return P(base.replace('(', ' ').replace(')', ' ')), P(re.sub(r'\([^)]*\)', ' ', base))
    tables = {'label': {}, 'core': {}, 'alias': {}}
    for s in S:
        full, core = keys(s['l'])
        if full: tables['label'].setdefault(full, set()).add(s['id'])
        if core: tables['core'].setdefault(core, set()).add(s['id'])
        for x in s.get('al') or []:
            x = P(x)
            if x: tables['alias'].setdefault(x, set()).add(s['id'])
    TITLES = {'רבי', 'רב', 'רבן', 'מר'}  # a title alone is not a name

    def head_match(p):
        cands = [p] + [rep + p[len(ab):] for ab, reps in ABBR if p.startswith(ab) for rep in reps]
        found = []
        for rank, (tier, table) in enumerate(tables.items()):
            for c in cands:
                for n, ids in table.items():
                    if n not in TITLES and (c + ' ').startswith(n + ' '):
                        found.append((len(n), -rank, tier, n, ids, c != p))
        if not found: return None
        L, r, tier, n, ids, exp = max(found, key=lambda f: (f[0], f[1]))
        ids = set().union(*[f[4] for f in found if f[3] == n and f[2] == tier])
        return tier, n, sorted(ids, key=int), exp

    entries, linked = [], 0
    for ys, v in raw['years'].items():
        y = int(ys); t = v['text']
        paras = t if isinstance(t, list) else [t]
        for i, para in enumerate(paras):
            if isinstance(para, list): para = ' '.join(map(str, para))
            text = strip_tags(para)
            p = P(text)
            m = head_match(p)
            e = {'am': y, 'ce': y - 3760 if y > 3760 else y - 3761, 'ref': f"{v['ref']}:{i + 1}", 'text': text}
            if m:
                tier, name, ids, expanded = m
                rest = p[len(name):].split()[:6]
                ev = next((k for w in rest for word, k in EVENTS if w == word), None)
                nxt = (p[len(name):].split() or [''])[0]
                # the text goes on with a patronymic or a by-name, so Waxman's shorter name may be a different sage
                partial = nxt in PATRON or name in COMMON_WORDS
                e['proposal'] = {'name': name, 'tier': tier, 'ids': ids, 'ambiguous': len(ids) > 1, 'partial': partial, 'nextWord': nxt,
                                 'viaAbbreviation': expanded, 'event': ev or 'mentioned', 'eventWord': next((w for w in rest if any(w == x for x, _ in EVENTS)), None)}
                linked += 1
            entries.append(e)
    out = {'format': 'seder-hadorot@1', 'decision': 'D25',
           'source': {'work': 'סדר הדורות, יחיאל היילפרין', 'part': 'סדר ימות עולם', 'witness': 'Warsaw 1878-1882 (via Sefaria)',
                      'url': 'https://www.sefaria.org/Seder_HaDorot%2C_Almanac'},
           'note': 'השנה היא של היילפרין (מספר הסעיף בספריא = שנה לבריאה). הקישור לחכם הוא הצעה לפי פתיחת הפסקה מול הלקסיקון של ווקסמן.',
           'counts': {'years': len(raw['years']), 'paragraphs': len(entries), 'proposed': linked},
           'entries': entries}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=0))
    print(out['counts'])

if __name__ == '__main__':
    main()
