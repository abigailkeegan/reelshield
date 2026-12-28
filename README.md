# ReelShield

ReelShield uses Gemini and TMDB to generate content warnings for movies. We built it for trauma survivors and caregivers who want more detail than an MPA rating before watching a film.

[Live demo](https://huggingface.co/spaces/abigailkeegan/ReelShield)

![Warnings and chat for one film](docs/screenshot.png)

## What it does

- Rates eight kinds of content as none, mild, moderate, or severe: violence and gore, self-harm and suicide, miscarriage and pregnancy loss, sexual content and nudity, animal abuse, substances, language, and horror.
- Answers questions about a film, with or without spoilers.
- Suggests similar films where the AI found none of a chosen kind of content.
- Finds films by mood, or for a group with different sensitivities.
- Saves watchlists, reviews, and sensitivity profiles for people with accounts.

## Free version

The app needs a server and a paid Gemini key. [`free-site/build.py`](free-site/build.py) turns the 418 saved films into plain files that need neither. You can search them, read their warnings, find similar films, use the mood buttons, and plan a group watch. It leaves out live chat, films that aren't saved, accounts, and typing your own mood. A few saved chats show how the live one works.

```bash
python free-site/build.py        # writes _site/, then open _site/index.html
```

GitHub Pages publishes it after each change to the main branch.

## Limits

**The warnings come from an AI and can be wrong.** Gemini relies on what it already knows about a film plus its Wikipedia plot and TMDB details. It does not watch the film.

**The first version often missed suicide and pregnancy loss.** In December 2026 we switched to a newer Gemini model, gave it each film's Wikipedia plot, and rechecked all 418 saved films. In films we hadn't used to adjust the prompt, 39 plots involve suicide or self-harm. The old version missed 21 of them and the new one missed none. That shows Gemini uses the plot. It can still miss things the plot leaves out, and 15 saved films had no plot to use. See [the results](docs/app-analysis.md#8-content-gemini-missed).

**Some warnings are probably wrong.** The new version sometimes stretches a warning, such as counting a death by alcoholism as suicide. We removed 48 warnings for suicide, pregnancy loss, or animal harm that looked wrong from Gemini's own notes. For 31 others, the old and new versions disagreed, so Abi reviewed them: 21 stayed, 9 were removed, and one moved to violence. She then set [rules for what counts](docs/warning-rules.md). Under those rules, 19 of the removed warnings went back and 17 animal harm warnings were added. Every one is in [this list](data-engineering/films-to-check.csv).

We don't know the overall accuracy. If something could harm you, check another source too.

**ReelShield doesn't check for flashing lights.** An earlier version did, but we had no data to check those warnings against, so we removed them. [Does the Dog Die](https://www.doesthedogdie.com/) has warnings for flashing lights.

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

The app is Flask with a plain HTML, CSS, and JavaScript page, and SQLite for storage. Gemini 3.5 Flash-Lite writes the warnings and chat replies. Three smaller pieces use the saved warnings:

- K-Means groups films with similar warnings.
- Logistic regression predicts an age bucket (family, teen, or adult) and shows a badge when it confidently disagrees with the official rating. It was right about 80% of the time across repeated tests on 366 films.
- MiniLM embeddings rank similar films and match moods.

## More detail

- [User testing and model results](docs/app-analysis.md)
- [Settings and API](docs/reference.md)
- [Database](data-engineering/README.md)
- [Personas](docs/personas/user-personas.md) and [wireframes](docs/wireframes/wireframes.md)

## Credits

Created by Abigail Keegan, Janvi Rautela, and Nobukhosi Sibanda for the Spring 2026 Analytics Capstone at Pace University, taught by Professor Yiqiao Yin. MIT license. Film details come from TMDB. Plots come from Wikipedia under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
