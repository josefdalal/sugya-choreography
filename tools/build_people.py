#!/usr/bin/env python3
"""Build the sages timeline data (data/people/) from a LOCAL copy of Waxman's girsology_resources
and a saved table of Sefaria's time periods.

Reads only local files; never fetches from Waxman's repository.

    python tools/build_people.py --root girsology_resources/_scan/girsology_resources-main \
        --periods data/people/sefaria-periods.json --out data/people

Inputs (under <root>/main/):
  kg/explorerGraph.json        authorities (id, label, tanna/amora, generation as written), nodes (aliases,
                               free-text generation/region note `g`, degree `d`), edges (relations)
  bio/generatedBioCards.json   Hyman-based bio cards (761)
  bio/generatedBioOntology.json full bio records (relations, places, chronology...), copied verbatim to bio.json
  hyman/index.json             Hyman entries linked to authority ids

Decisions: D18 (generation slots), D19 (Sefaria years per generation), D20 (region from Waxman's own note).
"""
import argparse, json, os, re, datetime

SOURCE = {
    'waxman': 'Girsology, פרופ\' יהושע ווקסמן (girsology_resources: kg/explorerGraph.json, bio/, hyman/). שימוש אקדמי.',
    'hyman': 'אהרן היימן, תולדות תנאים ואמוראים, דרך כרטיסי הביוגרפיה של ווקסמן (toledot-kg).',
    'sefaria': 'Sefaria, תקופות זמן (timePeriod) של דורות חז"ל, דרך https://www.sefaria.org/api/topics',
}

ROMAN = {'tanna': 'T', 'amora': 'A'}


def parse_gen(ag):
    """Waxman's generation string as written -> list of numeric generations it names, and a kind.
    '3' -> [3], 'single'; '1א' -> [1], 'sub'; '3-4' -> [3,4], 'range'; '3/4' -> [3,4], 'either'; '' -> [], 'none'."""
    s = (ag or '').strip()
    if not s:
        return [], 'none'
    m = re.fullmatch(r'(\d+)([אב])', s)
    if m:
        return [int(m.group(1))], 'sub'
    m = re.fullmatch(r'(\d+)\s*([-/])\s*(\d+)', s)
    if m:
        a, b = int(m.group(1)), int(m.group(3))
        return [a, b], ('range' if m.group(2) == '-' else 'either')
    if s.isdigit():
        return [int(s)], 'single'
    return [], 'unparsed'


EY = re.compile(r'Eretz|Israel|Yisrael|Yavneh|Lod|ירושלמי|Yerushalmi', re.I)
BAV = re.compile(r'Babylon', re.I)


def region_of(g):
    """D20: read the region only from Waxman's own free-text note `g`; the note itself is kept verbatim."""
    if not g:
        return None
    b, e = bool(BAV.search(g)), bool(EY.search(g))
    if b and e:
        return 'both'
    if b:
        return 'bavel'
    if e:
        return 'ey'
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True)
    ap.add_argument('--periods', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    main_dir = os.path.join(a.root, 'main')
    load = lambda p: json.load(open(os.path.join(main_dir, p), encoding='utf-8'))

    g = load('kg/explorerGraph.json')
    cards = load('bio/generatedBioCards.json')['entries']
    onto = load('bio/generatedBioOntology.json')
    hyman = load('hyman/index.json')
    periods = {k: v for k, v in json.load(open(a.periods, encoding='utf-8')).items() if not k.startswith('_')}

    nodes = g['nodes']
    by_id = {n['id']: n for n in nodes}
    auth_ids = {x['id'] for x in g['authorities']}

    hy = {}
    for e in hyman['entries']:
        for aid in e.get('authorityIds') or []:
            hy.setdefault(str(aid), []).append({'id': e['id'], 'name': e['name'], 'sourceKinds': e.get('sourceKinds')})

    sages = []
    for x in g['authorities']:
        n = by_id.get(x['id'], {})
        gens, kind = parse_gen(x.get('ag'))
        card = cards.get(x['id'])
        rec = {
            'id': x['id'], 'l': x['l'], 'en': x.get('en'), 'k': x.get('k'),
            'at': x.get('at'), 'ag': x.get('ag'),          # verbatim
            'gens': gens, 'genKind': kind,                 # D18, parsed from ag
            'g': n.get('g'),                               # Waxman's free-text note, verbatim
            'region': region_of(n.get('g')),               # D20
            'al': n.get('al') or [],
            'd': n.get('d'),                               # degree in Waxman's explorer graph (null: not a graph node)
            'inGraph': x['id'] in by_id,
        }
        for extra in ('collective', 'st'):
            if extra in n:
                rec[extra] = n[extra]
        if card:
            rec['bio'] = {'slug': card['slug'], 'sourceStatus': card['sourceStatus'],
                          'places': card.get('places') or {}, 'chronology': card.get('chronology') or {},
                          'chronologyStatus': card.get('chronologyStatus')}
        if x['id'] in hy:
            rec['hyman'] = hy[x['id']]
        sages.append(rec)

    # Edges of Waxman's explorer graph that touch an authority. Both ends authorities -> `edges`;
    # one end something else (a place, an office, an unlinked person) -> `edgesOther`, with that end's label.
    preds = g['predicates']
    edges, other = [], []
    for s, t, p, w in g['edges']:
        ns, nt = nodes[s], nodes[t]
        ins, intg = ns['id'] in auth_ids, nt['id'] in auth_ids
        if ins and intg:
            edges.append([ns['id'], nt['id'], preds[p], w])
        elif ins or intg:
            me, it = (ns, nt) if ins else (nt, ns)
            other.append([me['id'], 'out' if ins else 'in', preds[p], w, it['id'], it['l'], it['k']])

    # Sefaria periods per code, verbatim, plus our parse of the CE years for the axis labels (D19).
    def years(p):
        en = (p.get('yearRange') or {}).get('en') or ''
        nums = [int(v) for v in re.findall(r'(\d+)', en)]
        bce = 'BCE' in en
        if len(nums) != 2:
            return None
        y0, y1 = nums
        return [-y0, -y1] if bce else [y0, y1]
    for p in periods.values():
        p['years'] = years(p)

    os.makedirs(a.out, exist_ok=True)
    out = {
        'format': 'sugya-choreography/people@1',
        'generated': datetime.date.today().isoformat(),
        'sources': SOURCE,
        'waxmanGeneratedAt': g.get('generatedAt'),
        'decisions': ['D18', 'D19', 'D20'],
        'counts': {'sages': len(sages), 'edges': len(edges), 'edgesOther': len(other)},
        'sefariaPeriods': periods,
        'sages': sages,
        'edges': edges,
        'edgesOther': other,
    }
    with open(os.path.join(a.out, 'sages.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    # Full Hyman-based bio records, verbatim, loaded only when a sage is opened.
    with open(os.path.join(a.out, 'bio.json'), 'w', encoding='utf-8') as f:
        json.dump({'source': onto.get('source'), 'generatedAt': onto.get('generatedAt'), 'entries': onto['entries']},
                  f, ensure_ascii=False, separators=(',', ':'))
    print(out['counts'])


if __name__ == '__main__':
    main()
