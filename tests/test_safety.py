"""A failed or incomplete check must never look like "no warnings"."""
import copy
import json

import pytest
import requests

from tests.conftest import MOCK_WARNINGS

FILM = {"tmdb_id": 597, "title": "Titanic", "year": "1997", "genres": [], "keywords": [],
        "overview": "", "us_certification": "PG-13", "poster_path": None, "imdb_id": None}


@pytest.fixture
def app_module(client, monkeypatch, tmp_path):
    """The app with a file database, a fake TMDB, and a controllable Gemini."""
    import backend.app as module
    monkeypatch.setattr(module, "db", module.MovieDatabase(str(tmp_path / "test.db")))
    monkeypatch.setattr(module, "DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setattr(module.fetcher, "build_bundle", lambda i: {**FILM, "tmdb_id": i})
    monkeypatch.setattr(module.fetcher, "get_similar", lambda *a, **k: [])
    monkeypatch.setattr(module, "_get_mpa_model", lambda: None)
    monkeypatch.setattr(module.time, "sleep", lambda s: None)
    monkeypatch.setattr(module, "fetch_plot", lambda imdb_id: None)
    module.prompts = []
    set_gemini(module, json.dumps(MOCK_WARNINGS))
    return module


def set_gemini(module, reply):
    def generate(prompt, thinking="low"):
        module.prompts.append(prompt)
        if isinstance(reply, Exception):
            raise reply
        return reply
    module.gemini.generate = generate


def without(category):
    warnings = copy.deepcopy(MOCK_WARNINGS)
    del warnings["spoiler_free"][category]
    return json.dumps(warnings)


@pytest.mark.parametrize("reply", [
    Exception("503 unavailable"),
    Exception("429 Resource exhausted"),
    "Sorry, I can't help with that.",
    "[]",
    '{"spoiler_free": {}}',
    without("horror_intensity"),
])
def test_failed_check_is_not_saved_and_is_retried(client, app_module, reply):
    set_gemini(app_module, reply)
    res = client.post("/api/load_movie", json={"tmdb_id": 597})
    assert res.status_code == 200
    assert res.get_json()["warnings"] is None
    assert app_module.db.get_warnings(597) is None

    set_gemini(app_module, json.dumps(MOCK_WARNINGS))
    warnings = client.post("/api/load_movie", json={"tmdb_id": 597}).get_json()["warnings"]
    assert warnings["spoiler_free"]["violence_gore"]["severity"] == 2
    assert app_module.db.get_warnings(597) == warnings


def test_nested_notes_are_unpacked_without_leaking_spoilers(client, app_module):
    warnings = copy.deepcopy(MOCK_WARNINGS)
    warnings["spoiler_full"] = copy.deepcopy(warnings["spoiler_free"])
    both = {"spoiler_free": "A character dies.", "spoiler_full": "Jack dies."}
    for name in ("spoiler_free", "spoiler_full"):
        warnings[name]["violence_gore"]["notes"] = dict(both)
    warnings["spoiler_free"]["language"]["notes"] = {"spoiler_full": "Jack swears."}
    warnings["spoiler_free"]["substances"]["notes"] = None
    set_gemini(app_module, json.dumps(warnings))
    saved = client.post("/api/load_movie", json={"tmdb_id": 597}).get_json()["warnings"]
    assert saved["spoiler_free"]["violence_gore"]["notes"] == "A character dies."
    assert saved["spoiler_full"]["violence_gore"]["notes"] == "Jack dies."
    assert saved["spoiler_free"]["language"]["notes"] == ""
    assert saved["spoiler_free"]["substances"]["notes"] == ""


def test_failures_saved_by_older_versions_are_checked_again(client, app_module):
    zeros = {c: {"severity": 0, "confidence": 0.3, "notes": ""} for c in app_module.WARNING_CATEGORIES}
    app_module.db.save_movie(597, FILM)
    app_module.db.save_warnings(597, {"disclaimer": "Fallback", "spoiler_free": zeros})
    warnings = client.post("/api/load_movie", json={"tmdb_id": 597}).get_json()["warnings"]
    assert warnings["spoiler_free"]["violence_gore"]["severity"] == 2


@pytest.mark.parametrize("reply, passes", [
    ("0", True), ("2", False), ("Between 0 and 3", False), (Exception("Error 503"), False),
])
def test_similar_without_only_keeps_films_that_were_checked(client, app_module, monkeypatch, reply, passes):
    monkeypatch.setattr(app_module.fetcher, "get_similar",
                        lambda *a, **k: [{"tmdb_id": 1, "title": "Other", "year": "2000"}])
    set_gemini(app_module, reply)
    res = client.post("/api/recommendations/597", json={"avoid_category": "animal_abuse"})
    assert bool(res.get_json()["recommendations"]) is passes


@pytest.mark.parametrize("change", [
    lambda b: b.pop("animal_abuse"),
    lambda b: b["animal_abuse"].update(confidence=0.3),
])
def test_discover_skips_films_with_an_unknown_avoided_category(client, app_module, change):
    warnings = copy.deepcopy(MOCK_WARNINGS)
    app_module.db.save_movie(597, FILM)
    app_module.db.save_warnings(597, warnings)
    body = {"avoid_categories": ["animal_abuse"]}
    assert client.post("/api/discover", json=body).status_code == 200
    change(warnings["spoiler_free"])
    app_module.db.save_warnings(597, warnings)
    assert client.post("/api/discover", json=body).status_code == 404


def test_group_ranking_skips_films_with_an_unchecked_sensitivity():
    from backend.comfort_distance_recommender import comfort_group_movies
    block = copy.deepcopy(MOCK_WARNINGS["spoiler_free"])
    film = {"tmdb_id": 1, "title": "A", "warnings": block}
    members = [{"name": "Sam", "sensitivities": ["animal_abuse"]}]
    assert comfort_group_movies([film], [], members)
    del block["animal_abuse"]
    assert not comfort_group_movies([film], [], members)


def test_group_watch_uses_the_kind_of_film_and_your_filters(client, app_module):
    app_module.db.save_movie(597, {**FILM, "genres": ["Science Fiction"]})
    app_module.db.save_warnings(597, copy.deepcopy(MOCK_WARNINGS))

    def titles(**extra):
        body = {"merged_profile": {"merged_sensitivities": []}, "members": [{"name": "Sam", "sensitivities": []}]}
        res = client.post("/api/group/recommend", json={**body, **extra})
        return [r["title"] for r in res.get_json().get("recommendations", [])]

    found = [c for c, w in MOCK_WARNINGS["spoiler_free"].items() if w["severity"] > 0]
    assert titles() == titles(mood="sci-fi") == ["Titanic"]
    assert titles(mood="comedy") == []
    assert titles(sensitivities=found[:1]) == []


def test_chat_is_not_shared_between_visitors(client, app_module):
    app_module.db.save_movie(597, FILM)
    app_module.db.save_movie(1, {**FILM, "tmdb_id": 1, "title": "Other Film"})
    set_gemini(app_module, "An answer.")
    a, b = app_module.app.test_client(), app_module.app.test_client()
    a.post("/api/chat", json={"tmdb_id": 597, "message": "a private question"})
    b.post("/api/chat", json={"tmdb_id": 1, "message": "hello"})
    assert "Other Film" in app_module.prompts[-1]
    assert "Titanic" not in app_module.prompts[-1]
    assert "private question" not in app_module.prompts[-1]

    a.post("/api/chat", json={"tmdb_id": 597, "message": "and then?", "history": [
        {"role": "User", "content": "a private question"},
        {"role": "Assistant", "content": "An answer."}]})
    assert "private question" in app_module.prompts[-1]


def test_chat_errors_are_not_shown_as_answers(client, app_module):
    app_module.db.save_movie(597, FILM)
    set_gemini(app_module, Exception("internal detail"))
    res = client.post("/api/chat", json={"tmdb_id": 597, "message": "hi"})
    assert res.status_code == 502
    assert "internal detail" not in res.get_data(as_text=True)


@pytest.mark.parametrize("body", [{}, {"tmdb_id": None}, {"tmdb_id": "abc"}, {"tmdb_id": True}, {"tmdb_id": -1}])
def test_load_movie_needs_a_valid_id(client, app_module, body):
    assert client.post("/api/load_movie", json=body).status_code == 400


@pytest.mark.parametrize("status, expected", [(404, 404), (500, 502)])
def test_tmdb_errors_are_handled(client, app_module, monkeypatch, status, expected):
    response = requests.Response()
    response.status_code = status

    def fail(*a, **k):
        raise requests.HTTPError("api_key=secret", response=response)
    monkeypatch.setattr(app_module.fetcher, "build_bundle", fail)
    monkeypatch.setattr(app_module.fetcher, "search_movie", fail)
    res = client.post("/api/load_movie", json={"tmdb_id": 5})
    assert res.status_code == expected
    assert "secret" not in res.get_data(as_text=True)
    assert client.post("/api/search", json={"query": "x"}).status_code == 502


def test_recheck_keeps_reviewed_warnings():
    from backend.reassess_warnings import keep_reviewed
    person = {"severity": 1, "confidence": 1.0, "notes": "Checked.", "reviewed": True}
    gemini = {"severity": 0, "confidence": 1.0, "notes": "None."}
    saved = {b: {"animal_abuse": person, "language": gemini} for b in ("spoiler_free", "spoiler_full")}
    new = {b: {"animal_abuse": gemini, "language": {**gemini, "severity": 2}} for b in saved}
    keep_reviewed(saved, new)
    for block in new.values():
        assert block["animal_abuse"] == person
        assert block["language"]["severity"] == 2


def test_note_is_not_a_warning_but_is_not_clear():
    from backend.app import WARNING_CATEGORIES, is_clear
    from backend.comfort_distance_recommender import comfort_find_movies
    cat = "miscarriage_pregnancy_loss"
    block = {c: {"severity": 0, "confidence": 1.0, "notes": "None."} for c in WARNING_CATEGORIES}
    film = {"tmdb_id": 1, "title": "Film", "year": "2000", "warnings": block}
    assert is_clear(block, cat)
    assert comfort_find_movies([film], [cat], top_n=1)
    block[cat]["note_only"] = True
    assert not is_clear(block, cat)
    assert is_clear(block, "animal_abuse")
    assert not comfort_find_movies([film], [cat], top_n=1)
