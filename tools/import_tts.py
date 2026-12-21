"""
Bring a voice-lab zip (tools/voices.html -> "הפק הכול") into the site.

  data/audio/<segmentId>.mp3   one recording per Waxman segment, his vowelled Hebrew text, read in full
  data/audio/index.json        {voice, rate, nikkud, made, durations: {segmentId: seconds}}

The scene timeline uses these durations, so the board moves with the recording (D14).
usage: python3 tools/import_tts.py <zip>
"""
import json
import subprocess
import sys
import zipfile
from pathlib import Path

out = Path(__file__).resolve().parent.parent / "data" / "audio"
z = zipfile.ZipFile(sys.argv[1])
meta = json.loads(z.read("voice.json"))
out.mkdir(parents=True, exist_ok=True)
for old in out.glob("*.mp3"):
    old.unlink()
dur = {}
for name in z.namelist():
    if not name.endswith(".mp3"):
        continue
    p = out / Path(name).name
    p.write_bytes(z.read(name))
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True)
    dur[p.stem] = round(float(r.stdout.strip()), 2)
meta["durations"] = dict(sorted(dur.items()))
(out / "index.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), "utf-8")
print(f"{len(dur)} recordings, voice {meta['voice']}, {sum(dur.values()) / 60:.1f} min")
