"""Find a film's plot on Wikipedia, matched by IMDb ID so remakes don't mix."""
import re
import time

import requests

HEADERS = {"User-Agent": "ReelShield/1.0 (https://github.com/abigailkeegan/reelshield)"}
PLOT = re.compile(
    r"^== *(?:Plot|Synopsis|Story|Premise)\b[^=\n]*==\n(.*?)(?=^== *[^=]|\Z)",
    re.IGNORECASE | re.MULTILINE | re.DOTALL,
)
MAX_CHARS = 8000


def _api(host, **params):
    params.update(format="json", formatversion=2)
    for attempt in range(3):
        r = requests.get(f"https://{host}/w/api.php", params=params, headers=HEADERS, timeout=10)
        r.raise_for_status()
        data = r.json()
        # A busy server answers 200 with an "error" and no results.
        if "error" not in data:
            return data
        time.sleep(2 * (attempt + 1))
    raise requests.RequestException(data["error"].get("code", "unknown error"))


def fetch_plot(imdb_id):
    """Return {"title", "url", "text"}, or None if there is no plot to use.

    Raises requests.RequestException if Wikipedia can't be reached."""
    if not re.fullmatch(r"tt\d+", imdb_id or ""):
        return None
    try:
        hits = _api("www.wikidata.org", action="query", list="search", srlimit=1,
                    srsearch=f"haswbstatement:P345={imdb_id}")["query"]["search"]
        if not hits:
            return None
        item = hits[0]["title"]
        links = _api("www.wikidata.org", action="wbgetentities", ids=item, props="sitelinks",
                     sitefilter="enwiki")["entities"][item].get("sitelinks") or {}
        if "enwiki" not in links:
            return None
        page = _api("en.wikipedia.org", action="query", prop="extracts|revisions", rvprop="ids",
                    explaintext=1, redirects=1, titles=links["enwiki"]["title"])["query"]["pages"][0]
        match = PLOT.search(page.get("extract") or "")
        text = match.group(1).strip() if match else ""
        if not text:
            return None
        return {
            "title": page["title"],
            "url": f"https://en.wikipedia.org/w/index.php?oldid={page['revisions'][0]['revid']}",
            "text": text[:MAX_CHARS],
        }
    except requests.RequestException:
        raise
    except (ValueError, KeyError, IndexError, TypeError) as e:
        print(f"Wikipedia plot skipped for {imdb_id}: {type(e).__name__}")
        return None
