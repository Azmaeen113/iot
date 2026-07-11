# ESP32 Setup — Arduino IDE (`sample` sketch)

## Wiring

| HX711 | ESP32 DevKit |
|-------|--------------|
| VCC | 3.3V |
| GND | GND |
| DT  | GPIO **4** |
| SCK | GPIO **2** |

Load cell → HX711 E+, E-, A+, A- (use board labels).

---

## One-time Arduino IDE setup

### 1. ESP32 board support

**File → Preferences → Additional boards manager URLs**, add:

```
https://espressif.github.io/arduino-esp32/package_esp32_index.json
```

**Tools → Board → Boards Manager** → search **esp32** → install **esp32 by Espressif Systems**.

### 2. Libraries (Tools → Manage Libraries)

| Library | Author |
|---------|--------|
| HX711 | Bogdan Necula |
| ArduinoJson | Benoit Blanchon (v7+) |

### 3. Board settings

| Setting | Value |
|---------|-------|
| Board | **ESP32 Dev Module** |
| Upload Speed | **115200** |
| Port | Your COM port (e.g. COM3) |

---

## Before upload — edit `secrets.h`

Open `secrets.h` in this folder and set your **WiFi hotspot**:

```cpp
#define WIFI_SSID     "YourPhoneHotspot"
#define WIFI_PASSWORD "your_password"
```

Firebase credentials are already filled for project `iot-project-f9851`.

---

## Calibrate load cell (first time only)

1. Open `config.h` → set `#define CALIBRATION_MODE true`
2. Upload sketch → **Tools → Serial Monitor** @ **115200**
3. Empty platform → note **Raw zero**
4. Place ~500g object → note **Raw with weight**
5. Copy printed `CALIBRATION_FACTOR` into `config.h`
6. Set `CALIBRATION_MODE false` → upload again

---

## Upload & verify

1. Open `sample.ino` (this folder)
2. Click **Upload** (→)
3. Serial Monitor @ 115200 — expect:

```
[WiFi] Connected — IP: 192.168.x.x
[Firebase] Authenticated successfully
[Weight] 312.4 g  (62.5% of 500 g initial)
[Firebase] Saline → 312.4g (62.5%) status=active
```

---

## Connect to web app

ESP32 writes to Firebase every **2 seconds**:

| Firebase path | Data |
|---------------|------|
| `beds/bed-a101/saline` | weight, %, status |
| `devices/ESP32-BED-A101` | online heartbeat |

Web app (Netlify or local) listens live — no extra pairing needed.

1. ESP32 + phone/laptop on **same WiFi**
2. Open your Netlify URL (or `npm run dev` in `webapp/`)
3. Green **Device online** dot = ESP32 connected
4. Put weight on load cell → gauge updates in ~2s

Also check [Firebase Console → Realtime Database](https://console.firebase.google.com/u/0/project/iot-project-f9851/database/iot-project-f9851-default-rtdb/data) → `beds/bed-a101/saline`.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| **`ArduinoJson.h: No such file or directory`** | Fixed — ArduinoJson removed. Just close IDE, reopen `sample.ino`, upload. Only library needed: **HX711** (or use bundled `HX711.cpp` in sketch folder). |
| `Auth failed` | User `nihad-sajin@realestate.com` must exist in Firebase Auth |
| WiFi won't connect | Use phone hotspot; fix SSID/password in `secrets.h` |
| Weight always 0 | Run calibration; check HX711 wiring |
| Web app permission denied | Enable **Anonymous** auth in Firebase Console |
| Compile error HX711 | Install library by **Bogdan Necula** |
| Compile error ArduinoJson | Install v7+ by **Benoit Blanchon** |
