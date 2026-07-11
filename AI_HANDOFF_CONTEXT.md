# AI Handoff Context & Project State

## System Overview
- **Project Name:** Saline Stand IoT System (Bedside Saline Monitor + Fingerprint Staff Access + INMP441 Push-To-Talk Voice Assistance).
- **Firmware Path:** `arduino ide/sample-portable/sample-portable.ino` (and `firmware/saline-stand-esp32/saline_stand_esp32.ino`).
- **Web App Path:** `webapp/` (React + Vite + TailwindCSS, running at `http://localhost:5173/`).
- **Voice API Server Path:** `backend/voice-api/` (`server.js` & `classify.js`, running on HTTP Port 8787 and TCP Stream Port 8788).

---

## Hardware Pinout (ESP32 DevKit V1 - Verified & Working)

| Component | Pin Name | ESP32 Pin | Details / Function |
|---|---|---|---|
| **INMP441 Mic** | **SCK** | **GPIO 14** | Native I2S0 Bit Clock |
| **INMP441 Mic** | **WS** | **GPIO 15** | Native I2S0 Word Select Clock |
| **INMP441 Mic** | **SD** | **GPIO 32** | Native I2S0 Serial Data In |
| **INMP441 Mic** | **VDD** | **3.3V** | 3.3V Power rail (NOT 5V) |
| **INMP441 Mic** | **GND** | **GND** | Ground rail |
| **INMP441 Mic** | **L/R** | **GND** | Tied to GND (Left Channel) |
| **Tactical Switch**| **Pin 1/2** | **GPIO 13 ➔ GND** | Push-to-Talk Switch (`INPUT_PULLUP`) |
| **Fingerprint** | **RX** | **GPIO 16** | SoftwareSerial RX (FPM10A / AS608) |
| **Fingerprint** | **TX** | **GPIO 17** | SoftwareSerial TX |
| **Doctor LED** | **+ Anode** | **GPIO 27** | Doctor role status LED |
| **Nurse LED** | **+ Anode** | **GPIO 26** | Nurse role status LED |
| **Utility LED** | **+ Anode** | **GPIO 18** | Utility role status LED |
| **Food LED** | **+ Anode** | **GPIO 19** | Food role status LED |

---

## Pipeline & Architectural Highlights

1. **Fingerprint & LED Verification:**
   - Fingerprint clear, enroll, and test verification buttons work across all staff entities.
   - All 4 LEDs test button confirmed functional.

2. **TCP Socket Voice Streaming:**
   - ESP32 opens TCP socket connection to `192.168.0.107:8788`.
   - Streams 512-byte 16kHz PCM audio chunks live while button is held (zero ESP32 RAM limit!).
   - Server receives stream on button release, prepends 44-byte WAV header, applies Auto-Gain Boost (up to 75% full-scale volume), and runs Whisper STT + AI role classification.
   - Web app renders HTML5 `<audio controls>` player and updates live feed.

---

## Current Status
- **Fingerprint:** ✅ WORKING
- **LEDs (All 4):** ✅ WORKING
- **Microphone (INMP441):** ✅ WORKING
- **Voice API Server:** ✅ WORKING (Port 8787 HTTP / Port 8788 TCP Stream)
- **Web App:** ✅ WORKING (`http://localhost:5173/`)
