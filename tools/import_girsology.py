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
            v["era"], v["generation"] = known[len(known) // 2]
            v["inferred"] = "era and generation from the sages it interacts with"


def voice_for(party, ptype, auth):
    if party == "stam:gemara":
        return {"id": "stam", "name_he": "סתמא דגמרא", "era": "stam", "kind": "anonymous"}
    if party.startswith("text:"):
        name = party[5:]
        return {"id": "t_" + name.replace(" ", "_").replace(":", "_"), "name_he": name, "era": "text", "kind": "text"}
    if party.startswith("unnamed:"):
        name = party[8:]
        kind = "heavenly" if name in OUTSIDE_TIME else "unnamed"
        return {"id": "u_" + name.replace(" ", "_"), "name_he": name, "era": "other", "kind": kind}
    if party in OUTSIDE_TIME:  # Eliyahu, a Bat Kol: voices that stand outside the generations
        return {"id": "u_" + party.replace(" ", "_"), "name_he": party, "era": "other", "kind": "heavenly"}
    key = norm_name(party)
    a = auth.get(key)
    if not a:  # "חנינא בן דוסא" on the daf as "רבי חנינא בן דוסא"
        a = auth.get("רבי " + key)
    if not a:  # "רבי אליעזר" -> the one marker named "רבי אליעזר בן הורקנוס" on these dafs
        longer = [k for k in auth if k.startswith(key + " ")]
        a = auth[longer[0]] if len(longer) == 1 else None
    v = {"id": "a%d" % a["authorityId"] if a else "p_" + party.replace(" ", "_"),
         "name_he": party.replace("ר׳ ", "רבי "), "kind": "group" if ptype == "group" else "sage",
         "era": a["era"] if a else "other"}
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

    voices, beats = {}, []
    for i, e in enumerate(sug["edges"]):
        sids = [s for s in e.get("segmentIds", []) if s in segs]
        if not sids:
            continue
        sid = sids[-1]
        ids = []
        for party in (e["agent"], e["patient"]):
            v = voice_for(party, ptypes.get(party), auth)
            voices.setdefault(v["id"], v)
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
        })

    infer_eras(voices, beats)
    scene = {
        "format": "sugya-choreography/scene@2",
        "id": scene_id,
        "title": title,
        "source": {
            "masechet": masechet, "sugya": sugya, "segments": [from_seg, to_seg],
            "drivingQuestion": sug.get("drivingQuestion"), "outcome": sug.get("outcome"),
            "credit": "Interactions (who to whom, predicate, stance), segments and name references: "
                      "Girsology / mi va-mi, Prof. Yehoshua (Josh) Waxman. Used for academic research.",
            "url": f"https://www.girsology.com/{masechet}/{dafs[0]}" if dafs else "",
        },
        "board": {"radius_mm": 600},
        "voices": sorted(voices.values(), key=lambda v: v["id"]),
        "beats": beats,
        "links": [],
    }
    if old.get("readings"):  # hand-written "what to look for" per reading is kept on re-import
        scene["readings"] = old["readings"]
    return scene


if __name__ == "__main__":
    main()
