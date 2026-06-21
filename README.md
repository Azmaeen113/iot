# IoT Smart Saline Stand

University lab project — live saline weight monitoring with ESP32, HX711 load cell, and Firebase Realtime Database.

## Architecture

```
ESP32 + HX711  →  Firebase Realtime DB  →  React web app (live gauge)
```

## Quick start

### Web app (live dashboard)

```bash
cd webapp
cp .env.example .env   # fill Firebase values
npm install
npm run dev
```

Open http://localhost:5173 — weight updates every ~2 seconds when the ESP32 is running.

### ESP32 firmware

1. Open `firmware/saline-stand-esp32/saline_stand_esp32.ino` in Arduino IDE
2. Copy `secrets.h.example` → `secrets.h`, fill WiFi + Firebase credentials
3. Install libraries: **HX711**, **ArduinoJson** v7+
4. Calibrate load cell (`CALIBRATION_MODE true` in `config.h`) — see `docs/FIRMWARE_SETUP.md`
5. Flash to ESP32 Dev Module @ 115200 baud

### Firebase seed data

```bash
cd firebase
npm install
# Place service account JSON as firebase/service-account.json (not committed)
node seed.js
```

## Project structure

| Folder | Purpose |
|--------|---------|
| `firmware/saline-stand-esp32/` | ESP32 + HX711 + Firebase REST |
| `webapp/` | React + Vite + Tailwind live dashboard |
| `firebase/` | Security rules + seed script |
| `docs/` | Setup guides |

## Hardware wiring

| HX711 | ESP32 |
|-------|-------|
| VCC | 3.3V |
| GND | GND |
| DT | GPIO 4 |
| SCK | GPIO 2 |

Full wiring and demo checklist: [`docs/WEIGHT_SLICE_SETUP.md`](docs/WEIGHT_SLICE_SETUP.md)

## Firebase project

- Project: `iot-project-f9851`
- Realtime Database: `beds/bed-a101/saline` (live weight)
- Device ID: `ESP32-BED-A101`
