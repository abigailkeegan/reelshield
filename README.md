# ReelShield

ReelShield uses Gemini and TMDB to generate content warnings for movies. We built it for trauma survivors, people with photosensitive epilepsy, and caregivers who want more detail than an MPA rating before watching a film.

[Live demo](https://huggingface.co/spaces/abigailkeegan/ReelShield)

![Warnings and chat for one film](docs/screenshot.png)

## What it does

- Rates nine kinds of content as none, mild, moderate, or severe: violence and gore, self-harm and suicide, miscarriage and pregnancy loss, sexual content and nudity, animal abuse, substances, language, horror, and flashing lights. Flashing lights are only a warning when Gemini reports them. Otherwise the page says "Not checked."
- Answers questions about a film, with or without spoilers.
- Suggests similar films where the AI found none of a chosen kind of content.
- Finds films by mood, or for a group with different sensitivities.
- Saves watchlists, reviews, and sensitivity profiles for people with accounts.

## Limits

**The warnings come from an AI and can be wrong.** Gemini relies on what it already knows about a film plus its Wikipedia plot and TMDB details. It does not watch the film.

**Gemini often missed suicide and pregnancy loss.** We compared 45 films with their Wikipedia plots. Gemini said "none" for 6 of 10 films whose plots involve suicide or self-harm, and for all 3 that involve pregnancy loss. It was 100% confident each time. New checks now use the Wikipedia plot, but we haven't measured whether that helps, and the 418 saved films still have the old warnings. See [the results](docs/app-analysis.md#8-content-gemini-missed).

We don't know the overall accuracy, and flashing lights haven't been tested. If something could harm you, check another source too.

If Gemini fails or skips a category, the page says "Couldn't check," and nothing is saved, so the next visit tries again. An earlier [data audit](data-engineering/data-quality-audit.md) found 66 films stored with no warnings at all. We rechecked them, and 65 got warnings.

## Run it

You need [Docker](https://www.docker.com/products/docker-desktop), a free [TMDB key](https://www.themoviedb.org/settings/api), and a [Gemini key](https://aistudio.google.com/app/apikey).

```
cp .env.example .env                                  # then add your two keys
cp data/movie_cache.seed.db data/movie_cache.db       # optional: start with 418 saved films
docker compose up --build
```

Open http://localhost:7860.

To run it without Docker:

```
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export TMDB_API_KEY=your_key GEMINI_API_KEY=your_key DB_PATH=./data/movie_cache.db
gunicorn --bind 0.0.0.0:7860 --workers 1 --timeout 120 backend.app:app
```

Run the tests with `python -m pytest tests/`.

## How it's built

The app is Flask with a plain HTML, CSS, and JavaScript page, and SQLite for storage. Gemini 3.5 Flash-Lite writes the warnings and chat replies. The saved films were rated by Gemini 2.5 Flash, which Google has since retired. Three smaller pieces use the saved warnings:

- K-Means groups films with similar warnings.
- Logistic regression predicts an age bucket (family, teen, or adult) and shows a badge when it confidently disagrees with the official rating. It was right for 72% of 72 test films.
- MiniLM embeddings rank similar films and match moods.

## More detail

- [User testing and model results](docs/app-analysis.md)
- [Settings and API](docs/reference.md)
- [Database](data-engineering/README.md)
- [Personas](docs/personas/user-personas.md) and [wireframes](docs/wireframes/wireframes.md)

## Credits

Created by Abigail Keegan, Janvi Rautela, and Nobukhosi Sibanda for the Spring 2026 Analytics Capstone at Pace University, taught by Professor Yiqiao Yin. MIT license. Film details come from TMDB. Plots come from Wikipedia under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
