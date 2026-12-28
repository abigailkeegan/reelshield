"""The free version has no server, so free-version.js repeats some backend logic.
These tests build it and check that both give the same answers."""
import importlib.util
import itertools
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node")

spec = importlib.util.spec_from_file_location("free_site_build", ROOT / "free-site/build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


@pytest.fixture(scope="module")
def data():
    return json.loads(json.dumps(build.build_data()))


@pytest.fixture(scope="module")
def ask(data, tmp_path_factory):
    path = tmp_path_factory.mktemp("free") / "data.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    code = """
      const {answer} = require(process.argv[1]);
      const data = JSON.parse(require('fs').readFileSync(process.argv[2]));
      data.byId = Object.fromEntries(data.films.map(f => [f.tmdb_id, f]));
      const asks = JSON.parse(require('fs').readFileSync(0));
      console.log(JSON.stringify(asks.map(([url, body, you]) => answer(data, url, body, you || []))));
    """
    js = str(ROOT / "frontend/static/js/free-version.js")

    def run(*asks):
        out = subprocess.run(["node", "-e", code, js, str(path)], input=json.dumps(asks),
                             capture_output=True, text=True, check=True)
        return json.loads(out.stdout)
    return run


def pool(data, avoid):
    from backend.app import WARNING_CATEGORIES, is_clear
    films = []
    for f in data["films"]:
        w = f["warnings"]["spoiler_free"]
        if sum(w[c]["confidence"] for c in WARNING_CATEGORIES) / len(WARNING_CATEGORIES) >= 0.4 and all(is_clear(w, c) for c in avoid):
            films.append({**f, "warnings": w})
    return films


def test_find_movies_matches_the_full_app(data, ask):
    from backend.app import WARNING_CATEGORIES
    from backend.comfort_distance_recommender import comfort_find_movies
    combos = [[]] + [list(c) for n in (1, 2) for c in itertools.combinations(WARNING_CATEGORIES, n)]
    answers = ask(*[["/api/discover", {"avoid_categories": c}] for c in combos])
    for avoid, got in zip(combos, answers):
        want = comfort_find_movies(pool(data, avoid), avoid, top_n=5)
        assert [(r["tmdb_id"], r["final_score"]) for r in got["recommendations"]] == \
               [(r["tmdb_id"], r["final_score"]) for r in want], avoid


def test_group_watch_matches_the_full_app(data, ask):
    from backend.comfort_distance_recommender import comfort_group_movies
    you = ["animal_abuse"]
    members = [{"name": "A", "sensitivities": ["self_harm_suicide"]}, {"name": "B", "sensitivities": ["horror_intensity"]}]
    got = ask(["/api/group/recommend", {"members": members}, you])[0]
    want = comfort_group_movies(pool(data, ["animal_abuse", "self_harm_suicide", "horror_intensity"]), you, members)
    assert [(r["tmdb_id"], r["group_score"]) for r in got["recommendations"]] == \
           [(r["tmdb_id"], r["group_score"]) for r in want]


def test_nothing_unsafe_is_recommended(data, ask):
    from backend.app import WARNING_CATEGORIES, is_clear
    films = {f["tmdb_id"]: f["warnings"]["spoiler_free"] for f in data["films"]}
    moods = list(data["moods"]) + [""]
    asks = [["/api/discover", {"mood_input": m, "avoid_categories": [c]}] for m in moods for c in WARNING_CATEGORIES]
    for (_, body), got in zip(asks, ask(*asks)):
        for r in got.get("recommendations", []):
            assert is_clear(films[r["tmdb_id"]], body["avoid_categories"][0])
    for f in data["films"]:
        for cat, ids in f["similar"].items():
            assert all(is_clear(films[i], cat) for i in ids)


def test_light_moods_get_light_films(data, ask):
    films = {f["tmdb_id"]: f["warnings"]["spoiler_free"] for f in data["films"]}
    for mood in ("I need something light and easy", "I need comfort and familiarity"):
        recs = ask(["/api/discover", {"mood_input": mood}])[0]["recommendations"]
        assert len(recs) == 5
        assert all(w["severity"] <= 1 for r in recs for w in films[r["tmdb_id"]].values())


def test_search_and_saved_pieces(data, ask):
    found, none, missing = ask(["/api/search", {"query": "signs"}], ["/api/search", {"query": "zzzz"}],
                               ["/api/load_movie", {"tmdb_id": 1}])
    assert found["results"][0]["title"] == "Signs"
    assert none["results"] == [] and none["empty_note"]
    assert missing is None
    ids = {str(f["tmdb_id"]) for f in data["films"]}
    assert set(data["chats"]) <= ids
    page = (ROOT / "frontend/templates/index.html").read_text(encoding="utf-8")
    assert all(f'data-mood="{m}"' in page for m in data["moods"])


def test_saved_warnings_follow_the_rules(data):
    """docs/warning-rules.md"""
    films = {f["title"]: f["warnings"]["spoiler_free"] for f in data["films"]}
    level = lambda title, category: films[title][category]["severity"]
    assert level("The Lion King", "animal_abuse") == 2
    assert level("Cars", "animal_abuse") == 1
    assert level("Cronos", "self_harm_suicide") == 1
    assert level("Sonic the Hedgehog 3", "self_harm_suicide") == 0
    assert level("My Father and My Son", "miscarriage_pregnancy_loss") == 0
    assert "childbirth" in films["My Father and My Son"]["violence_gore"]["notes"]
    assert all(films[t]["miscarriage_pregnancy_loss"].get("note_only") for t in ("Se7en", "Poor Things", "Wicked"))
