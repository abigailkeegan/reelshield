# Settings and API

## Settings

| Variable | Required | Description |
|----------|----------|-------------|
| `TMDB_API_KEY` | Yes | TMDB REST API key - used for search, metadata, keywords, MPA certifications |
| `GEMINI_API_KEY` | Yes | Google AI Studio key - drives all content-warning generation and chat |
| `OMDB_API_KEY` | No | OMDb key - enriches the "External Reviews" panel with IMDb / Rotten Tomatoes / Metacritic scores. Without it that section is simply empty. |
| `SECRET_KEY` | No (prod: Yes) | Flask session signing key. If unset, a fresh random key is generated on each container start, which invalidates existing user sessions. Set this to a stable value in production. |
| `DB_PATH` | No | SQLite file path inside the container. Defaults to `/data/movie_cache.db`. |
| `REELSHIELD_BASE` | No | Base URL `backend/seed_movies.py` hits to populate the cache. Defaults to `http://localhost:7860`. |
| `REELSHIELD_CACHE_REPO` | No | HF Dataset to hydrate `movie_cache.db` and the `.pkl` model artifacts from on cold start. Defaults to `abigailkeegan/reelshield-cache`. |
| `CLUSTER_MODEL_PATH` | No | Override path for the K-Means model. Defaults to `/data/cluster_model.pkl`. |
| `MPA_MODEL_PATH` | No | Override path for the MPA classifier. Defaults to `/data/mpa_classifier.pkl`. |
| `GEMINI_MODEL` | No | Gemini model to use. Defaults to `gemini-3.5-flash-lite`. |
| `PROMPT_ADMIN_TOKEN` | No | Admin token that unlocks the runtime "AI Prompt" editor. The prompt template is shared by all visitors, so editing is disabled unless this is set; when set, the editor must be given the matching token to save or reset. Leave unset to keep the prompt read-only. |

## API

### Movies

| Method | Endpoint | Body | Description |
|--------|----------|------|-------------|
| POST | /api/search | {"query": "Titanic"} | Search movies |
| POST | /api/load_movie | {"tmdb_id": 597, "spoiler_mode": false} | Load a movie and its warnings. `warnings` is null if the check failed. |
| POST | /api/chat | {"tmdb_id": 597, "message": "...", "spoiler_mode": false, "history": [{"role": "User", "content": "..."}]} | Ask about a movie. Load it first. The server doesn't store the history. |
| GET | /api/prompt | - | Get current AI prompt |
| POST | /api/prompt | {"prompt": "..."} | Update the prompt (needs an `X-Admin-Token` header) |
| POST | /api/prompt/reset | - | Reset the prompt (needs an `X-Admin-Token` header) |
| GET | /health | - | Health check |

### Accounts

| Method | Endpoint | Body | Description |
|--------|----------|------|-------------|
| POST | /api/register | {"username": "...", "password": "..."} | Create account |
| POST | /api/login | {"username": "...", "password": "..."} | Log in (sets session cookie) |
| POST | /api/logout | - | Clear session |
| GET | /api/me | - | Current user |

### Watchlist and profile

| Method | Endpoint | Body | Description |
|--------|----------|------|-------------|
| GET | /api/watchlist | - | List the user's watchlist |
| POST | /api/watchlist/<tmdb_id> | - | Add a movie |
| DELETE | /api/watchlist/<tmdb_id> | - | Remove a movie |
| GET | /api/watchlist/check/<tmdb_id> | - | Is this movie on the watchlist? |
| POST | /api/watchlist/rank | - | Rank watchlist by the user's sensitivities |
| GET | /api/profile/sensitivities | - | Read user sensitivity profile |
| POST | /api/profile/sensitivities | {"sensitivities": [...]} | Update profile |

### Reviews and recommendations

| Method | Endpoint | Body | Description |
|--------|----------|------|-------------|
| GET | /api/reviews/<tmdb_id> | - | User reviews for a film |
| POST | /api/reviews/<tmdb_id> | {"rating": 4, "review_text": "..."} | Post a review |
| GET | /api/external_reviews/<tmdb_id> | - | IMDb / RT / Metacritic scores (OMDb) |
| POST | /api/recommendations/<tmdb_id> | {"avoid_category": "violence_gore"} | Similar films where the AI found none of that category |
| GET | /api/content_twins/<tmdb_id> | - | K-Means cluster neighbors, ranked by distance in warning-vector space |
| POST | /api/feedback | {"movie_id": 597, "category": "...", "feedback_type": "warning", "rating": "up"} | Thumbs up/down on a warning or chat reply |

### Discover and group

| Method | Endpoint | Body | Description |
|--------|----------|------|-------------|
| POST | /api/discover | {"mood_input": "...", "avoid_categories": [...]} | Find films by mood and warnings to avoid |
| POST | /api/group/merge | {"members": [...]} | Merge multiple sensitivity profiles |
| POST | /api/group/recommend | {"merged_profile": {...}, "members": [...], "sensitivities": [...], "mood": "comedy"} | Find films with nothing the group wants to avoid |
