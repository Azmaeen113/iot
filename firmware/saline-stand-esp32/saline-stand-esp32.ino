/*
 * Saline Stand ESP32 — Full firmware (REST Firebase)
 * Open this folder in Arduino IDE as sketch "sample-portable".
 *
 * Libraries (Library Manager) when ENABLE_FINGERPRINT is true:
 *   Adafruit Fingerprint Sensor Library
 *
 * HX711 driver is embedded in load_cell.cpp (no HX711 library needed).
 * HX711 Pins: DOUT = GPIO 4, SCK = GPIO 2
 */

#include "config.h"
#include "wifi_manager.h"
#include "load_cell.h"
#include "firebase_client.h"
#include "led_controller.h"
#include "fingerprint_handler.h"
#include "voice_mic.h"

static const char* salineStatusFor(float percent) {
  if (percent <= 0.5f) return "empty";
  if (percent < LOW_SALINE_THRESHOLD_PCT) return "low";
  return "active";
}

static void triggerBuzzerSingleBeepLocal() {
#if ENABLE_BUZZER
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, HIGH);
  delay(200);
  digitalWrite(BUZZER_PIN, LOW);
#endif
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n=== Saline Stand ESP32 v1.0 ===");
  Serial.printf("Device: %s  Bed: %s\n", DEVICE_ID, BED_ID);

  ledBegin();

#if ENABLE_LOAD_CELL
  pinMode(WEIGHT_SWITCH_PIN, INPUT_PULLUP);
  loadCellInitHardware();
  if (!loadCellHasSavedCalibration()) {
    Serial.println("[LoadCell] First boot — default factor 1.0 active");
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

void pollLoadCellCommandsOnline() {
#if ENABLE_LOAD_CELL
  if (!firebaseIsReady()) return;

  // Poll for Set Active Command
  bool activeValue = false;
  if (firebaseGetSetActiveCommand(&activeValue)) {
    Serial.printf("[LoadCell] Executing online SetActive command: %s\n", activeValue ? "ON" : "OFF");
    loadCellSetActive(activeValue);
    triggerBuzzerSingleBeepLocal();

    // Immediately push updated active/inactive state to Firebase
    float g = loadCellGetGrams();
    float initialW = loadCellGetInitialWeight();
    float pct = (initialW > 0) ? (g / initialW) * 100.0f : 0.0f;
    if (pct > 100.0f) pct = 100.0f;
    firebaseUpdateSaline(g, pct, activeValue ? (loadCellIsCapturing() ? "measuring" : salineStatusFor(pct)) : "inactive");

    if (!activeValue) {
      // Clear Nurse LED immediately when turning off
      firebasePatch(String("/beds/") + BED_ID + "/entityLEDs/nurse", "false", true);
      ledSetLocal("nurse", false);
    }

    firebaseClearSetActiveCommand();
  }

  // Poll for Tare Command (Set to 0g)
  if (firebaseGetTareCommand()) {
    Serial.println("[LoadCell] Executing online Tare command...");
    loadCellTareOnline();
    triggerBuzzerSingleBeepLocal();
    float g = loadCellGetGrams();
    float initialW = loadCellGetInitialWeight();
    float pct = (initialW > 0) ? (g / initialW) * 100.0f : 0.0f;
    firebaseUpdateSaline(g, pct, loadCellIsActive() ? (loadCellIsCapturing() ? "measuring" : salineStatusFor(pct)) : "inactive");
    firebaseClearTareCommand();
  }

  // Poll for 5-Second Calibration Command
  float knownWeight = 500.0f;
  if (firebaseGetCalibrateCommand(&knownWeight)) {
    Serial.printf("[LoadCell] Executing 5-Second Calibration command for %.1fg...\n", knownWeight);
    triggerBuzzerSingleBeepLocal();

    bool ok = loadCellCalibrateOnline(knownWeight);
    triggerBuzzerSingleBeepLocal();

    if (ok) {
      float g = loadCellGetGrams();
      float initialW = loadCellGetInitialWeight();
      float pct = (initialW > 0) ? (g / initialW) * 100.0f : 0.0f;
      firebaseUpdateSaline(g, pct, loadCellIsActive() ? (loadCellIsCapturing() ? "measuring" : salineStatusFor(pct)) : "inactive");
    }
    firebaseClearCalibrateCommand();
  }
#endif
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

  // 1. Non-network command parsing (reads local cached JSON, 100% non-blocking)
  static unsigned long lastLocalCacheCheck = 0;
  if (now - lastLocalCacheCheck >= 500) {
    lastLocalCacheCheck = now;
    pollLoadCellCommandsOnline();
  }

  // 2. Sequential Single-Active HTTPS Scheduler (Option 2/3)
  static unsigned long lastNetworkAction = 0;
  static int networkStep = 0;
  static unsigned long lastHeartbeatTime = 0;

  if (firebaseIsReady() && !voiceMicIsBusy()) {
    if (now - lastNetworkAction >= 2000) { // Strict 2-second gap between secure connections
      lastNetworkAction = now;

      // Always poll device commands (Activate / Enroll / Clear). Drain at most one
      // queued write per cycle so a busy queue cannot block those commands forever.
      switch (networkStep) {
        case 0:
          // Step 0: Poll Commands (GET /devices/ESP32-BED-A101)
          firebasePollDeviceCommands();
          networkStep = 1;
          break;

        case 1:
          // Always refresh LEDs so "Mark complete" / fingerprint clears propagate to hardware
          firebasePollEntityLEDs();
          if (firebaseHasQueuedWrites()) {
            firebaseProcessNextQueuedWrite();
          }
          networkStep = 2;
          break;

        case 2:
          if (firebaseHasQueuedWrites()) {
            firebaseProcessNextQueuedWrite();
            networkStep = 0;
            break;
          }
          // Step 2: Push Weight (if active) OR push Heartbeat
#if ENABLE_LOAD_CELL
          if (loadCellIsActive()) {
            float grams = loadCellGetGrams();
            float initialW = loadCellGetInitialWeight();

            if (loadCellIsCapturing()) {
              Serial.printf("[Weight] Capturing baseline... Current: %.1f g\n", grams);
              firebaseUpdateSaline(grams, 0.0f, "measuring");
            } else {
              float percent = (initialW > 0) ? (grams / initialW) * 100.0f : 100.0f;
              if (percent > 100.0f) percent = 100.0f;
              if (percent < 0.0f) percent = 0.0f;

              Serial.printf("[Weight] %.1f g (%.1f%% of %.1fg baseline)\n", grams, percent, initialW);

              // Always evaluate low/recover (creates nurse task + keeps LED on while low)
              firebaseCheckSalineAlert(percent);

              firebaseUpdateSaline(grams, percent, salineStatusFor(percent));
            }
          } else
#endif
          if (now - lastHeartbeatTime >= HEARTBEAT_INTERVAL_MS) {
            lastHeartbeatTime = now;
            firebaseUpdateDeviceHeartbeat();
          }

          networkStep = 0;
          break;

        default:
          networkStep = 0;
          break;
      }
    }
  }

  // Low-saline watchdog: run even when the Firebase write queue is busy and
  // case-2 weight upload was skipped — so nurse LED + task still fire.
#if ENABLE_LOAD_CELL
  static unsigned long lastSalineAlertWatchMs = 0;
  if (firebaseIsReady() && loadCellIsActive() && !loadCellIsCapturing()) {
    if (now - lastSalineAlertWatchMs >= 3000) {
      lastSalineAlertWatchMs = now;
      float grams = loadCellGetGrams();
      float initialW = loadCellGetInitialWeight();
      if (initialW > 1.0f) {
        float percent = (grams / initialW) * 100.0f;
        if (percent > 100.0f) percent = 100.0f;
        if (percent < 0.0f) percent = 0.0f;
        firebaseCheckSalineAlert(percent);
      } else {
        Serial.println("[Alert] Waiting for baseline capture before low-saline % check");
      }
    }
  }
#endif

#if ENABLE_LOAD_CELL
  // Physical Tactical Switch to toggle active state of load sensor
  static unsigned long lastSwitchPress = 0;
  if (digitalRead(WEIGHT_SWITCH_PIN) == LOW) {
    if (now - lastSwitchPress > 400) { // 400ms debounce
      lastSwitchPress = now;
      Serial.println("[LoadCell] Physical Switch Pressed — Toggling active state!");
      loadCellToggleActive();
      triggerBuzzerSingleBeepLocal();

      // Immediately push updated state
      bool isActive = loadCellIsActive();
      float grams = loadCellGetGrams();
      float initialW = loadCellGetInitialWeight();
      float percent = (initialW > 0) ? (grams / initialW) * 100.0f : 0.0f;
      if (percent > 100.0f) percent = 100.0f;
      firebaseUpdateSaline(grams, percent, isActive ? (loadCellIsCapturing() ? "measuring" : salineStatusFor(percent)) : "inactive");

      if (!isActive) {
        // Clear Nurse LED immediately when turning off
        firebasePatch(String("/beds/") + BED_ID + "/entityLEDs/nurse", "false", true);
        ledSetLocal("nurse", false);
      }
    }
  }

  // Detect active state transitions
  bool currentActiveState = loadCellIsActive();
  static bool lastActiveState = false;
  static bool firstRun = true;

  if (firstRun) {
    firstRun = false;
    lastActiveState = currentActiveState;
    if (firebaseIsReady()) {
      if (!currentActiveState) {
        firebaseUpdateSaline(0.0f, 0.0f, "inactive");
        firebasePatch(String("/beds/") + BED_ID + "/entityLEDs/nurse", "false", true);
        ledSetLocal("nurse", false);
      } else {
        float grams = loadCellGetGrams();
        float initialW = loadCellGetInitialWeight();
        float percent = (initialW > 0) ? (grams / initialW) * 100.0f : 0.0f;
        if (percent > 100.0f) percent = 100.0f;
        firebaseUpdateSaline(grams, percent, loadCellIsCapturing() ? "measuring" : salineStatusFor(percent));
      }
    }
  }

  if (currentActiveState != lastActiveState) {
    lastActiveState = currentActiveState;
    Serial.printf("[LoadCell] Active state changed to: %s\n", currentActiveState ? "ACTIVE" : "INACTIVE");
    if (firebaseIsReady()) {
      if (!currentActiveState) {
        firebaseUpdateSaline(0.0f, 0.0f, "inactive");
        firebasePatch(String("/beds/") + BED_ID + "/entityLEDs/nurse", "false", true);
        ledSetLocal("nurse", false);
      } else {
        float grams = loadCellGetGrams();
        float initialW = loadCellGetInitialWeight();
        float percent = (initialW > 0) ? (grams / initialW) * 100.0f : 0.0f;
        if (percent > 100.0f) percent = 100.0f;
        firebaseUpdateSaline(grams, percent, loadCellIsCapturing() ? "measuring" : salineStatusFor(percent));
      }
    }
  }
#endif
}
