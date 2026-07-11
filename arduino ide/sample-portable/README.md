# ESP32 portable firmware (copy this folder to another PC)

Copy the **entire** `sample-portable` folder to the other PC (USB drive / zip).  
**Do not** send code via WhatsApp — it corrupts files.

## On the other PC

### 1. Arduino IDE
1. Install Arduino IDE + ESP32 board package  
2. Library Manager → **Adafruit Fingerprint Sensor Library**  
3. **File → Open** → `sample-portable.ino` (open the folder)

### 2. Edit `secrets.h`
| Field | What to put |
|-------|-------------|
| `WIFI_SSID` / `WIFI_PASSWORD` | Phone hotspot |
| `FIREBASE_DEVICE_PASS` | `iot12345#` (unless changed) |
| `VOICE_API_URL` | `http://<PC_IP>:8787/voice` — PC that runs voice API |

### 3. Tools menu
- Board: **ESP32 Dev Module**
- Upload Speed: **115200**
- Flash: **40MHz**, **DIO**

### 4. Upload
Close Serial Monitor → Upload → Serial Monitor **115200** → press RESET

You should see:
```
[LoadCell] Disabled — weight sensor not connected
[WiFi] Connected
[Firebase] Authenticated successfully
[Fingerprint] Sensor found
[Voice] Bedside mic ready
[Setup] Ready
```

## Features in this build
- Weight **OFF** (`ENABLE_LOAD_CELL false`) — load cell not required
- **LEDs** sync from Firebase tasks
- **Bangla voice** mic (GPIO 13 button) → AI → Firebase → web live feed
- **Fingerprint** match + **web enroll mode** (`devices/.../enrollCommand`)

## Pins
| GPIO | Use |
|------|-----|
| 13 | Voice button → GND |
| 14 / 15 / 32 | Mic SCK / WS / SD (INMP441) |
| 16 / 17 | Fingerprint RX / TX (sensor on **5V**) |
| 27 / 26 / 25 / 33 | LEDs Doctor / Nurse / Utility / Food |

## Web app + voice API
Run on any PC with this project (same Firebase):

```powershell
# Terminal 1 — dashboard
cd webapp
npm install
npm run dev

# Terminal 2 — Bangla voice AI
cd backend\voice-api
npm install
$env:OPENAI_API_KEY = "sk-..."
npm start
```

Open http://localhost:5173  
- **Overview** → live Bangla transcript feed  
- **Fingerprints** → assign IDs + Enroll on ESP32  
- **Tasks** → pending work by role  

When load cell returns: set `ENABLE_LOAD_CELL true` in `config.h`, recalibrate.
