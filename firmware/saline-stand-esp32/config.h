#pragma once

// ============================================================
// DEVICE CONFIG — change these when adding a second stand
// ============================================================
#define DEVICE_ID "ESP32-BED-A101"
#define BED_ID    "bed-a101"

#define FIRMWARE_VERSION "0.1.0-weight-slice"

// HX711 pins (avoid boot-strapping / ADC2 conflicts)
#define HX711_DOUT_PIN 4
#define HX711_SCK_PIN  2

// Set true once to run serial-guided calibration, then flash again with false
#define CALIBRATION_MODE false

// Paste your calculated factor here after calibration (grams per raw unit)
#define CALIBRATION_FACTOR -7050.0f

// Weight used during calibration (grams) — e.g. 500ml water bottle ≈ 500g
#define CALIBRATION_KNOWN_WEIGHT_G 500.0f

// Initial saline bag weight for percentRemaining calculation
#define INITIAL_WEIGHT_GRAMS 500.0f

// How often to read sensor and push to Firebase (ms)
#define WEIGHT_READ_INTERVAL_MS 2000

// Low-saline thresholds (percent of initial weight)
#define LOW_SALINE_THRESHOLD_PCT   5.0f
#define RECOVER_SALINE_THRESHOLD_PCT 15.0f
