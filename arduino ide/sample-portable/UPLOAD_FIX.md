# ESP32 upload failed? — Quick fix

Error like:
```
Unable to verify flash chip connection (Serial data stream stopped...)
```

## Fix (do in this order)

### 1. Arduino IDE settings

**Tools** menu — set exactly:

| Setting | Value |
|---------|-------|
| Board | ESP32 Dev Module |
| Upload Speed | **115200** ← most important |
| Flash Frequency | **40MHz** |
| Flash Mode | **DIO** |
| Port | COM5 (your port) |

### 2. Before clicking Upload

- **Close Serial Monitor** (must be closed during upload)
- Unplug **HX711 DT/SCK wires** temporarily (GPIO 2 & 4) — they can cause serial noise during flash
- Use a **short USB data cable** (not charge-only); try a **USB 2.0 port** on the PC directly (not through a hub)

### 3. Manual boot mode (if still fails)

1. Hold **BOOT** button on ESP32
2. Click **Upload** in Arduino IDE
3. When you see `Connecting....` in the console, **release BOOT**
4. Wait for `Hard resetting via RTS pin...` and **Done uploading**

### 4. Erase flash once

**Tools → Erase All Flash Before Sketch Upload → Enabled**

Upload once, then set back to **Disabled** for normal use.

---

## Upload via script (115200, safer)

With ESP32 on COM5 and HX711 unplugged:

```powershell
cd "F:\E\Downloads\IOT project\arduino ide"
.\tools\arduino-cli.exe upload -p COM5 --fqbn "esp32:esp32:esp32:UploadSpeed=115200,FlashFreq=40,FlashMode=dio" ".\sample"
```

---

## After successful upload

1. Reconnect HX711 (DT→GPIO4, SCK→GPIO2)
2. Open **Serial Monitor @ 115200**
3. Expect: `[WiFi] Connected` → `[Firebase] Authenticated` → `[Weight] ...`
