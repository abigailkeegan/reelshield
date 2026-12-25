"""The one place that talks to Gemini."""
import os

from google import genai
from google.genai import types

MODEL = os.environ.get("GEMINI_MODEL") or "gemini-3.5-flash-lite"
_client = None


def generate(prompt: str, thinking: str = "low") -> str:
    """Return Gemini's reply. thinking is "low" for speed or "medium" for care."""
    global _client
    if _client is None:
        _client = genai.Client(
            api_key=os.environ["GEMINI_API_KEY"],
            http_options=types.HttpOptions(timeout=90_000),  # milliseconds
        )
    reply = _client.models.generate_content(
        model=MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            max_output_tokens=32768,  # includes thinking
            thinking_config=types.ThinkingConfig(thinking_level=thinking),
        ),
    )
    if not reply.text:
        raise RuntimeError("Gemini returned no text.")
    return reply.text.strip()
