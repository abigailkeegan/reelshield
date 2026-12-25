"""Plots from Wikipedia: finding them, using them, and coping without them."""
import json

import pytest
import requests

from backend import wikipedia
from tests.conftest import MOCK_WARNINGS
from tests.test_safety import app_module, set_gemini  # noqa: F401

PAGE = "A film.\n\n== Plot ==\nEllie has a miscarriage.\n=== Part 2 ===\nCarl {flies}.\n\n== Cast ==\nEd Asner"


def fake_api(extract, sitelinks=None, hits=None):
    def api(host, **params):
        if params.get("list") == "search":
            assert params["srsearch"] == "haswbstatement:P345=tt1049413"
            return {"query": {"search": [{"title": "Q1"}] if hits is None else hits}}
        if params["action"] == "wbgetentities":
            return {"entities": {"Q1": {"sitelinks": {"enwiki": {"title": "Up"}} if sitelinks is None else sitelinks}}}
        return {"query": {"pages": [{"title": "Up (2009 film)", "extract": extract, "revisions": [{"revid": 7}]}]}}
    return api


def test_plot_is_found_with_all_its_parts(monkeypatch):
    monkeypatch.setattr(wikipedia, "_api", fake_api(PAGE))
    plot = wikipedia.fetch_plot("tt1049413")
    assert "miscarriage" in plot["text"] and "Carl" in plot["text"]
    assert "Asner" not in plot["text"]
    assert plot["url"].endswith("oldid=7")


@pytest.mark.parametrize("api", [
    fake_api(PAGE, hits=[]), fake_api(PAGE, sitelinks={}), fake_api("A film.\n\n== Cast ==\nX"),
])
def test_no_plot(monkeypatch, api):
    monkeypatch.setattr(wikipedia, "_api", api)
    assert wikipedia.fetch_plot("tt1049413") is None


@pytest.mark.parametrize("imdb_id", [None, "", "nope", "tt1|P31=Q5"])
def test_bad_ids_are_not_looked_up(monkeypatch, imdb_id):
    monkeypatch.setattr(wikipedia, "_api", lambda *a, **k: pytest.fail("looked up"))
    assert wikipedia.fetch_plot(imdb_id) is None


def test_busy_server_is_an_outage_not_a_missing_plot(monkeypatch):
    class Busy:
        def raise_for_status(self): pass
        def json(self): return {"error": {"code": "ratelimited"}}
    monkeypatch.setattr(wikipedia.requests, "get", lambda *a, **k: Busy())
    monkeypatch.setattr(wikipedia.time, "sleep", lambda s: None)
    with pytest.raises(requests.RequestException):
        wikipedia.fetch_plot("tt1049413")


def test_plot_reaches_gemini_and_its_source_is_saved(client, app_module, monkeypatch):  # noqa: F811
    source = {"title": "Up (2009 film)", "url": "https://example.org/up"}
    monkeypatch.setattr(app_module, "fetch_plot", lambda i: {**source, "text": "Ellie has a {miscarriage}."})
    warnings = client.post("/api/load_movie", json={"tmdb_id": 597}).get_json()["warnings"]
    assert "Ellie has a {miscarriage}." in app_module.prompts[-1]
    assert warnings["plot_source"] == source
    assert "miscarriage" not in json.dumps(app_module.db.get_movie(597))


def test_wikipedia_outage_does_not_block_warnings(client, app_module, monkeypatch):  # noqa: F811
    def down(imdb_id):
        raise requests.ConnectionError()
    monkeypatch.setattr(app_module, "fetch_plot", down)
    set_gemini(app_module, json.dumps(MOCK_WARNINGS))
    warnings = client.post("/api/load_movie", json={"tmdb_id": 597}).get_json()["warnings"]
    assert warnings["spoiler_free"]["violence_gore"]["severity"] == 2
    assert "plot_source" not in warnings
