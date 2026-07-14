# IoT Smart Saline Stand & Bedside Table

University lab prototype: ESP32 saline weight monitoring, entity LEDs, fingerprint task completion, bedside voice (Whisper + **local Ollama LLM**), and a React dashboard — all connected through **Firebase Realtime Database**.

## Architecture

```
┌─────────────────────────┐
│   ESP32 DevKit V1        │
│  - HX711 + Load Cell     │──┐
│  - 4× LED (entities)     │  │   WiFi REST
│  - R307 Fingerprint      │  │
│  - INMP441 mic + button  │──┼──► Voice API :8787/:8788
└─────────────────────────┘  │     Whisper + Ollama (local)
                              │         │
                              ▼         ▼ role + description
                    ┌──────────────────┐
                    │ Firebase RTDB    │◄──── React dashboard (live)
                    │ + Auth           │
                    └──────────────────┘
```

See `docs/VOICE_MIC_SETUP.md` and `docs/LOCAL_LLM_SETUP.md`.

| Layer | Path | Role |
|-------|------|------|
| Firmware | `firmware/saline-stand-esp32/` | Weight, LEDs, fingerprint, TCP voice |
| Arduino IDE (DevKit) | `arduino ide/sample/` | Verified pin map + HTTP voice |
| Arduino IDE (portable) | `arduino ide/sample-portable/` | S3 / TCP voice variant |
| Web app | `webapp/` | Nurse/doctor dashboards, voice feed |
| Voice API | `backend/voice-api/` | STT + local LLM classification |
| Firebase | `firebase/` | Rules, seed script |
| Report | `docs/Smart_Saline_Stand_Project_Report.docx` | Compact Word report |

## Tech stack

- **MCU:** ESP32 DevKit V1 (canonical) / ESP32-S3 portable variant  
- **Sensors:** HX711 + load cell, R307/AS608 fingerprint, INMP441 I2S mic  
- **AI:** OpenAI Whisper (STT) + local **qwen2.5:3b-instruct** via Ollama  
- **Backend:** Firebase Realtime Database + Auth  
- **Frontend:** React, Vite, TypeScript, Tailwind, Recharts  

## Data model (RTDB)

- `beds/<bedId>` — patient, saline, `entityLEDs`, `lastVoice`
- `tasks/<taskId>` — pending/done tasks
- `staff/<staffId>` — roles, `fingerprintId`, stats
- `devices/<deviceId>` — heartbeat + fingerprint commands
- `voiceMessages/<id>` — bedside voice log

## Quick start

1. **Firebase:** Enable Realtime Database + Email/Password + Anonymous auth. Create device user for ESP32.  
2. **Seed:** `cd firebase && npm install && node seed.js`  
3. **Ollama:** pull `qwen2.5:3b-instruct` (see `LOCAL_LLM_SETUP.md`)  
4. **Voice API:** `cd backend/voice-api && npm start`  
5. **Firmware:** `secrets.h.example` → `secrets.h`, set WiFi + **VOICE_SERVER_IP** / PC IP  
6. **Web:** `cd webapp && npm run dev`  
7. **Demo:** `docs/TESTING_CHECKLIST.md`

## Hardware pins (ESP32 DevKit — canonical)

| Component | GPIO |
|-----------|------|
| HX711 DOUT / SCK | 4 / 2 |
| LED Doctor / Nurse / Utility / Food | 27 / 26 / 25 / 33 |
| Fingerprint RX / TX | 16 / 17 |
| INMP441 SCK / WS / SD | 14 / 15 / 32 |
| PTT button | 13 |

Fingerprint **VCC → 5V**. INMP441 **VDD → 3.3V**. LEDs via 220Ω to GND.

> ESP32-S3 portable build uses different GPIOs — see root `README.md` §3.

## Business rules

- Patient voice **never** creates Doctor tasks — Nurse + `escalationSuggested: "doctor"`.  
- LEDs mirror `beds/<id>/entityLEDs`.  
- Saline low threshold: **5%** on DevKit sample · **50%** on portable/firmware builds.  

## Further reading

- [FIRMWARE_SETUP.md](./FIRMWARE_SETUP.md)  
- [VOICE_MIC_SETUP.md](./VOICE_MIC_SETUP.md)  
- [LOCAL_LLM_SETUP.md](./LOCAL_LLM_SETUP.md)  
- [TESTING_CHECKLIST.md](./TESTING_CHECKLIST.md)  
- [DEPLOY.md](./DEPLOY.md)  
- [Smart_Saline_Stand_Project_Report.docx](./Smart_Saline_Stand_Project_Report.docx)
