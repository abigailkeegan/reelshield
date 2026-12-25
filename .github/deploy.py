"""Copy the saved films and the app to Hugging Face."""
import re
import sqlite3
from pathlib import Path

from huggingface_hub import HfApi, hf_hub_download

SPACE = "abigailkeegan/ReelShield"
CACHE = "abigailkeegan/reelshield-cache"
DB = "data/movie_cache.seed.db"
HEADER = re.compile(r"\A---\n.*?\n---\n", re.DOTALL)

conn = sqlite3.connect(DB)
for table in ("users", "reviews", "watchlist", "user_sensitivities", "warning_feedback"):
    if conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]:
        raise SystemExit(f"{DB} has private data in {table}. Nothing was uploaded.")
conn.close()

# The Space's README starts with settings that Hugging Face needs. Keep them.
current = Path(hf_hub_download(SPACE, "README.md", repo_type="space")).read_text()
header = HEADER.match(current)
if not header:
    raise SystemExit("The Space's README has no settings block. Nothing was uploaded.")
readme = Path("README.md")
readme.write_text(header.group(0) + "\n" + readme.read_text())

api = HfApi()
api.upload_file(path_or_fileobj=DB, path_in_repo="movie_cache.db", repo_id=CACHE,
                repo_type="dataset", commit_message="Update saved films")
api.upload_folder(folder_path=".", repo_id=SPACE, repo_type="space",
                  ignore_patterns=[".git/*", "data/*.db", "**/__pycache__/*"],
                  commit_message="Update from GitHub")
print("Done. The Space is rebuilding.")
