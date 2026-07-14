# AI Handoff Context & Project State

## System Overview
- **Project:** Saline Stand IoT (bedside saline + fingerprint + INMP441 PTT voice).
- **Firmware:** `arduino ide/sample/` (DevKit, HTTP voice) · `arduino ide/sample-portable/` & `firmware/saline-stand-esp32/` (TCP voice).
- **Web:** `webapp/` → `http://localhost:5173/`
- **Voice API:** `backend/voice-api/` → HTTP **8787** + TCP **8788** · Whisper + **local Ollama** (`qwen2.5:3b-instruct`)
- **Report:** `docs/Smart_Saline_Stand_Project_Report.docx`

---

## Hardware Pinout (ESP32 DevKit V1 — canonical)

| Component | ESP32 Pin |
|---|---|
| INMP441 SCK / WS / SD | GPIO **14 / 15 / 32** (VDD 3.3V, L/R→GND) |
| PTT switch | GPIO **13** → GND |
| Fingerprint RX / TX | GPIO **16 / 17** (VCC **5V**) |
| LED Doctor / Nurse / Utility / Food | GPIO **27 / 26 / 25 / 33** |
| HX711 DOUT / SCK | GPIO **4 / 2** |

> Do not use the older 18/19 utility/food pin notes — those conflict with `arduino ide/sample/config.h`.

---

## Pipeline highlights

1. Fingerprint enroll/test/clear from web → device commands in Firebase.  
2. TCP voice: ESP32 → `VOICE_SERVER_IP:8788` PCM → Whisper → local LLM → Firebase.  
3. Classification sources: `local-llm`, `local-llm+rules`, `fallback-rules`.  
4. Model kept warm with Ollama `keep_alive: -1` on server start.

---

## Status
- Fingerprint / LEDs / mic / voice API / web: working when wired to the pin table above.  
- Contributor / remote: **Azmaeen113** · `https://github.com/Azmaeen113/iot`
