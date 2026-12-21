# Fetch Wikidata fields for the sage items selected by tools/wikidata_sages.rq.
# usage: run the .rq at query.wikidata.org and save JSON as items.json, then
#   python tools/fetch_wikidata_sages.py items.json data/people/sources/wikidata-sages.json (wrap the output under "items").
import json,urllib.request,urllib.parse,time,sys
items=[b['item']['value'].split('/')[-1] for b in json.load(open(sys.argv[1]))['results']['bindings']]
FIELDS={
 'he':'?item rdfs:label ?v FILTER(lang(?v)="he")',
 'en':'?item rdfs:label ?v FILTER(lang(?v)="en")',
 'alias':'?item skos:altLabel ?v FILTER(lang(?v)="he")',
 'birth':'?item p:P569/psv:P569 [ wikibase:timeValue ?t ; wikibase:timePrecision ?p ] BIND(CONCAT(STR(?t),"|",STR(?p)) AS ?v)',
 'death':'?item p:P570/psv:P570 [ wikibase:timeValue ?t ; wikibase:timePrecision ?p ] BIND(CONCAT(STR(?t),"|",STR(?p)) AS ?v)',
 'floruit':'?item wdt:P1317 ?v',
 'period':'?item wdt:P2348 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
 'occupation':'?item wdt:P106 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
 'birthPlace':'?item wdt:P19 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
 'deathPlace':'?item wdt:P20 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
 'workPlace':'?item wdt:P937 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
 'hewiki':'?v schema:about ?item ; schema:isPartOf <https://he.wikipedia.org/>',
 'teacher':'?item wdt:P1066 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
 'student':'?item wdt:P802 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
 'father':'?item wdt:P22 ?x . ?x rdfs:label ?v FILTER(lang(?v)="he")',
}
vals=' '.join('wd:'+x for x in items)
out={q:{'qid':q} for q in items}
for f,pat in FIELDS.items():
    q=f'SELECT ?item ?v WHERE {{ VALUES ?item {{ {vals} }} {pat} }}'
    for a in range(4):
        try:
            req=urllib.request.Request('https://query.wikidata.org/sparql',data=urllib.parse.urlencode({'query':q}).encode(),headers={'Accept':'application/sparql-results+json','User-Agent':'sugya-choreography-research/0.1 (academic)'})
            rows=json.load(urllib.request.urlopen(req,timeout=90))['results']['bindings']; break
        except Exception as e:
            print(f,'retry',e,file=sys.stderr); time.sleep(10)
    else: rows=[]
    for r in rows:
        out[r['item']['value'].split('/')[-1]].setdefault(f,[]).append(r['v']['value'])
    print(f,len(rows)); time.sleep(3)
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False,indent=0)
