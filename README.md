# IoT Smart Saline Stand & Bedside Table

Hospital bedside IoT prototype by **[Azmaeen113](https://github.com/Azmaeen113)**: saline weight monitoring, fingerprint staff verification, Bangla/English bedside voice → **local LLM** role assignment, and a live React nurse-station dashboard — all synced through Firebase Realtime Database.

> Compact colourful Word report (diagrams + snippets for handwriting):  
> [`docs/Smart_Saline_Stand_Project_Report_new.docx`](docs/Smart_Saline_Stand_Project_Report_new.docx)  
> *(If the older `.docx` is open in Word, use this `_new` file — close Word and rename to drop `_new` when ready.)*  
> Regenerate: `python scripts/generate_project_report.py`

---

## Why this project matters

In busy wards, empty saline bags, missed patient calls, and unclear “who should respond” create delay and risk. This system turns the bedside into a **connected care point**: sensors watch IV fluid, patients speak requests in Bangla or English, AI assigns the right staff role, and the nursing station sees everything live — without flooding doctors with every bedside ask.

It is designed for **Bangladeshi and similar hospital settings**: mixed language, high patient load, limited nurse time, and a need for low-cost hardware that still feels modern and accountable.

---

## Key features & functionalities

| Feature | What it does |
|---------|----------------|
| **Smart saline monitoring** | HX711 load cell tracks bag weight %; low level creates a nurse alert + LED |
| **Bedside voice assistant** | Push-to-talk mic → Whisper transcript → **local LLM** picks Nurse / Utility / Food |
| **Safe medical routing** | Patient voice **never** pages a doctor directly; urgency → nurse + escalate flag |
| **Entity LED indicators** | Physical lights at bed for Doctor / Nurse / Utility / Food mirror Firebase tasks |
| **Fingerprint accountability** | Staff scan to complete tasks, clear LEDs, and log response performance |
| **Live nurse dashboard** | Overview, rooms, entity boards, saline gauge, voice feed, staff charts |
| **Bangla + English** | Patients can ask for food, cleaning, medicine, or help in either language |
| **Local AI classification** | Role assignment runs on **Ollama (qwen2.5)** on the hospital PC — lower cloud cost |
| **Realtime sync** | ESP32 ↔ Firebase ↔ React so ward board and bed LEDs stay consistent |
| **Demo-ready workflow** | Enroll fingerprints, admit patients, calibrate weight, test voice end-to-end |

---

## How it helps hospitals & medical systems

**For patients**
- Faster help without waiting for a nurse to walk past and notice them  
- Natural speech (including Bangla) instead of only call bells that give no context  
- Fewer empty-IV surprises when weight monitoring triggers early alerts  

**For nurses & ward staff**
- Clear task queues by role (nurse / utility / food) instead of one overloaded bell  
- Bedside LEDs show *who* is needed before opening the app  
- Fingerprint completion builds a simple accountability trail and response-time stats  

**For doctors**
- Protected from non-clinical noise (food, sheets, water)  
- True urgency still surfaces via nurse escalation (`escalationSuggested: doctor`)  

**For hospital administration**
- Low-cost IoT path toward digital wards without replacing the whole HIS at once  
- Live visibility across beds for staffing and demo/training use  
- Data trail of voice requests and completed tasks for quality improvement  

**Significance for medical systems**
- Moves wards from **reactive call-bell culture** toward **structured, role-based digital triage**  
- Combines **IoT sensing + AI language understanding + identity** in one bedside unit  
- Fits teaching hospitals and labs as a scalable prototype for smart-bed / smart-stand programs  
- Supports **patient safety** (saline) and **service quality** (food, hygiene, nursing) in one loop  

![Hospital impact](docs/report-assets/impact.png)

---

## 1. Purpose (what the system does)

- Monitor saline bag weight (HX711 + load cell) and alert when low  
- Route patient voice requests to **Nurse / Utility / Food** (never Doctor directly)  
- Verify staff with fingerprint to complete tasks and clear LEDs  
- Live dashboard: beds, saline gauge, voice feed, entity tasks, staff analytics  

**Demo IDs:** bed `bed-a101` (patient Nihad) · device `ESP32-BED-A101` · Firebase `iot-project-f9851`

---

## 2. Architecture

```
┌─────────────────────────┐         ┌──────────────────────────┐
│  ESP32 Bedside Unit     │  WiFi   │  Firebase RTDB + Auth    │
│  HX711 · 4 LEDs · FP    │◄───────►│  beds · tasks · staff    │
│  INMP441 + PTT button   │         │  devices · voiceMessages │
└───────────┬─────────────┘         └────────────▲─────────────┘
            │ TCP :8788 / HTTP :8787              │ onValue
            ▼                                     │
┌─────────────────────────┐         ┌────────────┴─────────────┐
│  Voice API (Node.js)    │         │  React Web Dashboard     │
│  Whisper (STT cloud)    │────────►│  Vite + Tailwind         │
│  Ollama qwen2.5 (local) │  tasks  │  Saline · Voice · Entity │
└─────────────────────────┘         └──────────────────────────┘
```

Diagram assets: `docs/report-assets/arch.png`

---

## 3. Hardware — pin diagram (canonical DevKit V1)

**Sketch:** `arduino ide/sample/` (`config.h`)

| Component | GPIO / Power | Wiring notes |
|-----------|--------------|--------------|
| HX711 DOUT / SCK | **4 / 2** · 3.3V | Load cell |
| LED Doctor / Nurse / Utility / Food | **27 / 26 / 25 / 33** | Anode → GPIO, cathode → 220Ω → GND |
| Fingerprint RX / TX | **16 / 17** · **VCC 5V** | Sensor TX→16, RX→17 |
| INMP441 SCK / WS / SD | **14 / 15 / 32** · **3.3V only** | L/R → GND (left channel) |
| Push-to-talk | **13** → GND | `INPUT_PULLUP`, active LOW |

![Pin map](docs/report-assets/pins.png)

### Alternate build (ESP32-S3 portable)

`arduino ide/sample-portable/` · `firmware/saline-stand-esp32/`: HX711 **1/2**, LEDs **4/5/6/7**, FP **8/18**, mic **40/39/41**, PTT **10**, saline low threshold **50%**.

---

## 4. Wiring & circuit connections

![Wiring](docs/report-assets/wiring.png)

| Module | Critical power rule |
|--------|---------------------|
| INMP441 | **3.3V only** — 5V destroys the mic |
| Fingerprint (R307/AS608) | Usually **5V (VIN)** |
| HX711 | **3.3V** on DevKit sample build |
| LEDs | Series **220Ω** |
| Upload tip | If flash fails, disconnect HX711 from GPIO 2/4 |

---

## 5. Voice + local LLM working flow

![Voice flow](docs/report-assets/voice_flow.png)

![LLM path](docs/report-assets/llm.png)

```
Hold PTT → I2S PCM @ 16 kHz
  → TCP stream to PC :8788  (or HTTP WAV upload on older sample sketch)
  → Auto-gain + WAV
  → OpenAI Whisper → transcript (Bangla/English)
  → Local Ollama qwen2.5:3b-instruct → JSON {entity, description, escalation, sentiment}
  → Keyword-rule merge (safety)
  → Firebase: voiceMessages + lastVoice + tasks + entityLEDs
  → Dashboard live feed + physical LED
```

**Business rule:** patient voice never sets `entity: "doctor"`. Emergency / doctor request → `nurse` + `escalationSuggested: "doctor"`.

### Local LLM env (`backend/voice-api/.env`)

```env
OPENAI_API_KEY=sk-...                 # Whisper STT only
LOCAL_LLM_BASE_URL=http://127.0.0.1:11434/v1
LOCAL_LLM_MODEL=qwen2.5:3b-instruct
LOCAL_LLM_API_KEY=ollama-local
VOICE_API_KEY=saline-voice-demo-key
```

Setup guide: [`docs/LOCAL_LLM_SETUP.md`](docs/LOCAL_LLM_SETUP.md)

---

## 6. Important code snippets

### Firmware pins (`arduino ide/sample/config.h`)

```cpp
#define HX711_DOUT_PIN 4
#define HX711_SCK_PIN  2
#define LED_DOCTOR_PIN  27
#define LED_NURSE_PIN   26
#define LED_UTILITY_PIN 25
#define LED_FOOD_PIN    33
#define FP_RX_PIN 16
#define FP_TX_PIN 17
#define I2S_SCK_PIN 14
#define I2S_WS_PIN  15
#define I2S_SD_PIN  32
#define VOICE_BTN_PIN 13
```

### Voice server secrets (TCP build)

```cpp
#define VOICE_SERVER_IP   "192.168.0.168"  // your PC LAN IP
#define VOICE_SERVER_PORT 8788
#define VOICE_API_KEY     "saline-voice-demo-key"
```

### Classification contract (`backend/voice-api/classify.js`)

```js
// entity ∈ nurse | utility | food | none   — never "doctor"
// medical urgency → nurse + escalationSuggested: "doctor"
// source: local-llm | local-llm+rules | fallback-rules
```

### Web routes

```
/login  ·  /  ·  /room/:roomId  ·  /entity/:entity
/fingerprints  ·  /staff
```

---

## 7. Web dashboard

![Web map](docs/report-assets/web.png)

| Page | Role |
|------|------|
| Overview | Beds, online devices, **VoiceLiveFeed** |
| Room / Bed | Saline gauge, admit, tare/calibrate, voice widget |
| Entity dashboards | Pending tasks per Nurse/Doctor/Utility/Food |
| Fingerprint | Enroll / test / clear + LED/buzzer tests |
| Staff | CRUD + performance charts |

Stack: React + Vite + TypeScript + Tailwind + Firebase SDK + Recharts.

---

## 8. Firebase schema (compact)

```
beds/{bedId}/patient, saline, entityLEDs, lastVoice
tasks/{taskId}
staff/{staffId}          // fingerprintId, stats
devices/{ESP32-BED-A101} // heartbeat, enroll/test commands
voiceMessages/{id}
```

Seed: `cd firebase && node seed.js` (needs service-account JSON).

---

## 9. Quick start

### A. Local LLM (Ollama)

```powershell
# Install Ollama, then:
& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" pull qwen2.5:3b-instruct
```

### B. Voice API

```powershell
cd backend/voice-api
npm install
# copy .env.example → .env and set OPENAI_API_KEY
npm start
# HTTP http://localhost:8787  ·  TCP :8788  ·  debug /debug
```

### C. Web app

```powershell
cd webapp
copy .env.example .env   # Firebase web config
npm install
npm run dev              # http://localhost:5173
```

### D. Firmware

1. Open `arduino ide/sample/` (DevKit) or `sample-portable/` (S3 / TCP stream)  
2. Copy `secrets.h.example` → `secrets.h` — WiFi, Firebase device password, **PC IP**  
3. Board: ESP32 Dev Module · upload 115200  
4. Same Wi‑Fi/hotspot as the PC running voice-api  

Full checklist: [`docs/TESTING_CHECKLIST.md`](docs/TESTING_CHECKLIST.md)

### E. Pipeline self-test (no hardware)

```powershell
cd backend/voice-api
node test-local-llm.mjs      # text → local LLM roles
node test-e2e-pipeline.mjs   # Whisper + LLM + HTTP
```

---

## 10. Project structure

| Path | Purpose |
|------|---------|
| `firmware/saline-stand-esp32/` | Canonical REST + TCP voice firmware |
| `arduino ide/sample/` | DevKit V1 Arduino IDE sketch (HTTP voice) |
| `arduino ide/sample-portable/` | Portable / S3 TCP voice build |
| `backend/voice-api/` | Whisper + **local Ollama** classifier |
| `webapp/` | React nurse dashboard (+ Netlify voice function) |
| `firebase/` | Rules + seed |
| `docs/` | Setup guides + **Word project report** |
| `scripts/generate_project_report.py` | Rebuild the `.docx` report |

---

## 11. Docs index

| Doc | Contents |
|-----|----------|
| [Project Report (.docx)](docs/Smart_Saline_Stand_Project_Report.docx) | Compact colourful report for handwriting |
| [docs/README.md](docs/README.md) | Architecture & business rules |
| [FIRMWARE_SETUP.md](docs/FIRMWARE_SETUP.md) | Arduino IDE, libraries, calibration |
| [VOICE_MIC_SETUP.md](docs/VOICE_MIC_SETUP.md) | INMP441 wiring + voice pipeline |
| [LOCAL_LLM_SETUP.md](docs/LOCAL_LLM_SETUP.md) | Ollama install & models |
| [TESTING_CHECKLIST.md](docs/TESTING_CHECKLIST.md) | Live demo runbook |
| [DEPLOY.md](docs/DEPLOY.md) | Netlify deploy |
| [full_system_documentation.md](full_system_documentation.md) | Master handbook |

---

## Contributor

Repository: [github.com/Azmaeen113/iot](https://github.com/Azmaeen113/iot)  
Primary contributor: **Azmaeen113**
