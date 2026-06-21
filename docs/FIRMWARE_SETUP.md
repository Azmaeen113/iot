# ESP32 Firmware — Weight Slice

## Board & libraries

- **Board:** ESP32 Dev Module (Arduino IDE ESP32 board package)
- **Baud:** 115200
- **Libraries:** HX711 (Bogdan Necula), ArduinoJson v7+

## Pin map

| Signal | GPIO |
|--------|------|
| HX711 DOUT | 4 |
| HX711 SCK | 2 |

## Files

| File | Purpose |
|------|---------|
| `config.h` | Bed ID, calibration, intervals |
| `secrets.h` | WiFi + Firebase credentials (gitignored) |
| `load_cell.cpp` | HX711 read + calibration mode |
| `firebase_client.cpp` | REST auth + PATCH to RTDB |
| `wifi_manager.cpp` | Non-blocking reconnect |

## Calibration

1. `CALIBRATION_MODE true` → flash → Serial Monitor
2. Empty platform → raw zero
3. Known weight (e.g. 500g bottle) → raw with weight
4. Factor = `(rawWithWeight - rawZero) / knownGrams`
5. Update `CALIBRATION_FACTOR`, `CALIBRATION_MODE false`, reflash

## Firebase paths written

- `beds/bed-a101/saline` — weight, percent, status, lastUpdated (every 2s)
- `devices/ESP32-BED-A101` — heartbeat (every 10s)
