#!/usr/bin/env python3
"""Cross-walk from Waxman's sages to Sefaria and Wikidata (D21-D23).

    python tools/build_crosswalk.py

Identity stays Waxman's. A Sefaria topic or a Wikidata item is attached to a Waxman authority
only as a *proposed* match, made by exact Hebrew name: Waxman's label or one of his aliases equals
one of the other source's Hebrew titles/labels/aliases, after removing nikkud, quotes and
brackets. Every match records the name it matched on and whether it is unique. A name that
points to more than one Waxman authority is kept as an ambiguous candidate list and is not used
for placement. Nothing is merged; each source's values stay as that source wrote them.
"""
import json, re, collections, os

D = 'data/people'
def P(s):
    """Compare names without nikkud and punctuation (D21)."""
    s = re.sub(r"[\u0591-\u05C7]", '', s or '')
    return re.sub(r"\s+", ' ', re.sub(r"['\"׳״()\[\]\-,.]", ' ', s)).strip()



def main():
    sg = json.load(open(f'{D}/sages.json', encoding='utf-8'))
    sef = json.load(open(f'{D}/sources/sefaria-talmudic-people.json', encoding='utf-8'))['people']
    wd = json.load(open(f'{D}/sources/wikidata-sages.json', encoding='utf-8'))['items']
    periods = {k: v for k, v in json.load(open(f'{D}/sefaria-periods.json', encoding='utf-8')).items() if not k.startswith('_')}

    # Two tiers (D21): a match on Waxman's own label wins; his aliases are used only when no label matches,
    # and such a match is marked weak (short aliases like "רבא" or "ר' אבא" are shared by several sages).
    lab, ali = collections.defaultdict(set), collections.defaultdict(set)
    for s in sg['sages']:
        if P(s['l']):
            lab[P(s['l'])].add(s['id'])
        for n in s['al']:
            if P(n):
                ali[P(n)].add(s['id'])

    def match(names):
        for tier, ix in (('label', lab), ('alias', ali)):
            hits = collections.defaultdict(list)
            for n in names:
                for aid in ix.get(P(n), ()):
                    hits[aid].append(n)
            if hits:
                return tier, hits
        return None, {}

    by = collections.defaultdict(lambda: {'sefaria': [], 'wikidata': []})
    stats = collections.Counter()
    unmatched = {'sefaria': [], 'wikidata': []}

    for slug, x in sef.items():
        he = [t['text'] for t in x.get('titles') or [] if t.get('lang') == 'he']
        tier, hits = match(he)
        if not hits:
            stats['sefaria_unmatched'] += 1
            unmatched['sefaria'].append({'slug': slug, 'he': he[:3]})
            continue
        uniq = len(hits) == 1
        stats[f'sefaria_{tier}_' + ('unique' if uniq else 'ambiguous')] += 1
        gen = ((x.get('properties') or {}).get('generation') or {}).get('value')
        for aid, on in hits.items():
            by[aid]['sefaria'].append({
                'slug': slug, 'tier': tier, 'unique': uniq, 'matchedOn': on,
                'onPrimary': P((x.get('primaryTitle') or {}).get('he')) in {P(n) for n in on}, 'candidates': None if uniq else sorted(hits),
                'he': he, 'en': (x.get('primaryTitle') or {}).get('en'),
                'generation': gen, 'timePeriod': x.get('timePeriod'),
                'links': {k: v.get('value') for k, v in (x.get('properties') or {}).items() if k.endswith('Link')},
                'numSources': x.get('numSources'),
                'description': ((x.get('description') or {}).get('he') or (x.get('description') or {}).get('en')),
            })

    for q, x in wd.items():
        names = (x.get('he') or []) + (x.get('alias') or [])
        tier, hits = match(names)
        if not hits:
            stats['wikidata_unmatched'] += 1
            unmatched['wikidata'].append({'qid': q, 'he': (x.get('he') or [None])[0]})
            continue
        uniq = len(hits) == 1
        stats[f'wikidata_{tier}_' + ('unique' if uniq else 'ambiguous')] += 1
        for aid, on in hits.items():
            rec = {k: v for k, v in x.items()}
            rec.update({'onPrimary': P((x.get('he') or [''])[0]) in {P(n) for n in on}, 'tier': tier, 'unique': uniq, 'matchedOn': on, 'candidates': None if uniq else sorted(hits)})
            by[aid]['wikidata'].append(rec)

    # One Waxman authority can receive several external entities (vocalised variants collapse, e.g.
    # "רַבָּא" and "רָבָא"). The one whose *primary* name matched is marked best; if that does not
    # settle it, all stay, marked shared. Only `best` matches feed checks and the timeline (D21).
    for aid, m in by.items():
        for src in ('sefaria', 'wikidata'):
            rs = [r for r in m[src] if r['unique']]
            for r in m[src]:
                r['best'] = False
            if len(rs) == 1:
                rs[0]['best'] = True
            elif rs:
                prim = [r for r in rs if r['onPrimary'] and r['tier'] == 'label']
                if len(prim) == 1:
                    prim[0]['best'] = True
                for r in rs:
                    r['shared'] = True
    stats_best = collections.Counter(src for m in by.values() for src in ('sefaria', 'wikidata') for r in m[src] if r['best'])

    # Cross-check: Waxman's generation against the matched Sefaria generation (unique matches only).
    gcheck = collections.Counter()
    disagree = []
    BY_ID = {s['id']: s for s in sg['sages']}
    for aid, m in by.items():
        s = BY_ID[aid]
        for r in m['sefaria']:
            if not r['best'] or not r['generation']:
                continue
            mine = {('T' if s['at'] == 'tanna' else 'A') + str(n) for n in s['gens']} if s['at'] in ('tanna', 'amora') else set()
            theirs = set(re.split(r'/', r['generation']))
            if not mine:
                k = 'waxman_no_generation'
            elif mine == theirs:
                k = 'same'
            elif mine & theirs:
                k = 'overlap'
            else:
                k = 'different'
            gcheck[k] += 1
            r['generationCheck'] = k
            if k != 'same':
                disagree.append({'id': aid, 'l': s['l'], 'waxman': s['ag'], 'waxmanType': s['at'], 'sefaria': r['generation'], 'slug': r['slug'], 'check': k})

    out = {
        'format': 'sugya-choreography/crosswalk@1',
        'decisions': ['D21', 'D22', 'D23'],
        'stats': dict(stats), 'bestMatches': dict(stats_best), 'generationCheck': dict(gcheck),
        'byAuthority': by, 'generationDisagreements': disagree, 'unmatched': unmatched,
    }
    json.dump(out, open(f'{D}/crosswalk.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(dict(stats), dict(gcheck), len(by))


if __name__ == '__main__':
    main()
