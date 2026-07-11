#pragma once

// DEVICE CONFIG — must match firebase/seed.js and webapp .env
#define DEVICE_ID "ESP32-BED-A101"
#define BED_ID    "bed-a101"
#define BED_NUMBER "A-101"
#define FIRMWARE_VERSION "1.0.0"

// Set false while load cell is away for repair — LEDs / voice / fingerprint still work
#define ENABLE_LOAD_CELL false
#define HX711_DOUT_PIN 4
#define HX711_SCK_PIN  2

#define LED_DOCTOR_PIN  27
#define LED_NURSE_PIN   26
#define LED_UTILITY_PIN 25
#define LED_FOOD_PIN    33

#define ENABLE_FINGERPRINT true
#define FP_RX_PIN 16
#define FP_TX_PIN 17

// Bedside patient mic (I2S INMP441) + push-to-talk button
#define ENABLE_VOICE_MIC true
#define I2S_SD_PIN   32   // INMP441 SD (data)
#define I2S_WS_PIN   15   // INMP441 WS
#define I2S_SCK_PIN  14   // INMP441 SCK
#define VOICE_BTN_PIN 13  // Push button to GND (INPUT_PULLUP)

#define AUTO_CALIBRATE_IF_NEEDED true
#define FORCE_RECALIBRATE        false
#define CALIBRATION_KNOWN_WEIGHT_G 500.0f
#define INITIAL_WEIGHT_GRAMS       500.0f

#define WEIGHT_READ_INTERVAL_MS    2000
#define LED_POLL_INTERVAL_MS       3000
#define STAFF_CACHE_INTERVAL_MS    60000
#define HEARTBEAT_INTERVAL_MS      10000

#define LOW_SALINE_THRESHOLD_PCT     5.0f
#define RECOVER_SALINE_THRESHOLD_PCT  15.0f
