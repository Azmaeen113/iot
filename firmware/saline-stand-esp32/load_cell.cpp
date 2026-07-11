#include "load_cell.h"
#include "config.h"
#include <Arduino.h>
#include <Preferences.h>

class HX711 {
  uint8_t _dout = 0;
  uint8_t _sck = 0;
  long _offset = 0;
  float _scale = 1.0f;

  long readRawOnce() {
    unsigned long waitStart = millis();
    while (digitalRead(_dout) == HIGH) {
      if (millis() - waitStart > 50) {
        return 0;
      }
      yield();
    }

    unsigned long value = 0;
    for (int i = 0; i < 24; i++) {
      digitalWrite(_sck, HIGH);
      delayMicroseconds(5);
      value = (value << 1) | digitalRead(_dout);
      digitalWrite(_sck, LOW);
      delayMicroseconds(5);
    }

    digitalWrite(_sck, HIGH);
    delayMicroseconds(5);
    digitalWrite(_sck, LOW);
    delayMicroseconds(5);

    if (value & 0x800000UL) {
      value |= 0xFF000000UL;
    }
    return (long)value;
  }

public:
  void begin(uint8_t dout, uint8_t sck) {
    _dout = dout;
    _sck = sck;
    pinMode(_sck, OUTPUT);
    pinMode(_dout, INPUT);
    digitalWrite(_sck, LOW);
  }

  bool isReady() {
    return digitalRead(_dout) == LOW;
  }

  long read_average(int times) {
    long sum = 0;
    int got = 0;
    for (int i = 0; i < times; i++) {
      long v = readRawOnce();
      if (v != 0 || digitalRead(_dout) == LOW) {
        sum += v;
        got++;
      }
      delay(10);
    }
    return got > 0 ? sum / got : 0;
  }

  void set_scale(float scale) {
    if (scale == 0.0f) scale = 1.0f;
    _scale = scale;
  }

  void set_offset(long offset) {
    _offset = offset;
  }

  void tare() {
    _offset = read_average(15);
  }

  long getOffset() const {
    return _offset;
  }

  float get_units(int times) {
    return (read_average(times) - _offset) / _scale;
  }
};

static HX711 scale;
static float currentGrams = 0.0f;
static float currentGramsRaw = 0.0f;
static float activeCalFactor = 1.0f;
static bool justCalibrated = false;
static bool loadCellActive = false; // Tracks if saline tracking is active
static bool loadCellCapturing = false;
static unsigned long activeStartTime = 0;
static float initialSalineWeight = 0.0f;

static Preferences prefs;

static float loadCalFactorFromFlash() {
  prefs.begin("saline", true);
  float factor = prefs.getFloat("calFactor", 0.0f);
  prefs.end();
  return factor;
}

static void saveCalFactorToFlash(float factor) {
  prefs.begin("saline", false);
  prefs.putFloat("calFactor", factor);
  prefs.putBool("calDone", true);
  prefs.end();
  activeCalFactor = factor;
}

static void tareWhenEmpty(const char* stepLabel) {
  Serial.println(stepLabel);
  delay(1000);
  scale.tare();
  Serial.printf("  Tared. Offset=%ld\n", scale.getOffset());
}

void loadCellInitHardware() {
  scale.begin(HX711_DOUT_PIN, HX711_SCK_PIN);
}

bool loadCellHasSavedCalibration() {
  if (FORCE_RECALIBRATE) return false;
  if (!AUTO_CALIBRATE_IF_NEEDED) return true;
  prefs.begin("saline", true);
  bool done = prefs.getBool("calDone", false);
  prefs.end();
  return done && loadCalFactorFromFlash() != 0.0f;
}

bool loadCellRunCalibration() {
  Serial.println("\n=== HX711 AUTO CALIBRATION ===");
  Serial.println("Follow each step — timing matters!\n");

  tareWhenEmpty("STEP 1: Remove ALL weight. Taring empty platform...");
  long rawZero = scale.read_average(20);
  Serial.printf("  Raw zero: %ld\n\n", rawZero);

  Serial.printf("STEP 2: Place EXACTLY %.0f g on the cell NOW (500ml bottle)...\n",
                  CALIBRATION_KNOWN_WEIGHT_G);
  delay(6000);
  long rawWithWeight = scale.read_average(20);
  long delta = rawWithWeight - rawZero;
  Serial.printf("  Raw with weight: %ld\n", rawWithWeight);
  Serial.printf("  Delta:           %ld\n\n", delta);

  if (labs(delta) < 1000) {
    Serial.println("ERROR: Delta too small!");
    Serial.println("  - Check DT=GPIO4, SCK=GPIO2, VCC=5V");
    Serial.println("  - Swap A+ and A- on HX711 if delta is tiny or wrong sign\n");
    return false;
  }

  float factor = (float)delta / CALIBRATION_KNOWN_WEIGHT_G;
  saveCalFactorToFlash(factor);
  scale.set_scale(factor);

  tareWhenEmpty("STEP 3: Remove ALL weight again (important!)...");

  Serial.printf("STEP 4: Place %.0f g again to verify reading...\n", CALIBRATION_KNOWN_WEIGHT_G);
  delay(6000);
  float verifyG = scale.get_units(15);
  Serial.printf("  Verify: %.1f g (should be near %.0f g)\n\n", verifyG, CALIBRATION_KNOWN_WEIGHT_G);

  tareWhenEmpty("STEP 5: Remove weight — taring for normal use...");

  justCalibrated = true;

  Serial.println("=== CALIBRATION SAVED TO FLASH ===");
  Serial.printf("  Factor: %.4f\n", factor);
  Serial.println("  Continuing to WiFi + Firebase...\n");

  return labs(verifyG - CALIBRATION_KNOWN_WEIGHT_G) < CALIBRATION_KNOWN_WEIGHT_G * 0.25f;
}

void loadCellBegin() {
  loadCellInitHardware();

  activeCalFactor = loadCalFactorFromFlash();
  if (activeCalFactor == 0.0f) {
    Serial.println("[LoadCell] No saved calibration found — default factor 1.0");
    activeCalFactor = 1.0f;
  } else {
    Serial.printf("[LoadCell] Loaded Calibration factor from Flash: %.4f\n", activeCalFactor);
  }

  scale.set_scale(activeCalFactor);

  // Load persistent load cell active state
  prefs.begin("saline", true);
  loadCellActive = prefs.getBool("active", false);
  initialSalineWeight = prefs.getFloat("initWeight", 0.0f);
  prefs.end();
  Serial.printf("[LoadCell] Persistent active state loaded: %s, Initial Weight: %.1f g\n",
                loadCellActive ? "ACTIVE" : "INACTIVE", initialSalineWeight);

  if (!justCalibrated) {
    tareWhenEmpty("[LoadCell] Empty platform — taring scale...");
  } else {
    Serial.println("[LoadCell] Ready (tared after calibration)");
    justCalibrated = false;
  }
}

void loadCellLoop() {
#if ENABLE_LOAD_CELL
  static unsigned long lastRead = 0;
  unsigned long now = millis();
  if (now - lastRead < 500) return;
  lastRead = now;

  if (!scale.isReady()) {
    return; // Don't block
  }

  currentGramsRaw = scale.get_units(3);
  currentGrams = currentGramsRaw;
  if (currentGrams < 0.0f) {
    currentGrams = 0.0f;
  }

  // Handle 4-second initial baseline weight capture
  if (loadCellActive) {
    if (loadCellCapturing) {
      if (millis() - activeStartTime >= 4000) {
        loadCellCapturing = false;
        // Take the current reading averaged over 5 reads as the baseline
        float grams = scale.get_units(5);
        if (grams < 0.0f) grams = 0.0f;
        initialSalineWeight = grams;

        prefs.begin("saline", false);
        prefs.putFloat("initWeight", initialSalineWeight);
        prefs.end();
        Serial.printf("[LoadCell] 4-Sec Capture Complete! Captured baseline saline weight: %.1f g\n", initialSalineWeight);
      }
    }
  }
#endif
}

float loadCellGetGrams() {
  if (!loadCellActive) return 0.0f;
  return currentGrams;
}

float loadCellGetGramsRaw() {
  return currentGramsRaw;
}

long loadCellGetRaw() {
  return scale.read_average(3);
}

long loadCellGetOffset() {
  return scale.getOffset();
}

bool loadCellTareOnline() {
  Serial.println("[LoadCell] ⚖️ ONLINE TARE COMMAND RECEIVED — Zeroing scale...");
  scale.tare();
  Serial.printf("[LoadCell] Scale tared! New zero offset = %ld\n", scale.getOffset());

  prefs.begin("saline", false);
  prefs.putLong("zeroOffset", scale.getOffset());
  prefs.end();

  currentGramsRaw = scale.get_units(3);
  currentGrams = currentGramsRaw < 0 ? 0 : currentGramsRaw;
  return true;
}

bool loadCellCalibrateOnline(float knownWeightGrams) {
  if (knownWeightGrams <= 0.0f) knownWeightGrams = 500.0f;

  Serial.printf("[LoadCell] 📐 ONLINE CALIBRATION STARTED — Known Weight: %.1f g\n", knownWeightGrams);
  Serial.println("[LoadCell] Observing raw HX711 readings for 5.0 seconds...");

  long currentOffset = scale.getOffset();
  if (currentOffset == 0) {
    currentOffset = scale.read_average(10);
  }

  long sumRaw = 0;
  int sampleCount = 0;
  unsigned long startT = millis();

  while (millis() - startT < 5000) {
    long r = scale.read_average(2);
    if (r != 0) {
      sumRaw += r;
      sampleCount++;
    }
    delay(50);
  }

  if (sampleCount == 0) {
    Serial.println("[LoadCell] ERROR: No valid HX711 raw samples collected during 5s window!");
    return false;
  }

  long averageRaw = sumRaw / sampleCount;
  long delta = averageRaw - currentOffset;

  Serial.printf("[LoadCell] 5-Sec Observation Finished! Samples: %d, Avg Raw: %ld, Offset: %ld, Delta: %ld\n",
                sampleCount, averageRaw, currentOffset, delta);

  if (labs(delta) < 100) {
    Serial.println("[LoadCell] ERROR: Raw delta too small for calibration! Ensure test weight is placed on scale.");
    return false;
  }

  float newFactor = (float)delta / knownWeightGrams;
  Serial.printf("[LoadCell] ✅ New Calibration Factor calculated: %.4f\n", newFactor);

  saveCalFactorToFlash(newFactor);
  scale.set_scale(newFactor);

  currentGramsRaw = scale.get_units(5);
  currentGrams = currentGramsRaw < 0 ? 0 : currentGramsRaw;

  return true;
}

bool loadCellIsActive() {
  return loadCellActive;
}

void loadCellSetActive(bool active) {
  loadCellActive = active;
  if (active) {
    activeStartTime = millis();
    loadCellCapturing = true;
    initialSalineWeight = 0.0f;
  } else {
    loadCellCapturing = false;
    initialSalineWeight = 0.0f;
  }

  prefs.begin("saline", false);
  prefs.putBool("active", active);
  prefs.putFloat("initWeight", initialSalineWeight);
  prefs.end();
  Serial.printf("[LoadCell] State changed: %s\n", active ? "ACTIVE" : "INACTIVE");
}

void loadCellToggleActive() {
  loadCellSetActive(!loadCellActive);
}

bool loadCellIsCapturing() {
  return loadCellActive && loadCellCapturing;
}

float loadCellGetInitialWeight() {
  return initialSalineWeight;
}
