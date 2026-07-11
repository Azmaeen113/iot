# IoT Smart Saline Stand & Bedside Table

Hospital saline monitoring + staff task system: **ESP32** (weight, LEDs, fingerprint) ↔ **Firebase** ↔ **React dashboard** (voice requests, entity dashboards, staff analytics).

## Architecture

```
ESP32 (HX711, 4 LEDs, fingerprint)
        ↓ WiFi REST
Firebase Realtime Database
        ↓ onValue listeners
React web app (Vite + Tailwind)
```

## Quick start

### 1. Firebase

- Enable **Realtime Database**, **Email/Password**, and **Anonymous** auth
- Device user for ESP32 (see `secrets.h.example`)
- Seed demo data:

```bash
cd firebase
npm install
# Copy service account JSON → firebase/service-account.json
node seed.js
```

### 2. Web app

```bash
cd webapp
cp .env.example .env   # fill Firebase web config
npm install
npm run dev
```

### 3. ESP32 firmware

- **Arduino IDE:** open `arduino ide/sample/` (sketch `sample`) or `firmware/saline-stand-esp32/`
- Copy `secrets.h.example` → `secrets.h` — WiFi + device password
- Board: ESP32 Dev Module, upload **115200**
- First boot: auto-calibration with 500g weight

Full guide: [`docs/FIRMWARE_SETUP.md`](docs/FIRMWARE_SETUP.md)

## Project structure

| Folder | Purpose |
|--------|---------|
| `firmware/saline-stand-esp32/` | Full ESP32 firmware (REST Firebase) |
| `arduino ide/sample/` | Same firmware for your Arduino IDE PC |
| `webapp/` | React dashboard — overview, rooms, entities, staff, voice |
| `firebase/` | Rules, seed script |
| `docs/` | README, testing checklist, deploy |

## Demo runbook

Follow [`docs/TESTING_CHECKLIST.md`](docs/TESTING_CHECKLIST.md) before your live demo.

## Firebase project

- Project: `iot-project-f9851`
- Bed: `bed-a101` (patient Nihad) — matches firmware `BED_ID`
- Device: `ESP32-BED-A101`

## Hardware pins

| Component | GPIO |
|-----------|------|
| HX711 DOUT / SCK | 4 / 2 |
| LEDs Doctor/Nurse/Utility/Food | 27 / 26 / 25 / 33 |
| Fingerprint RX / TX | 16 / 17 |

See [`docs/README.md`](docs/README.md) for full architecture and business rules.

**Note:** Changes are kept local — not pushed to GitHub unless you choose to.
