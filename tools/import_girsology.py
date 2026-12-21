#!/usr/bin/env python3
"""Build a scene for the board from a LOCAL copy of girsology_resources.

Waxman's data is the source of truth. A scene is a window (a range of segments) of one of
his sugyot, kept in his own structure and his own terms:

  waxman.sugya      the sugya record (drivingQuestion, outcome, outcomeNote, positions,
                    principlesInvoked, unresolved, analysisChanges, ...), as is
  waxman.segments   the segments of the window, as is (he, en, daf, sentenceId)
  waxman.edges      every edge with a segment in the window, as is, with its index in the
                    sugya and its endpoints (authority ids) from interaction_endpoints.json
  waxman.extras     the sugya's edges with no place in the text, as is, with endpoints
  waxman.moves      the moves of the window, as is
  waxman.parties    the sugya's parties and their types (sage, group, unnamed_person,
                    anonymous_voice, text), as is
  voices            one per party: identity from Waxman's endpoints (authorityId); name,
                    type of sage and generation from his name markers in the sugya's dafs
                    (core_daf.json); Hyman entries from his hyman/authority_links.json.
                    Nothing is inferred: what his data does not say stays unsaid.

The site never connects to the girsology repository.

Usage:
  python3 tools/import_girsology.py --root <folder containing main/> \
      --masechet eruvin --sugya eruvin.sugya025 --from-seg 13b.10 --to-seg 13b.14 \
      --id eruvin-13b-elu-veelu --title "אלו ואלו – עירובין יג ע\"ב" \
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
CREDIT = ("Girsology / Joshua Waxman (MIT License, see NOTICE in girsology_resources): mi va-mi "
          "interactions, segments, name identification. Used for academic research.")


def parse_generation(title):
    m = re.search(r"(\w+)(?: and \w+)?-generation", title or "")
    return ORDINALS.get(m.group(1).lower()) if m else None


def markers_by_authority(core_paths):
    """authorityId -> Waxman's name marker attributes, from the dafs' core_daf.json."""
    out = {}
    for p in core_paths:
        core = json.loads(p.read_text("utf-8"))
        for line in core.get("gemara", []):
            for m in MARKER.finditer(line.get("text", "")):
                a = {k: html.unescape(v) for k, v in ATTR.findall(m.group(1))}
                if "data-authority-id" in a:
                    out.setdefault(a["data-authority-id"], {
                        "nameHe": a.get("data-name-he"), "fullName": a.get("data-full-name"),
                        "sageType": a.get("data-sage-type"), "title": a.get("title"),
                        "generation": parse_generation(a.get("title", "")),
                    })
    return out


_LEX = {}
_PEOPLE = {}


def _people():
    """Our own derived people files (data/people, built in the timeline work): Waxman's authority
    graph (sages.json) and the Sefaria/Wikidata crosswalk. Knowledge, not coding (D27)."""
    if not _PEOPLE:
        base = Path(__file__).resolve().parent.parent / "data" / "people"
        sg = json.loads((base / "sages.json").read_text("utf-8"))["sages"] if (base / "sages.json").exists() else []
        cw = json.loads((base / "crosswalk.json").read_text("utf-8"))["byAuthority"] if (base / "crosswalk.json").exists() else {}
        by_label = {}
        for e in sg:
            by_label.setdefault(plain(e["l"]), []).append(e)
        _PEOPLE.update(byId={e["id"]: e for e in sg}, byLabel=by_label, cw=cw)
    return _PEOPLE


def knowledge_for(label, aid, mk):
    """Every value we hold about who this voice is and when, each with its source. Nothing decided
    here: the list keeps disagreements side by side. `placement` is only the value the board uses
    to put the ball on a ring, taken in a fixed, logged order (D27) and always shown with its source."""
    P = _people()
    rows = []
    if mk:
        rows.append({"field": "generation", "era": mk.get("sageType"), "generation": mk.get("generation"),
                     "source": "waxman:marker", "basis": mk.get("title")})
    g, basis = None, None
    if aid:
        g, basis = P["byId"].get(aid), "authorityId"
    else:
        cands = P["byLabel"].get(plain(re.sub(r"^(unnamed|text|stam):", "", label)), [])
        if len(cands) == 1:
            g, basis = cands[0], "exact-name"  # a proposed match by name, not Waxman's coding
    if g and g.get("ag"):
        rows.append({"field": "generation", "era": g.get("at"), "generation": (g.get("gens") or [None])[0],
                     "generationText": g.get("ag"), "source": "waxman:graph", "authorityId": g["id"],
                     "match": basis, "basis": g.get("g")})
    cw = P["cw"].get(aid or (g or {}).get("id") or "", {})
    for m in (cw.get("sefaria") or [])[:1]:
        if m.get("generation"):
            rows.append({"field": "generation", "code": m["generation"], "source": "sefaria",
                         "slug": m.get("slug"), "match": m.get("tier"),
                         "years": ((m.get("timePeriod") or {}).get("yearRange") or {}).get("he")})
    # D27 order (Waxman marker, Waxman graph, Sefaria), taking the first source that has a
    # generation. A Waxman era without a generation does not stop the search (D16 note, D28);
    # it is used only if no source has a generation, and then the ball sits in 'no generation'.
    waxman = [r for r in rows if r["source"].startswith("waxman") and r.get("era") in ("tanna", "amora")]
    place = next(({"era": r["era"], "generation": r.get("generation"), "source": r["source"]}
                  for r in waxman if r.get("generation")), None)
    if place is None:
        for r in rows:
            m = re.fullmatch(r"([TA])(\d)", r.get("code") or "")
            if m:
                place = {"era": "tanna" if m.group(1) == "T" else "amora", "generation": int(m.group(2)), "source": "sefaria"}
                break
    if place is None and waxman:
        place = {"era": waxman[0]["era"], "generation": None, "source": waxman[0]["source"]}
    return rows, place


def _lexicon(root):
    """authorityId -> marker, over every core_daf.json in the local copy (built once)."""
    key = str(root)
    if key not in _LEX:
        _LEX[key] = markers_by_authority(sorted(Path(root).glob("main/*/*/core_daf.json")))
    return _LEX[key]


def seg_key(seg_id):
    """'eruvin.13b.10' -> (13, 1, 10) for ordering and range checks."""
    _, daf, n = seg_id.rsplit(".", 2)
    return (int(daf[:-1]), 0 if daf.endswith("a") else 1, int(n))


def plain(s):
    return re.sub(r"\s+", " ", NIKKUD.sub("", re.sub(r"<[^>]+>", "", s or ""))).strip()


def display(label):
    """Waxman's party label without its type prefix, for the board."""
    return re.sub(r"^(unnamed|text|stam):", "", label)


def build_scene(root, masechet, sugya, from_seg, to_seg, scene_id, title, old=None):
    root = Path(root)
    old = old or {}
    base = root / "main" / masechet
    sug = json.loads((base / "interactions" / f"{sugya}.json").read_text("utf-8"))
    lo, hi = seg_key(f"{masechet}.{from_seg}"), seg_key(f"{masechet}.{to_seg}")
    in_range = lambda sid: lo <= seg_key(sid) <= hi

    segments = [s for s in sug["segments"] if in_range(s["id"])]
    seg_ids = {s["id"] for s in segments}
    # Waxman's endpoints: [agentAuthorityId, patientAuthorityId] per edge, edges then extras
    ep_file = base / "interaction_endpoints.json"
    endpoints = json.loads(ep_file.read_text("utf-8"))["sugyot"].get(sugya, []) if ep_file.exists() else []
    n_edges = len(sug["edges"])
    markers = markers_by_authority([base / d / "core_daf.json" for d in sug.get("dafs", [])
                                    if (base / d / "core_daf.json").exists()])
    hyman_file = root / "main" / "hyman" / "authority_links.json"
    hyman = json.loads(hyman_file.read_text("utf-8"))["byAuthority"] if hyman_file.exists() else {}
    ptypes = {p["id"]: p["type"] for p in sug.get("parties", [])}

    edges, outside = [], 0
    for i, e in enumerate(sug["edges"]):
        if not any(s in seg_ids for s in e.get("segmentIds", [])):
            outside += 1
            continue
        edges.append({"index": i, **e, "endpoints": endpoints[i] if i < len(endpoints) else [None, None]})
    extras = [{"index": n_edges + j, **e, "endpoints": endpoints[n_edges + j] if n_edges + j < len(endpoints) else [None, None]}
              for j, e in enumerate(sug.get("extras", []))]

    # voices: Waxman's identity. One authority = one voice, every label it carries is kept.
    voices = {}
    for e in edges:
        for label, aid in ((e["agent"], e["endpoints"][0]), (e["patient"], e["endpoints"][1])):
            vid = f"a{aid}" if aid else label
            v = voices.get(vid)
            if v is None:
                mk = markers.get(aid) if aid else None
                mk_from = "sugya" if mk else None
                if aid and mk is None:
                    # the same authority's marker on another daf of the local copy (his lexicon, D15)
                    mk = _lexicon(root).get(aid)
                    mk_from = "elsewhere" if mk else None
                v = voices[vid] = {
                    "id": vid, "label": label, "labels": [label], "type": ptypes.get(label),
                    "name": display(label), "authorityId": aid,
                    "marker": mk,  # Waxman's name marker for this authority, as is (or null)
                    "markerFrom": mk_from,  # 'sugya' = on the sugya's own dafs; 'elsewhere' = same authority id on another daf
                    "hyman": hyman.get(aid, []) if aid else [],
                }
                if ptypes.get(label) != "text" and not label.startswith("stam:"):
                    v["knowledge"], v["placement"] = knowledge_for(label, aid, mk)
            elif label not in v["labels"]:
                v["labels"].append(label)
                if not v.get("type"):
                    v["type"] = ptypes.get(label)

    scene = {
        "format": "sugya-choreography/scene@3",
        "id": scene_id,
        "title": title,
        "masechet": masechet,
        "sugyaId": sugya,
        "window": {"from": from_seg, "to": to_seg},
        "links": {
            "sugya": f"https://www.girsology.com/sugya/{masechet}/{sugya.split('.', 1)[1]}",
            "dafs": [f"https://www.girsology.com/{masechet}/{d}" for d in sorted({s['daf'] for s in segments}, key=lambda d: (int(d[:-1]), d[-1]))],
        },
        "credit": CREDIT,
        "board": {"radius_mm": 600},
        "waxman": {
            "sugya": {k: v for k, v in sug.items() if k not in ("segments", "moves", "edges", "extras", "parties")},
            "segments": segments,
            "edges": edges,
            "extras": extras,
            "moves": [m for m in sug.get("moves", []) if m.get("segmentId") in seg_ids],
            "parties": sug.get("parties", []),
            "outsideWindow": {"edges": outside, "segments": len(sug["segments"]) - len(segments)},
        },
        "voices": sorted(voices.values(), key=lambda v: v["id"]),
        "decisions": ["D1", "D15", "D16", "D14", "D27"],
    }
    for k in ("readings",):
        if old.get(k):
            scene[k] = old[k]
    return scene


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
    print(f"{a.out}: {len(scene['voices'])} voices, {len(scene['waxman']['edges'])} edges, "
          f"{len(scene['waxman']['segments'])} segments")


if __name__ == "__main__":
    main()
