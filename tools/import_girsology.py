#!/usr/bin/env python3
"""Build a scene for the board from a LOCAL copy of girsology_resources.

The site never connects to the girsology repository. This script reads a copy
that the researcher downloaded (or the needed files extracted from the zip)
and writes a derived scene in our own format.

Each beat is one interaction edge from Waxman's "mi va-mi" layer
(main/<masechet>/interactions/<sugyaId>.json): agent -> patient, predicate,
stance and certainty. Era and generation come from the name markers in
main/<masechet>/<daf>/core_daf.json.

Usage:
  python3 tools/import_girsology.py --root girsology_resources/girsology_resources-main \
      --masechet eruvin --sugya eruvin.sugya025 --from-seg 13b.10 --to-seg 13b.14 \
      --id eruvin-13b-elu-veelu --title "אלו ואלו – עירובין יג ע\"ב" \
      --out data/scenes/eruvin-13b-elu-veelu.json

Segment ids are Waxman's (eruvin.13b.10 = the tenth segment of 13b).
"""
import argparse
import html
import json
import re
from pathlib import Path

ORDINALS = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5,
            "sixth": 6, "seventh": 7, "eighth": 8}
MARKER = re.compile(r'<span class="name-reference-marker[^"]*"([^>]*)>')
ATTR = re.compile(r'([a-z-]+)="([^"]*)"')
NIKKUD = re.compile(r"[\u0591-\u05C7]")


def norm_name(s):
    s = NIKKUD.sub("", s or "").replace("׳", "'").strip()
    s = re.sub(r"^ר' ", "רבי ", s)
    s = re.sub(r"^רב' ", "רב ", s)
    return re.sub(r"\s+", " ", s)


def parse_generation(title):
    m = re.search(r"(\w+)(?: and \w+)?-generation", title or "")
    return ORDINALS.get(m.group(1).lower()) if m else None


def authorities(core_paths):
    """name (normalised Hebrew) -> authority record, from the name markers of the dafs."""
    out = {}
    for p in core_paths:
        core = json.loads(p.read_text("utf-8"))
        for line in core.get("gemara", []):
            for m in MARKER.finditer(line.get("text", "")):
                a = dict(ATTR.findall(m.group(1)))
                if "data-authority-id" not in a:
                    continue
                name = norm_name(html.unescape(a.get("data-name-he", "")))
                out.setdefault(name, {
                    "authorityId": int(a["data-authority-id"]),
                    "name_en": html.unescape(a.get("data-full-name", "")),
                    "era": a.get("data-sage-type", "other"),
                    "generation": parse_generation(a.get("title", "")),
                })
    return out


def seg_key(seg_id):
    """'eruvin.13b.10' -> (13, 1, 10) for ordering and range checks."""
    _, daf, n = seg_id.rsplit(".", 2)
    return (int(daf[:-1]), 0 if daf.endswith("a") else 1, int(n))


OUTSIDE_TIME = {"בת קול", "אליהו", "הקדוש ברוך הוא"}


def infer_eras(voices, beats):
    """A group such as "חכמים" has no generation of its own in the data. Place it with the
    sages it argues with (the median of their generations) and mark it as inferred."""
    for v in voices.values():
        # only groups: an individual without a generation (King Saul, a Roman, a washer) is
        # not placed by the sages who tell about him; he stays without a generation
        if v["kind"] != "group" or v.get("generation") or v["era"] != "other":
            continue
        partners = [voices[x] for b in beats for x in [b["speaker"], *b["to"]]
                    if v["id"] in (b["speaker"], *b["to"]) and x != v["id"]]
        known = sorted((p["era"], p["generation"]) for p in partners if p.get("generation"))
        if known:
            v["data"] = {"era": v["era"], "generation": v.get("generation")}  # as the data has it
            v["era"], v["generation"] = known[len(known) // 2]
            v["inferred"] = "D3: era and generation from the sages it interacts with (median)"
            v["decisions"] = [*v.get("decisions", []), "D3"]


def voice_for(party, ptype, auth):
    """One party string of an edge -> a voice. The party string is kept as it was (D2, D13)."""
    v = _voice_for(party, ptype, auth)
    v["party"] = party
    v["partyType"] = ptype
    return v


def _voice_for(party, ptype, auth):
    if party == "stam:gemara":
        return {"id": "stam", "name_he": "סתמא דגמרא", "era": "stam", "kind": "anonymous"}
    if party.startswith("text:"):
        name = party[5:]
        return {"id": "t_" + name.replace(" ", "_").replace(":", "_"), "name_he": name, "era": "text", "kind": "text"}
    if party.startswith("unnamed:"):
        name = party[8:]
        kind = "heavenly" if name in OUTSIDE_TIME else "unnamed"  # D4
        return {"id": "u_" + name.replace(" ", "_"), "name_he": name, "era": "other", "kind": kind,
                **({"decisions": ["D4"]} if kind == "heavenly" else {})}
    if party in OUTSIDE_TIME:  # D4: Eliyahu, God: voices that stand outside the generations
        return {"id": "u_" + party.replace(" ", "_"), "name_he": party, "era": "other", "kind": "heavenly", "decisions": ["D4"]}
    # D2: identity by name against the daf's own name markers; a failure stays a failure
    key = norm_name(party)
    a, match = auth.get(key), "exact"
    if not a:  # "חנינא בן דוסא" on the daf as "רבי חנינא בן דוסא"
        a, match = auth.get("רבי " + key), "with-rabbi"
    if not a:  # "רבי אליעזר" -> the one marker named "רבי אליעזר בן הורקנוס" on these dafs
        longer = [k for k in auth if k.startswith(key + " ")]
        a, match = (auth[longer[0]], "prefix:" + longer[0]) if len(longer) == 1 else (None, "none")
    v = {"id": "a%d" % a["authorityId"] if a else "p_" + party.replace(" ", "_"),
         "name_he": party.replace("ר׳ ", "רבי "), "kind": "group" if ptype == "group" else "sage",
         "era": a["era"] if a else "other", "match": match, "decisions": ["D2"]}
    if a:
        v.update({"authorityId": a["authorityId"], "name_en": a["name_en"], "generation": a["generation"]})
    return v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True, type=Path, help="folder that contains main/")
    ap.add_argument("--masechet", required=True)
    ap.add_argument("--sugya", required=True)
    ap.add_argument("--from-seg", required=True, help="e.g. 13b.10")
    ap.add_argument("--to-seg", required=True, help="e.g. 13b.14")
    ap.add_argument("--id", required=True)
    ap.add_argument("--title", required=True)
    ap.add_argument("--out", required=True, type=Path)
    a = ap.parse_args()
    old = json.loads(a.out.read_text("utf-8")) if a.out.exists() else {}
    scene = build_scene(a.root, a.masechet, a.sugya, a.from_seg, a.to_seg, a.id, a.title, old)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(scene, ensure_ascii=False, indent=1), "utf-8")
    print(f"{a.out}: {len(scene['voices'])} voices, {len(scene['beats'])} beats")


def build_scene(root, masechet, sugya, from_seg, to_seg, scene_id, title, old=None):
    """Waxman's edges in a segment range of one sugya -> one scene (beats = his edges)."""
    root = Path(root)
    old = old or {}
    base = root / "main" / masechet
    sug = json.loads((base / "interactions" / f"{sugya}.json").read_text("utf-8"))
    lo = seg_key(f"{masechet}.{from_seg}")
    hi = seg_key(f"{masechet}.{to_seg}")
    in_range = lambda sid: lo <= seg_key(sid) <= hi

    segs = {s["id"]: s for s in sug["segments"] if in_range(s["id"])}
    dafs = sorted({s["daf"] for s in segs.values()})
    auth = authorities([base / d / "core_daf.json" for d in dafs if (base / d / "core_daf.json").exists()])
    ptypes = {p["id"]: p["type"] for p in sug.get("parties", [])}
    moves = {}
    for m in sug.get("moves", []):
        moves.setdefault((m["segmentId"], m["actor"]), m["role"])

    voices, beats, outside = {}, [], 0
    for i, e in enumerate(sug["edges"]):
        sids = [s for s in e.get("segmentIds", []) if s in segs]
        if not sids:
            outside += 1  # D1: not in this window; counted, and still in Waxman's file
            continue
        sid = sids[-1]
        ids = []
        for party in (e["agent"], e["patient"]):
            v = voice_for(party, ptypes.get(party), auth)
            if v["id"] in voices:  # one voice, several spellings: keep every spelling
                prev = voices[v["id"]]
                if party != prev["party"] and party not in prev.get("aliases", []):
                    prev.setdefault("aliases", []).append(party)
            else:
                voices[v["id"]] = v
            ids.append(v["id"])
        beats.append({
            "id": f"e{i}",
            "segment": sid,
            "role": e["predicate"],
            "stance": e.get("stance"),
            "certainty": e.get("certainty"),
            "moveRole": moves.get((sid, e["agent"])),
            "speaker": ids[0],
            "to": [ids[1]] if ids[1] != ids[0] else [],
            "cue": e.get("cueHe", ""),
            "about": e.get("about", ""),
            "text": segs[sid]["he"],
            "coding": "girsology",
            **({"proposed": e["proposedPredicate"]} if e.get("proposedPredicate") else {}),
            "source": {"edgeIndex": i, "edge": e},  # D1: the whole edge, every field
        })

    infer_eras(voices, beats)
    scene = {
        "format": "sugya-choreography/scene@2",
        "id": scene_id,
        "title": title,
        "source": {
            "masechet": masechet, "sugya": sugya, "segments": [from_seg, to_seg],
            "drivingQuestion": sug.get("drivingQuestion"), "outcome": sug.get("outcome"),
            # D1: what the board does not show is kept here, as Waxman has it
            "waxman": {
                **{k: sug.get(k) for k in ("v", "sugyaId", "tractate", "division", "startRef", "endRef", "dafs",
                                           "drivingQuestion", "outcome", "outcomeNote", "continuesQuestionOf",
                                           "analysisChanges", "assemblyLine", "distinctionTests", "positions",
                                           "principlesInvoked", "unresolved", "measured", "contract")},
                "extras": sug.get("extras", []),  # edges with no place in the text
                "parties": sug.get("parties", []),
                "segments": [s for s in sug["segments"] if in_range(s["id"])],
                "moves": [m for m in sug.get("moves", []) if in_range(m["segmentId"])],
                "outsideWindow": {"edges": outside, "segments": len(sug["segments"]) - len(segs)},
            },
            "credit": "Interactions (who to whom, predicate, stance), segments and name references: "
                      "Girsology / mi va-mi, Prof. Yehoshua (Josh) Waxman. Used for academic research.",
            "url": f"https://www.girsology.com/{masechet}/{dafs[0]}" if dafs else "",
        },
        "board": {"radius_mm": 600},
        "voices": sorted(voices.values(), key=lambda v: v["id"]),
        "beats": beats,
        "links": [],
        "decisions": ["D1", "D2", *(["D3"] if any(v.get("inferred") for v in voices.values()) else []),
                      *(["D4"] if any(v["kind"] == "heavenly" for v in voices.values()) else []), "D13"],
    }
    if old.get("readings"):  # hand-written "what to look for" per reading is kept on re-import
        scene["readings"] = old["readings"]
    return scene


if __name__ == "__main__":
    main()
