# IoT Smart Saline Stand & Bedside Table

University lab prototype: ESP32 saline weight monitoring, entity LEDs, fingerprint task completion, and a React dashboard — all connected through **Firebase Realtime Database**.

## Architecture

```
┌─────────────────────────┐
│   ESP32 DevKit V1        │
│  - HX711 + Load Cell     │──┐
│  - 4× LED (entities)     │  │   WiFi
│  - R307 Fingerprint      │  │
│  - INMP441 mic + button  │──┼──► Voice AI API (Whisper+GPT)
└─────────────────────────┘  │         │
                              │         ▼ role + description
                              ▼         │
                    ┌──────────────────┐│
                    │ Firebase RTDB    │◄┘  ESP32 creates /tasks
                    │ + Auth           │◄──── React dashboard (live)
                    └──────────────────┘
```

See `docs/VOICE_MIC_SETUP.md` for bedside mic wiring and AI backend.

| Layer | Path | Role |
|-------|------|------|
| Firmware | `firmware/saline-stand-esp32/` | Weight, LEDs, fingerprint, saline alerts |
| Arduino IDE copy | `arduino ide/sample/` | Same firmware, open as sketch `sample` |
| Web app | `webapp/` | Nurse/doctor dashboards, voice widget, charts |
| Firebase | `firebase/` | Rules, seed script |
| Docs | `docs/` | Setup, testing, deploy |

## Tech stack

- **MCU:** ESP32 DevKit V1, Arduino framework
- **Sensors:** HX711 + load cell, R307/AS608 fingerprint (optional `ENABLE_FINGERPRINT`)
- **Backend:** Firebase Realtime Database + Auth (device email for ESP32, anonymous for web)
- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, Recharts, react-router-dom

## Data model (RTDB)

- `beds/<bedId>` — patient, saline readings, `entityLEDs`
- `tasks/<taskId>` — pending/done tasks per bed + entity
- `staff/<staffId>` — roles, `fingerprintId`, performance stats
- `devices/<deviceId>` — `lastSeen`, `wifiConnected`, firmware version

See `firebase/seed.js` for a full example.

## Quick start

1. **Firebase:** Enable Realtime Database + Email/Password + **Anonymous** auth. Create device user for ESP32.
2. **Seed data:** Copy service account JSON to `firebase/service-account.json`, then `cd firebase && npm install && node seed.js`
3. **Firmware:** Copy `secrets.h.example` → `secrets.h`, fill WiFi + device password. Flash `arduino ide/sample` or `firmware/saline-stand-esp32`.
4. **Web app:** Copy `webapp/.env.example` → `webapp/.env`, then `cd webapp && npm install && npm run dev`
5. **Demo:** Follow `docs/TESTING_CHECKLIST.md`

## Hardware pins (ESP32)

| Component | GPIO |
|-----------|------|
| HX711 DOUT | 4 |
| HX711 SCK | 2 |
| LED Doctor | 27 |
| LED Nurse | 26 |
| LED Utility | 25 |
| LED Food | 33 |
| Fingerprint RX | 16 |
| Fingerprint TX | 17 |

Fingerprint **VCC → 5V (VIN)**. HX711 **VCC → 3.3V**. LEDs via 220Ω to GND.

## Business rules

- Patient voice requests **never** create Doctor tasks directly — they route to Nurse with `escalationSuggested: "doctor"`.
- LEDs reflect `beds/<id>/entityLEDs` from Firebase (web + firmware stay in sync).
- Saline below 5% creates one nurse task per low event (no spam).

## Further reading

- [FIRMWARE_SETUP.md](./FIRMWARE_SETUP.md) — Arduino IDE, calibration, libraries
- [TESTING_CHECKLIST.md](./TESTING_CHECKLIST.md) — Live demo runbook
- [DEPLOY.md](./DEPLOY.md) — Netlify deployment
