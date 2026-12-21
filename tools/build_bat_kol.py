"""
Bat Kol across the Bavli: one entity, read across every sugya where it appears.

Reads a LOCAL copy of Waxman's girsology_resources (never fetched, never committed) and the
scan made on the user's machine (girsology_resources/_scan/bat_kol_scan.json), and writes
our own derived, fixed files:

  data/entities/bat-kol/entity.json   the entity: events (coded), mentions (uncoded), groups
  data/entities/bat-kol/events.csv    one row per coded edge where Bat Kol is a party
  data/entities/bat-kol/mentions.csv  one row per segment that says "בת קול" but has no such edge
  data/scenes/bk/<id>.json            one scene per coded sugya, cut by one window rule
  data/scenes/index.json              scene list (grouped)

Two layers are kept apart on purpose:
  - Waxman's coding: who/whom/predicate/stance/certainty, used as is.
  - Waxman's discourse roles (discourse_roles.json, dr-tax-1) of the sentence that says Bat Kol:
    the primary classification of every event and mention (D17). His layer is unreviewed; so is ours.
  - Ours: the window rule, a secondary keyword function, parallel groups (text similarity),
    and the outcome flag (only from explicit challenge/question edges).
Identity is Waxman's: voices are his authorities (interaction_endpoints), see D15.
Every field that is ours says so in the output.

usage: python3 tools/build_bat_kol.py --root <folder containing main/> --scan <bat_kol_scan.json>
"""
import argparse
import csv
import json
import re
from pathlib import Path

from import_girsology import build_scene, seg_key

WINDOW = 2  # segments before the first and after the last Bat Kol segment, inside the sugya
NIKKUD = re.compile(r"[\u0591-\u05C7]")
BK = re.compile(r"(בת[ -]?קול|בת[ -]?קלא|ברת[ -]?קלא)")

MASECHET_HE = {
    "avodah_zarah": "עבודה זרה", "bava_batra": "בבא בתרא", "bava_metzia": "בבא מציעא", "berakhot": "ברכות",
    "chagigah": "חגיגה", "chullin": "חולין", "eruvin": "עירובין", "gittin": "גיטין", "horayot": "הוריות",
    "keritot": "כריתות", "ketubot": "כתובות", "makkot": "מכות", "megillah": "מגילה", "menachot": "מנחות",
    "moed_katan": "מועד קטן", "pesachim": "פסחים", "rosh_hashanah": "ראש השנה", "sanhedrin": "סנהדרין",
    "shabbat": "שבת", "sotah": "סוטה", "taanit": "תענית", "yevamot": "יבמות", "yoma": "יומא",
}

# Our reading of what Bat Kol does in a passage, by keyword. Ordered: first match wins.
FUNCTIONS = [
    ("doctrine", "עמדה כלפיה: אין משגיחין", re.compile(r"(אין|לא) (משגיחין|משגח|משגיח) ב?בת קול")),
    ("epoch", "סמן זמן: לפני ואחרי בת הקול", re.compile(r"(קודם|לאחר) בת קול|דהא (נפקא|נפיק|יצתה) בת קול")),
    ("evidence", "עדות: משיאין על פיה", re.compile(r"על פי בת קול")),
    ("succession", "אחרי הנביאים", re.compile(r"נביאים|רוח הקודש")),
    ("recurring", "קבועה: בכל יום", re.compile(r"בכל יום.{0,20}בת קול|בת קול יוצאת")),
    ("ruling", "הכרעה בהלכה", re.compile(r"הלכה כ")),
    ("heard", "נשמעת לאדם", re.compile(r"שמע(תי|ו)? (ה)?בת (קול|קלא)|שמע ההוא גברא")),
    ("announce", "יוצאת ומכריזה", re.compile(r"(יצתה|יצאה|יצאת|נפקא|נפלה|נתנה) (ה)?בת (קול|קלא)|נתנה עליה[םן] בת קול|בת קול (ו)?אמרה")),
]


# What a scene holds toward Bat Kol (D29): descriptive, scene level, from explicit edges only.
SCENE_FINDING = {
    "challenge": "בחלון נמצאה קשת קושיה אליה",
    "inquire": "בחלון נמצאה קשת שאלה אליה",
    "none": "בחלון לא נמצאה קשת קושיה או שאלה אליה",
}


def plain(s):
    return re.sub(r"\s+", " ", NIKKUD.sub("", re.sub(r"<[^>]+>", "", s or ""))).strip()


_DR = {}


def discourse_role(root, mas, seg):
    """Waxman's discourse role for the span of this segment that says Bat Kol (D17)."""
    daf = seg["daf"]
    if (mas, daf) not in _DR:
        f = root / "main" / mas / daf / "discourse_roles.json"
        _DR[(mas, daf)] = json.loads(f.read_text("utf-8")) if f.exists() else None
    d = _DR[(mas, daf)]
    if d is None:
        return {"drRole": "", "drRole_he": "", "drFamily": "", "drConf": "", "drReviewed": "", "drAgree": "",
                "drAlt": "", "drSpeaker": "", "drSpan": "", "drNote": "no discourse_roles.json for this daf in the local copy",
                "drTaxonomy": ""}
    best = None
    for st in d.get("sentences", []):
        for sp in st.get("spans", []):
            if sp.get("seg") != seg.get("sentenceId"):
                continue
            hit = bool(BK.search(plain(sp.get("text", ""))))
            if best is None or (hit and not best[2]):
                best = (st, sp, hit)
    if best is None:
        return {"drRole": "", "drRole_he": "", "drFamily": "", "drConf": "", "drReviewed": "", "drAgree": "",
                "drAlt": "", "drSpeaker": "", "drSpan": "", "drNote": "Waxman marks no span in this sentence",
                "drTaxonomy": d.get("taxonomy", "")}
    st, sp, hit = best
    r = d.get("roles", {}).get(st.get("role"), {})
    return {"drRole": st.get("role", ""), "drRole_he": r.get("he", ""), "drFamily": r.get("family", ""),
            "drConf": st.get("conf", ""), "drReviewed": st.get("reviewed", ""), "drAgree": st.get("agree", ""),
            "drAlt": st.get("alt", ""), "drSpeaker": st.get("speaker", ""), "drSpan": plain(sp.get("text", "")),
            "drNote": "" if hit else "the marked span in this sentence does not itself contain the words Bat Kol",
            "drTaxonomy": d.get("taxonomy", "")}


def function_of(text):
    for key, he, rx in FUNCTIONS:
        if rx.search(text):
            return key, he
    return "other", "אחר"


def grams(s, n=4):
    s = re.sub(r"[^\u05D0-\u05EA ]", "", s)
    return {s[i:i + n] for i in range(max(0, len(s) - n + 1))}


def group_parallels(items, threshold=0.28):
    """Union-find on 4-gram Jaccard of the text around Bat Kol. Ours, not Waxman's."""
    parent = list(range(len(items)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    G = [grams(x["_ctx"]) for x in items]
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            if items[i]["sugya"] == items[j]["sugya"]:
                continue
            a, b = G[i], G[j]
            if a and b and len(a & b) / len(a | b) >= threshold:
                parent[find(i)] = find(j)
    roots = {}
    for i in range(len(items)):
        roots.setdefault(find(i), []).append(i)
    k = 0
    for members in roots.values():
        if len({items[i]["sugya"] for i in members}) < 2:
            continue
        k += 1
        for i in members:
            items[i]["parallelGroup"] = f"P{k}"


def context(seg_text):
    """The sentence around the first Bat Kol mention: what parallels are compared on."""
    m = BK.search(seg_text)
    if not m:
        return seg_text[:160]
    return seg_text[max(0, m.start() - 70): m.end() + 110]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True, type=Path)
    ap.add_argument("--scan", required=True, type=Path)
    ap.add_argument("--repo", default=Path(__file__).resolve().parent.parent, type=Path)
    a = ap.parse_args()
    scan = json.loads(a.scan.read_text("utf-8"))
    out_ent = a.repo / "data" / "entities" / "bat-kol"
    out_sc = a.repo / "data" / "scenes" / "bk"
    out_ent.mkdir(parents=True, exist_ok=True)
    out_sc.mkdir(parents=True, exist_ok=True)

    events, mentions, scenes_index = [], [], []
    extra_mentions = []  # Bat Kol in the text of a coded sugya with no edge of hers there (D30)
    for c in scan["coded"]:
        linked, window_of = set(), {}  # segments with an edge where Bat Kol is a party; segment -> scene
        mas, sugya = c["masechet"], c["sugya"]
        sug = json.loads((a.root / "main" / mas / "interactions" / f"{sugya}.json").read_text("utf-8"))
        seg_ids = [s["id"] for s in sug["segments"]]
        seg_he = {s["id"]: plain(s.get("he", "")) for s in sug["segments"]}
        seg_obj = {s["id"]: s for s in sug["segments"]}
        # one scene per cluster of coded Bat Kol segments: a window of ±WINDOW around each,
        # windows that touch are merged, distant ones become separate scenes
        pos = sorted({seg_ids.index(x) for x in c["edgeSegs"]})
        clusters = []
        for p_ in pos:
            if clusters and p_ - clusters[-1][1] <= 2 * WINDOW + 1:
                clusters[-1][1] = p_
            else:
                clusters.append([p_, p_])
        covered = set()
        for k, (q0, q1) in enumerate(clusters):
            i0, i1 = max(0, q0 - WINDOW), min(len(seg_ids) - 1, q1 + WINDOW)
            covered.update(seg_ids[i0:i1 + 1])
            for x in seg_ids[i0:i1 + 1]:
                window_of.setdefault(x, None)
            frm, to = seg_ids[i0].split(".", 1)[1], seg_ids[i1].split(".", 1)[1]
            daf = seg_ids[q0].split(".")[1]
            sid = "bk-" + sugya.replace("_", "-").replace(".", "-") + (f"-{k + 1}" if len(clusters) > 1 else "")
            for x in seg_ids[i0:i1 + 1]:
                window_of[x] = sid
            title = f"בת קול · {MASECHET_HE.get(mas, mas)} {daf}"
            scene = build_scene(a.root, mas, sugya, frm, to, sid, title)
            scene["entity"] = "bat-kol"
            scene["window"] = {"rule": f"each coded Bat Kol segment ±{WINDOW}, inside the sugya (ours)", "from": frm, "to": to}
            (out_sc / f"{sid}.json").write_text(json.dumps(scene, ensure_ascii=False, indent=1), "utf-8")
            V = {v["id"]: v for v in scene["voices"]}
            by_label = {l: v["id"] for v in scene["voices"] for l in v.get("labels", [v["label"]])}

            def vid(label, aid):
                return f"a{aid}" if aid else by_label.get(label, label)
            bk = next((v for v in scene["voices"] if any(BK.search(l) for l in v.get("labels", [v["label"]]))), None)
            bk_id = bk and bk["id"]
            win = {x["id"] for x in scene["waxman"]["segments"]}
            edges = []
            for e in scene["waxman"]["edges"]:
                ag, pa = e.get("endpoints") or [None, None]
                edges.append({"e": e, "speaker": vid(e["agent"], ag), "to": vid(e["patient"], pa) if e.get("patient") else None,
                              "segment": next((x for x in e.get("segmentIds", []) if x in win), "")})
            # What the scene holds toward Bat Kol, only from explicit edges, said as what was found
            # in this window, never as what happened to her words (D29, replaces D8). A challenge
            # edge is not a rejection: in Bava Batra 58a she answers the difficulty.
            against = [b for b in edges if b["to"] == bk_id and b["e"]["predicate"].startswith("challenge")]
            asked = [b for b in edges if b["to"] == bk_id and b["e"]["predicate"].startswith("inquire")]
            finding_key = "challenge" if against else "inquire" if asked else "none"
            scene_finding = SCENE_FINDING[finding_key]
            n_events = 0
            for b in edges:
                if bk_id not in (b["speaker"], b["to"]):
                    continue
                linked.add(b["segment"])
                e = b["e"]
                role = "agent" if b["speaker"] == bk_id else "patient"
                other = b["to"] if role == "agent" else b["speaker"]
                ov = V.get(other, {})
                pl = ov.get("placement") or {}  # with its source (D27)
                txt = seg_he.get(b["segment"], "")
                fkey, fhe = function_of(txt)
                events.append({
                    "id": f"{sid}:e{e['index']}", "scene": sid, "sugya": sugya, "masechet": mas,
                    "masechet_he": MASECHET_HE.get(mas, mas), "daf": b["segment"].split(".")[1],
                    "segment": b["segment"], "batKolIs": role, "batKolLabel": bk["label"], "batKolType": bk["type"],
                    "predicate": e["predicate"], "family": e["predicate"].split(".")[0],
                    "stance": e.get("stance"), "certainty": e.get("certainty"),
                    "counterpart": ov.get("name", other), "counterpartLabel": e["patient"] if role == "agent" else e["agent"],
                    "counterpartId": other, "counterpartAuthorityId": ov.get("authorityId") or "",
                    "counterpartType": ov.get("type", ""), "era": pl.get("era", ""), "generation": pl.get("generation"),
                    "generationSource": pl.get("source", ""),
                    "cue": e.get("cueHe", ""), "about": e.get("about", ""),
                    **discourse_role(a.root, mas, seg_obj[b["segment"]]),
                    "function": fkey, "function_he": fhe,
                    # this edge itself, if it is a challenge or a question addressed to Bat Kol (D29)
                    "towardBatKol": ("challenge" if e["predicate"].startswith("challenge") else
                                     "inquire" if e["predicate"].startswith("inquire") else "") if role == "patient" else "",
                    "sceneFindingKey": finding_key, "sceneFinding": scene_finding,
                    "edgeIndex": e["index"], "proposed": e.get("proposedPredicate", ""),
                    "decisions": "D1 D5 D6 D7 D15 D17 D27 D29",
                    "_ctx": context(txt),
                })
                n_events += 1
            scenes_index.append({"id": sid, "masechet": mas, "file": f"bk/{sid}.json", "group": "בת קול",
                                 "title": title, "events": n_events,
                                 "sceneFindingKey": finding_key, "sceneFinding": scene_finding})
        for seg in c["textSegs"]:
            if seg not in linked:  # D30: inside a scene window too, if no edge of hers is there
                extra_mentions.append((c, seg, seg_he.get(seg, ""), seg_obj[seg], window_of.get(seg) or ""))

    for c in scan["textual"]:
        mas = c["masechet"]
        sug = json.loads((a.root / "main" / mas / "interactions" / f"{c['sugya']}.json").read_text("utf-8"))
        seg_he = {s["id"]: plain(s.get("he", "")) for s in sug["segments"]}
        seg_obj = {s["id"]: s for s in sug["segments"]}
        for seg in c["textSegs"]:
            txt = seg_he.get(seg, "")
            fkey, fhe = function_of(txt)
            mentions.append({
                "id": f"{c['sugya']}:{seg}", "sugya": c["sugya"], "masechet": mas,
                "masechet_he": MASECHET_HE.get(mas, mas), "daf": seg.split(".")[1], "segment": seg,
                **discourse_role(a.root, mas, seg_obj[seg]),
                "function": fkey, "function_he": fhe, "text": context(txt), "_ctx": context(txt),
                "fullText": txt, "decisions": "D6 D7 D17",
            })

    for c, seg, txt, so, in_scene in extra_mentions:
        fkey, fhe = function_of(txt)
        mentions.append({
            "id": f"{c['sugya']}:{seg}", "sugya": c["sugya"], "masechet": c["masechet"],
            "masechet_he": MASECHET_HE.get(c["masechet"], c["masechet"]), "daf": seg.split(".")[1], "segment": seg,
            **discourse_role(a.root, c["masechet"], so),
            "function": fkey, "function_he": fhe, "text": context(txt), "_ctx": context(txt),
            "fullText": txt, "inSceneWindow": in_scene, "decisions": "D5 D6 D7 D17 D30",
        })
    group_parallels(events + mentions)
    for x in events + mentions:
        x.setdefault("parallelGroup", "")

    def strip(x):
        return {k: v for k, v in x.items() if not k.startswith("_")}
    for x in events:
        x["text"] = x["_ctx"]

    entity = {
        "format": "sugya-choreography/entity@1",
        "id": "bat-kol", "name_he": "בת קול", "aliases": ["בת קול", "בת קלא", "ברת קלא"],
        "types": "Waxman types Bat Kol differently across sugyot (see batKolType); kept as he has it.",
        "decisions": "see data/decisions.json (D1-D17; superseded ones are marked)",
        "note": "Treated as an entity and as a phenomenon: one node across the corpus, made of events.",
        "sources": {
            "coded": "Waxman's mi va-mi edges in which Bat Kol is a party (Girsology). Used as is.",
            "mentions": "Segments whose text says Bat Kol (vowel points ignored) with no edge of hers in that segment: "
                        "uncoded sugyot, and coded sugyot inside or outside a scene window (inSceneWindow, D30).",
            "discourseRoles": "Waxman's discourse_roles.json (dr-tax-1) for the span that says Bat Kol: drRole and the "
                              "fields next to it. Primary classification (D17). Unreviewed in his data (drReviewed).",
            "ours": "window rule, function (secondary keyword rules, D6), parallel groups (4-gram similarity of the text "
                    "around Bat Kol, threshold 0.28), sceneFinding (what the window holds toward her, only from explicit "
                    "challenge/inquire edges; not an outcome, D29).",
        },
        "counts": {"sugyot_coded": len(scan["coded"]), "scenes": len(scenes_index), "events": len(events),
                   "sugyot_uncoded": len(scan["textual"]), "mentions": len(mentions)},
        # Each count has its own unit; they are not to be added or divided into a coverage rate (B02).
        "units": {"sugyot_coded": "sugya (Waxman interactions file with an edge where Bat Kol is a party)",
                  "scenes": "scene (our window, D5; one sugya can give several)",
                  "events": "edge (one Waxman edge where Bat Kol is agent or patient; one segment can hold several)",
                  "sugyot_uncoded": "sugya (text says Bat Kol, no edge of hers anywhere in it)",
                  "mentions": "segment (one Waxman segment whose text says Bat Kol and that has no edge of hers)"},
        "snapshot": {"source": "girsology_resources (local copy, never committed)",
                     "scan": "girsology_resources/_scan/bat_kol_scan.json (made on the user's machine)",
                     "command": "python3 tools/build_bat_kol.py --root <folder containing main/> --scan <bat_kol_scan.json>"},
        "events": [strip(x) for x in events],
        "mentions": [strip(x) for x in mentions],
    }
    (out_ent / "entity.json").write_text(json.dumps(entity, ensure_ascii=False, indent=1), "utf-8")
    for name, rows in (("events", entity["events"]), ("mentions", entity["mentions"])):
        with (out_ent / f"{name}.csv").open("w", encoding="utf-8-sig", newline="") as f:
            keys = list(dict.fromkeys(k for r in rows for k in r))  # mentions differ in fields (D30)
            w = csv.DictWriter(f, fieldnames=keys, restval="")
            w.writeheader()
            w.writerows(rows)

    idx_path = a.repo / "data" / "scenes" / "index.json"
    idx = [x for x in json.loads(idx_path.read_text("utf-8")) if not x.get("file", "").startswith("bk/")]
    for x in idx:
        x.setdefault("group", "מקרי הסמינר")
        x.setdefault("title", json.loads((a.repo / "data" / "scenes" / x["file"]).read_text("utf-8"))["title"])
    scenes_index.sort(key=lambda x: x["title"])
    idx_path.write_text(json.dumps(idx + scenes_index, ensure_ascii=False, indent=1), "utf-8")
    print(f"{len(scenes_index)} scenes, {len(events)} events, {len(mentions)} mentions")


if __name__ == "__main__":
    main()
