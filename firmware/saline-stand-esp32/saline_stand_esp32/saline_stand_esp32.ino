/*
 * Saline Stand ESP32 — Full firmware (REST Firebase)
 * Open this folder in Arduino IDE as sketch "sample".
 *
 * Libraries (Library Manager) when ENABLE_FINGERPRINT is true:
 *   Adafruit Fingerprint Sensor Library
 *
 * HX711 driver is embedded in load_cell.cpp (no HX711 library needed).
 * Set ENABLE_LOAD_CELL false in config.h if the weight sensor is not connected.
 */

#include "config.h"
#include "wifi_manager.h"
#include "load_cell.h"
#include "firebase_client.h"
#include "led_controller.h"
#include "fingerprint_handler.h"
#include "voice_mic.h"

static unsigned long lastWeightPush = 0;
static unsigned long lastLedPoll = 0;

static const char* salineStatusFor(float percent) {
  if (percent <= 0.5f) return "empty";
  if (percent < LOW_SALINE_THRESHOLD_PCT) return "low";
  return "active";
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Saline Stand ESP32 v1.0 ===");
  Serial.printf("Device: %s  Bed: %s\n", DEVICE_ID, BED_ID);

  ledBegin();

#if ENABLE_LOAD_CELL
  loadCellInitHardware();
  if (!loadCellHasSavedCalibration()) {
    Serial.println("[LoadCell] First boot — auto calibration...");
    loadCellRunCalibration();
  }
  loadCellBegin();
#else
  Serial.println("[LoadCell] Disabled — weight sensor not connected");
#endif

  wifiBegin();
  firebaseBegin();
  fingerprintBegin();
  voiceMicBegin();

  Serial.println("[Setup] Ready");
}

void loop() {
  wifiLoop();
  firebaseLoop();
#if ENABLE_LOAD_CELL
  loadCellLoop();
#endif
  fingerprintLoop(millis());
  voiceMicLoop(millis());
  ledLoop(millis());

  unsigned long now = millis();

  if (now - lastLedPoll >= LED_POLL_INTERVAL_MS) {
    lastLedPoll = now;
    if (firebaseIsReady()) firebasePollEntityLEDs();
  }

#if ENABLE_LOAD_CELL
  if (now - lastWeightPush < WEIGHT_READ_INTERVAL_MS) return;
  lastWeightPush = now;

  float grams = loadCellGetGrams();
  float percent = (INITIAL_WEIGHT_GRAMS > 0)
                    ? (grams / INITIAL_WEIGHT_GRAMS) * 100.0f : 0.0f;
  if (percent > 100.0f) percent = 100.0f;

  Serial.printf("[Weight] %.1f g (%.1f%%)\n", grams, percent);

  if (!firebaseIsReady()) {
    Serial.println("[Weight] Skipping push — Firebase offline");
    return;
  }

  firebaseCheckSalineAlert(percent);
  firebaseUpdateSaline(grams, percent, salineStatusFor(percent));
#else
  (void)salineStatusFor;
  (void)lastWeightPush;
#endif
}
