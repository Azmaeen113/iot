# Bedside microphone → AI → Firebase task

Patient speaks into a mic on the **ESP32**. Audio goes to the **voice API** (Whisper speech-to-text + **local Ollama** role assignment). Results are written to **Firebase** (task + LED), which appear on the dashboard.

```
Patient mic (INMP441) + PTT button
        ↓ ESP32 streams PCM (TCP :8788) or uploads WAV (HTTP)
Voice API (Whisper + local qwen2.5)
        ↓ entity + description
Firebase /tasks + entityLEDs + voiceMessages
        ↓
Dashboard (live) + physical LED
```

**Business rule:** patient voice never creates a Doctor task. Medical urgency → Nurse + `escalationSuggested: "doctor"`.

---

## Hardware (extra parts)

| Part | Notes |
|------|--------|
| **INMP441** I2S MEMS microphone | Common ESP32 mic module |
| Push button | Momentary, one side to **GPIO 13**, other to **GND** (DevKit sample) |

### INMP441 wiring (DevKit sample)

| INMP441 | ESP32 |
|---------|--------|
| VDD | **3.3V** |
| GND | **GND** |
| SD (DOUT) | **GPIO 32** |
| WS | **GPIO 15** |
| SCK | **GPIO 14** |
| L/R | **GND** (left channel) |

Button: **GPIO 13** ↔ button ↔ **GND** (`INPUT_PULLUP`).

Portable/S3 build uses SCK/WS/SD **40/39/41** and PTT **GPIO 10**.

---

## Software flow

1. Hold PTT → ESP32 streams 16 kHz mono PCM over **TCP :8788** (portable/firmware)  
   or records and POSTs WAV to HTTP `/voice` (older `arduino ide/sample` sketch)  
2. Server: auto-gain → Whisper transcript → **local LLM** JSON role  
3. Server writes Firebase task + `entityLEDs` (and `voiceMessages`)  
4. Dashboard shows the task; ESP32 polls LEDs and lights the matching entity  

---

## Run the AI backend (required)

### Option A — Local PC (lab / hotspot) — recommended

1. Install **Ollama** and pull `qwen2.5:3b-instruct` — see [`LOCAL_LLM_SETUP.md`](./LOCAL_LLM_SETUP.md).  
2. OpenAI API key for **Whisper only** (classification is local).  
3. On your PC (same WiFi as ESP32):

```powershell
cd "f:\E\Downloads\IOT project\backend\voice-api"
npm install
# .env: OPENAI_API_KEY, LOCAL_LLM_*, VOICE_API_KEY
npm start
```

4. Find PC LAN IP (`ipconfig` → IPv4).  
5. In `secrets.h`:

```cpp
#define VOICE_API_URL "http://192.168.x.x:8787/voice"
#define VOICE_API_KEY "saline-voice-demo-key"
#define VOICE_SERVER_IP   "192.168.x.x"
#define VOICE_SERVER_PORT 8788
```

6. Flash ESP32 again after changing `secrets.h`.  
7. Debug player: `http://localhost:8787/debug`

### Option B — Netlify (public URL)

Cloud function uses Whisper + **gpt-4o-mini** (not local Ollama). See `docs/DEPLOY.md` and `webapp/netlify/functions/voice.mjs`.

---

## Test phrases

| Phrase | Expected entity |
|--------|-----------------|
| `খাবার দিন, খিদে পেয়েছে` | `food` |
| `রুমটা পরিষ্কার করুন` | `utility` |
| `আমার ওষুধ দরকার` | `nurse` |
| `ডাক্তার দরকার / can't breathe` | `nurse` + escalate doctor |
| `হ্যালো` | `none` (no task) |

Self-test without hardware:

```powershell
cd backend/voice-api
node test-local-llm.mjs
node test-e2e-pipeline.mjs
```
