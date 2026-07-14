# 🏥 Smart Saline Stand & Bedside Assistant — End-to-End System Handbook

Master technical overview for the **Smart Saline Stand & Bedside Assistant**. For a compact colourful Word report (diagrams + snippets), see [`docs/Smart_Saline_Stand_Project_Report.docx`](docs/Smart_Saline_Stand_Project_Report.docx).

---

## 1. System Architecture Overview

Three core parts:

1. **ESP32 IoT Firmware** — weight sensor, mic, fingerprint, entity LEDs; syncs with Firebase; streams voice to the PC.  
2. **Web Dashboard (React + TypeScript + Vite)** — live saline, rooms, tasks, staff, voice feed.  
3. **Voice AI Server (Node.js)** — TCP/HTTP audio → **OpenAI Whisper** (STT) → **local Ollama LLM** (role/sentiment) → Firebase writes.

### Data & Control Flow

```mermaid
graph TD
    ESP32[ESP32 Bedside Unit] <-->|Realtime DB Sync| Firebase[(Firebase Realtime Database)]
    ESP32 -->|TCP Socket Stream: Port 8788| VoiceAPI[Voice API Server Node.js]
    VoiceAPI -->|Whisper STT| OpenAI[OpenAI Whisper]
    VoiceAPI -->|Role JSON| Ollama[Local Ollama qwen2.5]
    VoiceAPI -->|Save Messages & Tasks| Firebase
    WebDashboard[React Web Dashboard] <-->|Firebase SDK Client| Firebase
```

---

## 2. Hardware Specifications & Pin Connections

Canonical verified build: **ESP32 DevKit V1** — `arduino ide/sample/config.h`.

> **Power caution:** INMP441 **3.3V only**. Fingerprint modules usually need **5V**. Do not mix rails incorrectly.

### Pinout (canonical DevKit)

| Component | ESP32 GPIO | Notes |
| :--- | :--- | :--- |
| INMP441 VDD / GND / L/R | 3.3V / GND / GND | Left channel |
| INMP441 SCK / WS / SD | **14 / 15 / 32** | I2S |
| Fingerprint VCC / TX→RX / RX→TX | **5V** / **16** / **17** | R307/AS608 |
| HX711 VCC / DOUT / SCK | 3.3V / **4** / **2** | Load cell |
| PTT button | **13** → GND | `INPUT_PULLUP` |
| LED Doctor / Nurse / Utility / Food | **27 / 26 / 25 / 33** | 220Ω to GND |

### Alternate (ESP32-S3 portable / `firmware/saline-stand-esp32`)

HX711 **1/2** · LEDs **4/5/6/7** · FP **8/18** · mic **40/39/41** · PTT **10** · optional weight switch **11** · buzzer **15** · saline low **50%**.

---

## 3. Realtime Database Schema

```json
{
  "beds": {
    "bed-a101": {
      "bedNumber": "A-101",
      "roomId": "room-a1",
      "patient": { "name": "Nihad Hossain" },
      "saline": { "percentRemaining": 96, "status": "active" },
      "entityLEDs": { "doctor": false, "nurse": false, "utility": false, "food": false },
      "lastVoice": { "transcript": "...", "entity": "food", "sentiment": "Neutral" }
    }
  },
  "staff": { "staff-nurse1": { "name": "Arif Hossain", "role": "nurse", "fingerprintId": 2 } },
  "tasks": { "-id": { "bedId": "bed-a101", "entity": "food", "status": "pending", "source": "voice" } },
  "devices": { "ESP32-BED-A101": { "wifiConnected": true, "firmwareVersion": "1.0.0" } },
  "voiceMessages": { "-id": { "transcript": "...", "entity": "food", "audioUrl": "..." } }
}
```

---

## 4. Voice Pipeline

1. **TCP push-to-talk** (preferred): ESP32 streams 16-bit mono PCM to `VOICE_SERVER_IP:8788`.  
2. Server wraps WAV, applies auto-gain, runs Whisper, then **local LLM** classification.  
3. Writes `voiceMessages`, `beds/.../lastVoice`, optional `tasks` + `entityLEDs`.  
4. Web `VoiceLiveFeed` plays `/recordings/latest.wav` and shows transcript/role.

Classification entities: `nurse` | `utility` | `food` | `none` (never `doctor`).

Env: see `backend/voice-api/.env.example` and `docs/LOCAL_LLM_SETUP.md`.

```cpp
#define VOICE_SERVER_IP   "192.168.0.168"
#define VOICE_SERVER_PORT 8788
#define VOICE_API_KEY     "saline-voice-demo-key"
```

---

## 5. Quick setup checklist

1. Seed Firebase (`firebase/seed.js`)  
2. Start Ollama + `qwen2.5:3b-instruct`  
3. `cd backend/voice-api && npm start`  
4. `cd webapp && npm run dev`  
5. Flash firmware with matching `secrets.h`  
6. Hold PTT → speak → release → verify task + LED  

Compact Word report: `docs/Smart_Saline_Stand_Project_Report.docx`  
Root overview: `README.md`
