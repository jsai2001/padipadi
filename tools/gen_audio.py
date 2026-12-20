#!/usr/bin/env python3
"""Generate Listen-mode audio with Microsoft neural voices (edge-tts).
Usage:
    python3 tools/gen_audio.py daily food     # only these categories
    python3 tools/gen_audio.py --all
Needs `pip install edge-tts` (not a dependency of the app itself). Output goes to
audio/<sentence id>.{te,ta,tas}.mp3: Telugu meaning, Tamil normal, Tamil slow.
Existing files are kept, so re-running only generates what's new. Clips are made from
the same TSVs as data.js, so edit the data, then rerun.
"""
import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import build  # noqa: E402

try:
    import edge_tts
except ImportError:
    sys.exit("Install the voice library first: pip install edge-tts")

OUT = ROOT / "audio"
TA_VOICE = "ta-IN-PallaviNeural"
TE_VOICE = "te-IN-ShrutiNeural"
TA_SLOW_RATE = "-35%"


async def make(sem, text, voice, rate, path):
    if path.exists():
        return 0
    async with sem:
        for attempt in range(4):
            try:
                await edge_tts.Communicate(text, voice, rate=rate).save(str(path))
                return 1
            except Exception as e:  # network hiccup: retry
                if attempt == 3:
                    print(f"failed {path.name}: {e}")
                    return 0
                await asyncio.sleep(1 + attempt)


async def main(wanted):
    OUT.mkdir(exist_ok=True)
    sem = asyncio.Semaphore(8)
    jobs = []
    for c in build.load_categories():
        if wanted and c["id"] not in wanted:
            continue
        sentences = build.load_sentences(c["id"])
        build.load_telugu(c["id"], sentences)
        for s in sentences:
            jobs.append(make(sem, s["ta"], TA_VOICE, "+0%", OUT / f"{s['id']}.ta.mp3"))
            jobs.append(make(sem, s["ta"], TA_VOICE, TA_SLOW_RATE, OUT / f"{s['id']}.tas.mp3"))
            if s.get("te"):
                jobs.append(make(sem, s["te"], TE_VOICE, "+0%", OUT / f"{s['id']}.te.mp3"))
    made = sum(await asyncio.gather(*jobs))
    print(f"generated {made} new clips ({len(jobs)} total) in {OUT}")


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    asyncio.run(main(None if "--all" in args else set(args)))
