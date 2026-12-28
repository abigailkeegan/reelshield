#!/usr/bin/env python3
"""
Build the free version of ReelShield: plain files with no server and no API keys.

    python free-site/build.py            # writes _site/
    python free-site/build.py --one-file reelshield.html

moods.json holds Gemini's saved reading of the five mood buttons, plus a MiniLM
vector for each (tones to look for minus tones to skip). example_chats.json holds
real answers from the full app.
"""
import argparse
import base64
import json
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

from backend import cluster_engine, mpa_classifier  # noqa: E402
from backend.cluster_engine import WARNING_CATEGORIES  # noqa: E402

MIN_CLEAR_CONFIDENCE = 0.4  # same as backend/app.py
POSTER = "https://image.tmdb.org/t/p/w200"


def is_clear(warnings: dict, cat: str) -> bool:
    w = warnings["spoiler_free"].get(cat) or {}
    return not w.get("note_only") and w.get("severity") == 0 and (w.get("confidence") or 0) >= MIN_CLEAR_CONFIDENCE


def age_rating_badge(model, warnings: dict, movie: dict) -> dict | None:
    """Same rule as the full app: only show confident predictions that add something."""
    pred = mpa_classifier.predict_one(model, warnings, movie.get("year"))
    actual = mpa_classifier.CERT_TO_LABEL.get((movie.get("us_certification") or "").strip().upper())
    confidence = pred["probabilities"][pred["label"]]
    if confidence < 0.70 or pred["label_idx"] == actual:
        return None
    return {"label": pred["label"], "confidence": round(confidence, 3), "disagrees": actual is not None}


def build_data() -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        db = f"{tmp}/films.db"
        shutil.copy(ROOT / "data/movie_cache.seed.db", db)
        for script, out in (("train_cluster_model", "groups.pkl"), ("train_mpa_classifier", "ratings.pkl")):
            subprocess.run([sys.executable, str(ROOT / f"backend/{script}.py"), "--db", db, "--out", f"{tmp}/{out}"],
                           check=True, stdout=subprocess.DEVNULL)
        groups = cluster_engine.load_model(f"{tmp}/groups.pkl").cluster_names
        rating_model, _ = mpa_classifier.load_model(f"{tmp}/ratings.pkl")

        conn = sqlite3.connect(db)
        rows = conn.execute("SELECT tmdb_id, metadata_json, warnings_json, embedding "
                            "FROM movies JOIN content_warnings USING(tmdb_id) JOIN movie_embeddings USING(tmdb_id)").fetchall()
        group_of = dict(conn.execute("SELECT tmdb_id, cluster_id FROM movie_clusters"))
        conn.close()
        twins = {tid: [[t["tmdb_id"], t["distance"]] for t in cluster_engine.find_twins(db, tid, top_k=8)]
                 for tid, *_ in rows}

    ids = [r[0] for r in rows]
    warnings = {r[0]: json.loads(r[2]) for r in rows}
    vectors = np.stack([np.frombuffer(r[3], dtype=np.float32) for r in rows])
    closest = np.argsort(-(vectors @ vectors.T), axis=1, kind="stable")

    films = []
    for n, (tid, meta, _, _) in enumerate(rows):
        movie = json.loads(meta)
        omdb = movie.get("omdb") or {}
        similar = [ids[i] for i in closest[n] if ids[i] != tid]
        films.append({
            "tmdb_id": tid,
            **{k: movie.get(k) for k in ("title", "year", "runtime_min", "us_certification", "overview")},
            "genres": movie.get("genres") or [],
            "poster": POSTER + movie["poster_path"] if movie.get("poster_path") else None,
            "votes": int(re.sub(r"\D", "", str(omdb.get("imdb_votes") or "")) or 0),
            "ratings": [{"source": r["Source"], "value": r["Value"]} for r in omdb.get("ratings") or []],
            "warnings": {k: warnings[tid].get(k) for k in ("spoiler_free", "spoiler_full", "plot_source")},
            "mpa_prediction": age_rating_badge(rating_model, warnings[tid], movie),
            "group": groups.get(group_of.get(tid)),
            "twins": twins[tid],
            "similar": {c: [s for s in similar if is_clear(warnings[s], c)][:5] for c in WARNING_CATEGORIES},
        })

    moods = json.loads((HERE / "moods.json").read_text(encoding="utf-8"))
    return {
        "films": films,
        "moods": {text: {"profile": m["profile"],
                         "fit": {tid: round(float(s), 5) for tid, s in zip(ids, vectors @ np.array(m["vector"], dtype=np.float32))}}
                  for text, m in moods.items()},
        "chats": json.loads((HERE / "example_chats.json").read_text(encoding="utf-8")),
    }


def data_js(data: dict) -> str:
    # "<\/" keeps the data from ending a <script> tag early.
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f"window.REELSHIELD={text};\n"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "_site"))
    ap.add_argument("--one-file", help="also write everything into a single HTML file")
    args = ap.parse_args()

    page = (ROOT / "frontend/templates/index.html").read_text(encoding="utf-8")
    page = page.replace("{% raw %}\n", "").replace("\n{% endraw %}", "")
    styles = '<link rel="stylesheet" href="/static/css/main.css">'
    script = '<script src="/static/js/app.js" defer></script>'
    if page.count(styles) != 1 or page.count(script) != 1 or "{%" in page:
        raise SystemExit("index.html changed. Update free-site/build.py to match.")

    files = {"data.js": data_js(build_data())}
    for name in ("css/main.css", "css/free-version.css", "js/free-version.js", "js/app.js"):
        files[Path(name).name] = (ROOT / "frontend/static" / name).read_text(encoding="utf-8")
    fonts = ROOT / "frontend/static/fonts"
    css, js = ("main.css", "free-version.css"), ("data.js", "free-version.js", "app.js")

    out = Path(args.out)
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    shutil.copytree(fonts, out / "fonts")
    for name, text in files.items():
        (out / name).write_text(text.replace("../fonts/", "fonts/"), encoding="utf-8")
    linked = page.replace(styles, "\n".join(f'<link rel="stylesheet" href="{f}">' for f in css))
    linked = linked.replace(script, "\n".join(f'<script src="{f}" defer></script>' for f in js))
    (out / "index.html").write_text(linked, encoding="utf-8")
    print(f"Wrote {out}")

    if args.one_file:
        for font in fonts.glob("*.woff2"):
            data = base64.b64encode(font.read_bytes()).decode()
            files["main.css"] = files["main.css"].replace(f"../fonts/{font.name}", f"data:font/woff2;base64,{data}")
        single = page.replace(styles, "".join(f"<style>\n{files[f]}</style>\n" for f in css))
        single = single.replace(script, "".join(f"<script>\n{files[f]}</script>\n" for f in js))
        Path(args.one_file).write_text(single, encoding="utf-8")
        print(f"Wrote {args.one_file}")


if __name__ == "__main__":
    main()
