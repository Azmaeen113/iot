# Weight Sensor Live Demo — Setup Guide

Today's slice: **HX711 load cell → ESP32 → Firebase Realtime Database → Web app gauge**.

```
┌──────────────┐     WiFi/HTTPS      ┌─────────────────┐     onValue()     ┌──────────────┐
│ ESP32 + HX711│ ──────────────────► │ Firebase RTDB   │ ◄──────────────── │ React Web App│
│  (every 2s)  │   PATCH saline data │ beds/.../saline │   live listener   │  SalineGauge │
└──────────────┘                     └─────────────────┘                   └──────────────┘
```

## 1. Firebase (10 minutes)

1. Create project at [Firebase Console](https://console.firebase.google.com)
2. **Build → Realtime Database → Create** (test mode is fine to start)
3. **Build → Authentication → Email/Password → Enable**
4. **Authentication → Users → Add user** for the ESP32 device:
   - Email: `device@salinestand.local`
   - Password: (strong password you'll put in `secrets.h`)
5. **Authentication → Sign-in method → Anonymous → Enable** (web app reads DB)
6. Copy from Project Settings:
   - Web API Key, Project ID, Database URL
   - Register a web app and copy `firebaseConfig` values

Deploy security rules (require auth):

```bash
cd firebase
npx -y firebase-tools@latest login
npx -y firebase-tools@latest use YOUR_PROJECT_ID
npx -y firebase-tools@latest deploy --only database
```

Seed demo bed data:

```bash
cd firebase
npm install
# Download service account JSON → save as firebase/service-account.json
set FIREBASE_DATABASE_URL=https://YOUR-PROJECT-default-rtdb.firebaseio.com
node seed.js
```

## 2. Wiring (HX711 + ESP32)

| HX711 | ESP32 |
|-------|-------|
| VCC   | 3.3V  |
| GND   | GND   |
| DT    | GPIO 4 |
| SCK   | GPIO 2 |

Load cell wires → HX711 E+/E-/A+/A- (follow board silkscreen). If weight goes **negative** when you add load, swap A+ and A-.

## 3. ESP32 firmware

1. Arduino IDE → Board: **ESP32 Dev Module**, 115200 baud
2. Install libraries: **HX711** (Bogdan Necula), **ArduinoJson** v7+
3. Copy `secrets.h.example` → `secrets.h`, fill WiFi + Firebase values
4. **Calibration** (required once):
   - Set `CALIBRATION_MODE true` in `config.h`, flash
   - Serial Monitor: empty cell → note raw zero; place ~500g → note raw with weight
   - `CALIBRATION_FACTOR = (rawWithWeight - rawZero) / 500`
   - Paste into `config.h`, set `CALIBRATION_MODE false`, reflash
5. Set `INITIAL_WEIGHT_GRAMS` to your saline bag weight (default 500g)

Expected Serial output:

```
[WiFi] Connected — IP: 192.168.x.x
[Firebase] Authenticated successfully
[Weight] 487.3 g  (97.5% of 500 g initial)
[Firebase] Saline → 487.3g (97.5%) status=active
```

## 4. Web app

```bash
cd webapp
copy .env.example .env
# Fill VITE_FIREBASE_* values from Firebase console
npm install
npm run dev
```

Open http://localhost:5173 — place weight on the cell and watch the gauge update every ~2 seconds.

## 5. Demo checklist

- [ ] Serial shows WiFi + Firebase auth OK
- [ ] Header shows **Device online** (green dot) within 30s
- [ ] Adding/removing weight changes grams on web app live
- [ ] Percent ring matches `currentWeight / initialWeight`
- [ ] Removing most weight turns status **low** / red on gauge

## Troubleshooting

| Problem | Fix |
|---------|-----|
| ESP32 won't connect WiFi | Use phone hotspot; avoid captive-portal networks |
| Firebase auth failed | Check API key, device email/password, Email/Password enabled |
| Web app permission denied | Enable Anonymous auth; deploy `database.rules.json` |
| Weight stuck at 0 | Run calibration; check HX711 wiring; verify `scale.is_ready()` in Serial |
| Device always offline | ESP32 must write `devices/ESP32-BED-A101/lastSeen` — check Serial for PATCH errors |
