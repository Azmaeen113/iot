# ESP32 firmware setup

Primary sketch folders:

- `firmware/saline-stand-esp32/` — canonical source (`saline_stand_esp32.ino`)
- `arduino ide/sample/` — same code, sketch name `sample` (for your second PC)

**Use REST version** (`saline_stand_esp32.ino` / `sample.ino`). Optional Mobizt FirebaseClient notes are in `main_firebaseclient.ino`.

## 1. Arduino IDE board support

1. **File → Preferences → Additional Board Manager URLs:**
   ```
   https://espressif.github.io/arduino-esp32/package_esp32_index.json
   ```
2. **Tools → Board → Boards Manager** → install **esp32** by Espressif
3. **Tools → Board → ESP32 Dev Module**
4. **Upload Speed: 115200** (not 921600)
5. **Flash Mode: DIO**, **Flash Freq: 40MHz**

See `arduino ide/sample/UPLOAD_FIX.md` if upload fails.

## 2. Libraries

| Library | Required? | Notes |
|---------|-----------|-------|
| *(none for HX711)* | Yes | Embedded in `load_cell.cpp` |
| Adafruit Fingerprint Sensor Library | If `ENABLE_FINGERPRINT true` | R307/AS608 |
| WiFi / HTTPClient | Built-in | ESP32 core |

No ArduinoJson or external HX711 library needed.

Set `ENABLE_FINGERPRINT false` in `config.h` to compile without fingerprint sensor.

## 3. secrets.h

```bash
cp secrets.h.example secrets.h
```

Fill in:

- `WIFI_SSID` / `WIFI_PASSWORD` — phone hotspot works best
- `FIREBASE_DEVICE_PASS` — password for the device user in Firebase Auth
- `VOICE_SERVER_IP` / `VOICE_SERVER_PORT` — PC LAN IP running `backend/voice-api` (TCP `:8788`)
- `VOICE_API_KEY` — must match voice-api `.env`

Never commit `secrets.h`.

## 4. config.h

| Constant | Purpose |
|----------|---------|
| `DEVICE_ID` | `ESP32-BED-A101` — must match seed + web `.env` |
| `BED_ID` | `bed-a101` |
| `INITIAL_WEIGHT_GRAMS` | Full bag weight for % calculation (500) |
| `FORCE_RECALIBRATE` | `true` once to redo calibration, then `false` |

## 5. Calibration (first boot)

With `AUTO_CALIBRATE_IF_NEEDED true`:

1. Flash firmware, open Serial Monitor **115200**
2. **Step 1:** Empty platform — auto tare
3. **Step 2:** Place **500g** object (500ml water bottle)
4. **Step 3:** Remove weight — tare again
5. **Step 4:** Verify ~500g reading
6. **Step 5:** Remove weight — ready for use

Factor is saved to ESP32 flash (`Preferences` namespace `saline`).

If readings are wrong: set `FORCE_RECALIBRATE true`, re-upload, repeat.

## 6. Fingerprint enrollment

1. Open Adafruit **Fingerprint** → **enroll** example sketch
2. Enroll IDs **1, 2, 3, 4** matching `firebase/seed.js` staff `fingerprintId`
3. Re-flash main firmware after enrollment

## 7. Serial output reference

| Message | Meaning |
|---------|---------|
| `[WiFi] Connected` | Network OK |
| `[Firebase] Authenticated successfully` | RTDB writes allowed |
| `[Weight] 480.0 g (96.0%)` | Live reading |
| `[LED] nurse → ON` | GPIO 26 driven high |
| `[Fingerprint] Match ID 2` | Staff lookup + task complete |
| `[Firebase] Created saline-low nurse task` | Below 5% threshold |

## 8. Pin map

| Signal | GPIO |
|--------|------|
| HX711 DOUT | 4 |
| HX711 SCK | 2 |
| LED Doctor | 27 |
| LED Nurse | 26 |
| LED Utility | 25 |
| LED Food | 33 |
| FP RX | 16 |
| FP TX | 17 |

**Copy firmware via USB or Git only** — do not paste through WhatsApp (corrupts source).
