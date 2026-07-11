# Alternate Firebase connection methods

Arduino IDE allows **one** `.ino` per sketch folder. The working implementation is:

- **REST (recommended):** `saline_stand_esp32.ino` / `arduino ide/sample/sample.ino`
- Uses `HTTPClient` + `WiFiClientSecure` — no extra libraries

## REST vs FirebaseClient (Mobizt)

| | REST (included) | FirebaseClient |
|--|-----------------|----------------|
| Libraries | Built-in HTTP | Install "FirebaseClient" by Mobizt |
| Setup time | Fast | Slower (async config) |
| RTDB streaming | Poll every 3s | Native listeners possible |
| Debug | Clear Serial logs | Callback-heavy |

## If you want FirebaseClient later

1. Duplicate `saline-stand-esp32/` to a new folder
2. Install Mobizt FirebaseClient from Library Manager
3. Port `firebase_client.cpp` to Mobizt API
4. See https://github.com/mobizt/FirebaseClient

Do **not** add a second `setup()`/`loop()` `.ino` in the same folder.
