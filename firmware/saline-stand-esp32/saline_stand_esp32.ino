/*
 * Saline Stand ESP32 — Weight Slice
 *
 * Reads HX711 load cell every 2s, pushes live weight to Firebase Realtime DB.
 * Web app listens on beds/<bedId>/saline and updates the gauge in real time.
 *
 * Libraries (Arduino Library Manager):
 *   - "HX711" by Bogdan Necula
 *   - "ArduinoJson" by Benoit Blanchon (v7+)
 *
 * Board: ESP32 Dev Module, 115200 baud
 */

#include "config.h"
#include "wifi_manager.h"
#include "load_cell.h"
#include "firebase_client.h"

static unsigned long lastWeightPush = 0;
static bool lowSalineAlertFired = false;

static const char* salineStatusFor(float percent) {
  if (percent <= 0.5f) return "empty";
  if (percent < LOW_SALINE_THRESHOLD_PCT) return "low";
  return "active";
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Saline Stand ESP32 — Weight Slice ===");
  Serial.printf("Device: %s  Bed: %s\n", DEVICE_ID, BED_ID);

#if CALIBRATION_MODE
  loadCellBegin();
  loadCellRunCalibration();
  while (true) {
    loadCellLoop();
    Serial.printf("Live raw grams (uncalibrated scale): %.1f\n", loadCellGetGrams());
    delay(500);
  }
#else
  wifiBegin();
  loadCellBegin();
  firebaseBegin();
  Serial.println("[Setup] Ready — weight will push every 2s when WiFi+Firebase OK");
#endif
}

void loop() {
#if CALIBRATION_MODE
  return;
#endif

  wifiLoop();
  firebaseLoop();
  loadCellLoop();

  unsigned long now = millis();
  if (now - lastWeightPush < WEIGHT_READ_INTERVAL_MS) return;
  lastWeightPush = now;

  float grams = loadCellGetGrams();
  float percent = (INITIAL_WEIGHT_GRAMS > 0)
                    ? (grams / INITIAL_WEIGHT_GRAMS) * 100.0f
                    : 0.0f;
  if (percent > 100.0f) percent = 100.0f;

  Serial.printf("[Weight] %.1f g  (%.1f%% of %.0f g initial)\n",
                grams, percent, INITIAL_WEIGHT_GRAMS);

  if (!firebaseIsReady()) {
    Serial.println("[Weight] Skipping Firebase push — not connected");
    return;
  }

  // Low-saline state machine (alert task creation comes in full firmware)
  if (percent < LOW_SALINE_THRESHOLD_PCT && !lowSalineAlertFired) {
    lowSalineAlertFired = true;
    Serial.println("[Alert] Saline LOW threshold crossed");
  } else if (percent >= RECOVER_SALINE_THRESHOLD_PCT && lowSalineAlertFired) {
    lowSalineAlertFired = false;
    Serial.println("[Alert] Saline recovered — reset low flag");
  }

  firebaseUpdateSaline(grams, percent, salineStatusFor(percent));
}
