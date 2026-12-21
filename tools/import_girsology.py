#!/usr/bin/env python3
"""Build a scene file for the board from a LOCAL copy of girsology_resources.

The site never connects to the girsology repository. This script reads a copy
that the researcher downloaded and writes a derived scene in our own format.

Usage:
  python3 tools/import_girsology.py --root PATH/TO/girsology_resources \
      --masechet eruvin --daf 13b --from 15 --to 28 \
      --overrides tools/overrides/eruvin-13b-elu-veelu.json \
      --out data/scenes/eruvin-13b-elu-veelu.json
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


def daf_dir(root, masechet, daf):
    for cand in (root / "main" / masechet / daf, root / masechet / daf):
        if cand.exists():
            return cand
    raise SystemExit(f"Not found: {masechet}/{daf} under {root}")


def parse_generation(title):
    m = re.search(r"(\w+)(?: and \w+)?-generation", title or "")
    return ORDINALS.get(m.group(1).lower()) if m else None


def voices_by_segment(core):
    """Map segment id -> list of voices named in that segment."""
    out = {}
    for line in core.get("gemara", []):
        for m in MARKER.finditer(line.get("text", "")):
            a = dict(ATTR.findall(m.group(1)))
            if "data-authority-id" not in a:
                continue
            v = {
                "id": "a" + a["data-authority-id"],
                "name_he": NIKKUD.sub("", html.unescape(a.get("data-name-he", ""))),
                "name_en": html.unescape(a.get("data-full-name", "")),
                "era": a.get("data-sage-type", "other"),
                "generation": parse_generation(a.get("title", "")),
                "authorityId": int(a["data-authority-id"]),
                "kind": "sage",
                "coding": "girsology",
            }
            for seg in line.get("segment_ids", []):
                out.setdefault(seg, {})[v["id"]] = v
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True, type=Path)
    ap.add_argument("--masechet", required=True)
    ap.add_argument("--daf", required=True)
    ap.add_argument("--from", dest="first", type=int, required=True)
    ap.add_argument("--to", dest="last", type=int, required=True)
    ap.add_argument("--overrides", type=Path)
    ap.add_argument("--out", required=True, type=Path)
    args = ap.parse_args()

    d = daf_dir(args.root, args.masechet, args.daf)
    core = json.loads((d / "core_daf.json").read_text("utf-8"))
    roles = json.loads((d / "discourse_roles.json").read_text("utf-8"))
    flow_path = d / "discourse_flow.json"
    flow = json.loads(flow_path.read_text("utf-8")) if flow_path.exists() else {"units": []}
    ov = json.loads(args.overrides.read_text("utf-8")) if args.overrides else {}

    by_seg = voices_by_segment(core)
    sentences = [s for s in roles["sentences"] if args.first <= s["id"] <= args.last]
    sent_by_id = {s["id"]: s for s in sentences}

    voices = {}
    for s in sentences:
        for sp in s["spans"]:
            voices.update(by_seg.get(sp["seg"], {}))
    for v in ov.get("voices", []):
        voices[v["id"]] = {**voices.get(v["id"], {}), **v,
                           "coding": voices.get(v["id"], {}).get("coding", "manual")}
    for vid in ov.get("dropVoices", []):
        voices.pop(vid, None)

    beats = []
    for s in sentences:
        text = " ".join(sp["text"] for sp in s["spans"])
        specs = ov.get("beats", {}).get(str(s["id"]))
        if not specs:
            specs = [{"speaker": "stam", "to": []}]
            coding = "girsology"
        else:
            coding = "manual"
        for i, spec in enumerate(specs):
            beats.append({
                "id": f"s{s['id']}" + (chr(97 + i) if len(specs) > 1 else ""),
                "sentence": s["id"],
                "role": spec.get("role", s["role"]),
                "sourceRole": s["role"],
                "roleConfidence": s.get("conf"),
                "speaker": spec.get("speaker", "stam"),
                "to": spec.get("to", []),
                "text": spec.get("text", text),
                "gloss": spec.get("gloss", ""),
                "coding": coding,
            })

    links = []
    for unit in flow.get("units", []):
        for e in unit.get("edges", []):
            if e["source"] in sent_by_id and e["target"] in sent_by_id:
                links.append({"from": f"s{e['source']}", "to": f"s{e['target']}",
                              "type": e["type"], "coding": "girsology"})
    links += ov.get("links", [])

    scene = {
        "format": "sugya-choreography/scene@1",
        "id": ov.get("id", f"{args.masechet}-{args.daf}-{args.first}-{args.last}"),
        "title": ov.get("title", f"{args.masechet} {args.daf}"),
        "source": {
            "masechet": args.masechet, "daf": args.daf,
            "sentences": [args.first, args.last],
            "credit": "Discourse roles and name references: Girsology, Prof. Yehoshua (Josh) Waxman. "
                      "Role labels are machine-generated and not human-reviewed at source. "
                      "Speaker/addressee coding marked 'manual' is ours and provisional.",
            "url": f"https://www.girsology.com/{args.masechet}/{args.daf}",
        },
        "board": {"radius_mm": 600},
        "voices": sorted(voices.values(), key=lambda v: v["id"]),
        "beats": beats,
        "links": links,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(scene, ensure_ascii=False, indent=1), "utf-8")
    print(f"{args.out}: {len(scene['voices'])} voices, {len(beats)} beats, {len(links)} links")


if __name__ == "__main__":
    main()
