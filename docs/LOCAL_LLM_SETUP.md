# Local LLM for Voice Task Classification

The voice pipeline has two AI steps:

1. **Speech → text** (Whisper) — still runs on OpenAI. Only the audio is sent.
2. **Text → role/task JSON** (classification) — prefers **local Ollama** on your machine
   (`qwen2.5:3b-instruct`). If that fails, it falls back to **OpenAI** (`gpt-4o-mini`),
   then keyword rules. OpenAI is not removed.

## What runs where

| Step | Engine | Location |
|------|--------|----------|
| Transcription (audio → text) | OpenAI Whisper (`whisper-1`) | Cloud (needs `OPENAI_API_KEY`) |
| Classification (text → JSON) | `qwen2.5:3b-instruct` on Ollama | **Local first** (`http://127.0.0.1:11434`) |
| Classification fallback | OpenAI `gpt-4o-mini` | Cloud if Ollama fails (same `OPENAI_API_KEY`) |
| Last resort | Keyword rules | Offline / no API |

> Whisper is kept in the cloud because it only transcribes audio. If you later want a
> fully offline pipeline, swap it for a local `whisper.cpp` / `faster-whisper` server.

## One-time setup

1. **Install Ollama** (Windows): download and run the installer from
   <https://ollama.com/download>. After install, Ollama runs as a background service
   listening on `127.0.0.1:11434`.

2. **Pull the model** (≈2 GB, one-time download):

   ```powershell
   ollama pull qwen2.5:3b-instruct
   ```

   `qwen2.5:3b-instruct` is chosen because it is small (fast on a 4 GB GPU), understands
   both **Bangla and English**, and reliably returns JSON. On an NVIDIA GPU it responds
   in well under a second.

3. **Confirm it works:**

   ```powershell
   ollama run qwen2.5:3b-instruct "Reply with JSON only: {\"ok\":true}"
   ```

## Config (backend/voice-api/.env)

```env
# Speech-to-text (audio only)
OPENAI_API_KEY=sk-...

# Local classification LLM (Ollama, OpenAI-compatible API)
LOCAL_LLM_BASE_URL=http://127.0.0.1:11434/v1
LOCAL_LLM_MODEL=qwen2.5:3b-instruct
LOCAL_LLM_API_KEY=ollama-local

VOICE_API_KEY=saline-voice-demo-key
```

Then start the server as usual:

```powershell
cd backend/voice-api
npm start
```

On startup the server **warms up** the local model and pins it in VRAM with Ollama
`keep_alive: -1`, so the model does not unload after idle. Classification after warmup is typically
~1–3 s on an RTX 3050 (Whisper STT time is separate, cloud).

## How it behaves

- Classification results report `source: "local-llm"` (audio) or `source: "local-llm-text"` (browser).
- If the model returns `none` but Bangla/English keywords clearly match a role, keyword rules
  override it (`source: "local-llm+rules"`).
- If Ollama is not running or the model is missing, the server tries **OpenAI classify**
  (`gpt-4o-mini`, same `OPENAI_API_KEY`; source `openai` / `openai-text`).
- If that also fails, it falls back to keyword rules (`source: "fallback-rules"`).

## Swapping models

Any Ollama chat model works — just change `LOCAL_LLM_MODEL`. Options:

| Model | Size | Notes |
|-------|------|-------|
| `qwen2.5:3b-instruct` | ~2 GB | **Default.** Best Bangla + JSON at this size. |
| `qwen2.5:1.5b-instruct` | ~1 GB | Smaller/faster, weaker Bangla. |
| `llama3.2:3b` | ~2 GB | Good English, decent Bangla. |

No code changes needed — restart the server after editing `.env`.
