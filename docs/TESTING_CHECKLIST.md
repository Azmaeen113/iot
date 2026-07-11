# Testing checklist — live demo runbook

Work through this in order before grading. Check each box.

## A. Firebase console (one-time)

- [ ] Realtime Database exists and URL matches `secrets.h` / `.env`
- [ ] **Authentication → Sign-in method → Email/Password** enabled
- [ ] **Authentication → Sign-in method → Anonymous** enabled (required for web app)
- [ ] Device user exists (e.g. `nihad-sajin@realestate.com`) with password in `secrets.h`
- [ ] `firebase/database.rules.json` deployed: `firebase deploy --only database` (or paste rules in console)
- [ ] `node firebase/seed.js` completed successfully — 4 beds visible in RTDB

## B. Hardware wiring

- [ ] HX711: DT→GPIO4, SCK→GPIO2, VCC→3.3V, GND→GND
- [ ] Load cell wired to HX711 E+/E-/A+/A- (swap A+/A- if weight goes negative)
- [ ] 4 LEDs: anode → GPIO (27/26/25/33) via 220Ω, cathode → GND
- [ ] Fingerprint: VCC→5V, GND→GND, sensor TX→GPIO16, sensor RX→GPIO17
- [ ] Common ground for all modules

## C. Firmware flash

- [ ] `secrets.h` has real WiFi SSID/password (phone hotspot recommended)
- [ ] Board: **ESP32 Dev Module**, Upload speed **115200**
- [ ] Serial Monitor **115200** baud, press RESET after upload
- [ ] First boot: calibration steps complete (500g bottle), factor saved to flash
- [ ] Serial shows: `[WiFi] Connected` and `[Firebase] Authenticated successfully`
- [ ] Every ~2s: `[Weight] xxx g (xx%)` and `[Firebase] Saline → ...`
- [ ] Every ~10s: device heartbeat updates `devices/ESP32-BED-A101/lastSeen`

## D. Web app local

- [ ] `webapp/.env` filled with Firebase web config
- [ ] `npm run dev` — open http://localhost:5173
- [ ] Login → choose role (e.g. Nurse)
- [ ] **Hospital Overview** shows 2 rooms, 4 beds
- [ ] Header connection dot: device **online** (green) within 30s of ESP32 running
- [ ] Open **Room A1** → bed **A-101** (Nihad) — saline gauge updates when you change weight on cell

## E. Task → LED (web → hardware)

- [ ] From Nurse entity dashboard or room view, create a manual task for bed A-101
- [ ] Within ~3s, **Nurse LED (GPIO 26)** turns ON
- [ ] `beds/bed-a101/entityLEDs/nurse` is `true` in Firebase console

## F. Fingerprint → task done → LED off

- [ ] Enrolled fingerprints match `fingerprintId` in seed (1=doctor, 2=nurse1, etc.)
- [ ] Set `ENABLE_FINGERPRINT true` in `config.h` if not already
- [ ] Scan enrolled finger when nurse task pending
- [ ] Serial: `[Fingerprint] Match ID x` then `[Firebase] Task ... marked done`
- [ ] Nurse LED turns OFF if no other pending nurse tasks for that bed

## G. Bedside mic → AI → task (primary voice path)

- [ ] INMP441 + button wired (see `docs/VOICE_MIC_SETUP.md`)
- [ ] Voice API running (`backend/voice-api`, `OPENAI_API_KEY` set)
- [ ] `VOICE_API_URL` in `secrets.h` points at your PC IP or Netlify function
- [ ] Press GPIO 13 button, say *"I'm hungry, need food"*
- [ ] Serial shows transcript + food task; Food LED on; dashboard Food tasks updated
- [ ] Say *"I can't breathe, need doctor"* → **nurse** task with escalation (not doctor)

### Browser fallback (optional)

- [ ] Room view → bed A-101 → browser widget still works for demos without hardware mic

## H. Saline low alert

- [ ] Remove weight so percent drops below 5%
- [ ] Serial: saline-low task created once (not every 2 seconds)
- [ ] Nurse dashboard shows saline-alert task for bed A-101
- [ ] Bed card shows red/pulsing low state
- [ ] Replace weight above 15% → status returns to active, low flag resets

## I. Staff accountability

- [ ] **Staff** page loads table + bar charts
- [ ] Completed tasks (from fingerprint or manual complete) update stats

## J. Deploy (optional for demo)

- [ ] `npm run build` in `webapp/`
- [ ] Netlify deploy + env vars set (see `docs/DEPLOY.md`)
- [ ] SPA routes work on refresh (`/room/room-a1`, etc.)

## Troubleshooting quick hits

| Symptom | Fix |
|---------|-----|
| Weight always 0g | Re-calibrate: `FORCE_RECALIBRATE true`, upload, follow Serial steps |
| Firebase auth failed | Check device email/password; API key in secrets.h |
| Web "permission denied" | Enable Anonymous auth; rules require `auth != null` |
| Fingerprint not found | Swap TX/RX; use 5V not 3.3V |
| Upload fails | Baud 115200; unplug HX711 from GPIO 2/4 during flash |
| Blank Serial | 115200 baud, press RESET, correct COM port |
