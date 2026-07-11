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
      if (millis() - waitStart > 2000) {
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
  delay(4000);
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
    Serial.println("  - Check DT=GPIO4, SCK=GPIO2, VCC=3.3V");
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
    Serial.println("[LoadCell] ERROR: No calibration — will show 0g");
    activeCalFactor = 1.0f;
  } else {
    Serial.printf("[LoadCell] Calibration factor: %.4f\n", activeCalFactor);
  }

  scale.set_scale(activeCalFactor);

  if (!justCalibrated) {
    tareWhenEmpty("[LoadCell] Empty the platform — taring in 4 seconds...");
  } else {
    Serial.println("[LoadCell] Ready (tared after calibration)");
    justCalibrated = false;
  }
}

void loadCellLoop() {
  currentGramsRaw = scale.get_units(5);
  currentGrams = currentGramsRaw;
  if (currentGrams < 0) {
    currentGrams = 0;
  }
}

float loadCellGetGrams() {
  return currentGrams;
}

float loadCellGetGramsRaw() {
  return currentGramsRaw;
}

long loadCellGetRaw() {
  return scale.read_average(5);
}

long loadCellGetOffset() {
  return scale.getOffset();
}
