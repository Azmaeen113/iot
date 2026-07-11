# Bedside microphone → AI → Firebase task

Patient speaks into a mic on the **ESP32**. Audio goes to an **AI backend** (Whisper speech-to-text + GPT role assignment). The ESP32 then creates a **task in Firebase**, which appears on the dashboard and lights the matching LED.

```
Patient mic (INMP441) + button
        ↓ ESP32 records 3s WAV
AI backend (Whisper + GPT)
        ↓ entity + description
ESP32 writes /tasks + entityLEDs
        ↓
Dashboard (live) + physical LED
```

**Business rule:** patient voice never creates a Doctor task. Medical urgency → Nurse + `escalationSuggested: "doctor"`.

---

## Hardware (extra parts)

| Part | Notes |
|------|--------|
| **INMP441** I2S MEMS microphone | Common ESP32 mic module |
| Push button | Momentary, one side to **GPIO 13**, other to **GND** |

### INMP441 wiring

| INMP441 | ESP32 |
|---------|--------|
| VDD | **3.3V** |
| GND | **GND** |
| SD (DOUT) | **GPIO 32** |
| WS | **GPIO 15** |
| SCK | **GPIO 14** |
| L/R | **GND** (left channel) |

Button: **GPIO 13** ↔ button ↔ **GND** (uses internal pull-up).

---

## Software flow

1. Press button → Nurse LED blinks on while recording **3 seconds**
2. ESP32 uploads WAV to `VOICE_API_URL`
3. Backend: Whisper transcript → GPT picks `nurse` / `utility` / `food`
4. ESP32 POSTs task to Firebase and turns on that entity’s LED
5. Dashboard shows the task in real time

---

## Run the AI backend (required)

ESP32 cannot run Whisper/GPT on-chip. You need the voice API running.

### Option A — Local PC (best for lab / hotspot)

1. Get an [OpenAI API key](https://platform.openai.com/api-keys) (Whisper + gpt-4o-mini).
2. On your PC (same WiFi/hotspot as ESP32):

```powershell
cd "f:\E\Downloads\IOT project\backend\voice-api"
npm install
$env:OPENAI_API_KEY = "sk-your-key-here"
$env:VOICE_API_KEY = "saline-voice-demo-key"
npm start
```

3. Find your PC’s LAN IP (`ipconfig` → IPv4, e.g. `192.168.43.10`).
4. In `arduino ide/sample/secrets.h`:

```cpp
#define VOICE_API_URL "http://192.168.43.10:8787/voice"
#define VOICE_API_KEY "saline-voice-demo-key"
```

5. Flash ESP32 again after changing `secrets.h`.

### Option B — Netlify (public URL)

1. Deploy the webapp to Netlify (see `docs/DEPLOY.md`).
2. Enable **AI Gateway** on the site (Netlify UI) so Whisper/GPT work without your own key after first deploy.
3. Set env var `VOICE_API_KEY=saline-voice-demo-key` in Netlify.
4. In `secrets.h`:

```cpp
#define VOICE_API_URL "https://YOUR_SITE.netlify.app/.netlify/functions/voice"
#define VOICE_API_KEY "saline-voice-demo-key"
```

---

## Firmware flags (`config.h`)

```cpp
#define ENABLE_VOICE_MIC true
```

Set `false` if you have no mic yet (rest of the stand still works).

---

## Test

1. Voice API running + `OPENAI_API_KEY` set  
2. ESP32 online (Serial: WiFi + Firebase OK)  
3. Press button, say clearly: **"I am hungry, I need food"**  
4. Serial: transcript + `Voice task → food`  
5. Web dashboard → Food tasks → new pending task  
6. Food LED (GPIO 33) ON  

Try medical: **"I can't breathe, I need a doctor"** → Nurse task with escalation (not Doctor).

---

## Browser widget

The bed page still has a **browser fallback** mic/text box for demos without hardware. The real patient path is the **ESP32 bedside mic**.
