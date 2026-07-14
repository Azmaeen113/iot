#pragma once

// DEVICE CONFIG — must match firebase/seed.js and webapp .env
#define DEVICE_ID "ESP32-BED-A101"
#define BED_ID    "bed-a101"
#define BED_NUMBER "A-101"
#define FIRMWARE_VERSION "1.0.0"

// ============================================================
// Master pinout (ESP32-S3 N16R8) — DO NOT change these GPIOs
// HX711 DOUT=1 SCK=2 | Weight sw=11 | LEDs 4/5/6/7 | FP RX=8 TX=18
// Buzzer=15 | Mic I2S 40/39/41 | Voice PTT=10
// ============================================================

// HX711 Load Cell Sensor — DOUT=1, SCK=2
#define ENABLE_LOAD_CELL true
#define HX711_DOUT_PIN 1
#define HX711_SCK_PIN  2
#define WEIGHT_SWITCH_PIN 11 // Tactical switch to toggle weight sensor (INPUT_PULLUP)

// 4 LED Pins (Doctor=4, Nurse=5, Utility=6, Food=7)
#define LED_DOCTOR_PIN  4
#define LED_NURSE_PIN   5
#define LED_UTILITY_PIN 6
#define LED_FOOD_PIN    7

// Fingerprint Sensor (AS608/FPM10A/R307)
// Master table: AS608 TX→GPIO8, AS608 RX→GPIO18 (UART is crossed)
// FP_RX_PIN = ESP32 receive pin  (wire from AS608 TX)
// FP_TX_PIN = ESP32 transmit pin (wire to AS608 RX)
#define ENABLE_FINGERPRINT true
#define FP_RX_PIN 8
#define FP_TX_PIN 18

// Audio Buzzer for local audio feedback (Beep on scan/delete/calibration/toggle)
#define ENABLE_BUZZER true
#define BUZZER_PIN    15

// Bedside patient mic (INMP441 I2S) + push-to-talk button
// Native ESP32-S3 Hardware Peripheral Pins:
#define ENABLE_VOICE_MIC true
#define I2S_SCK_PIN  40   // INMP441 SCK (Bit Clock) - safe GPIO
#define I2S_WS_PIN   39   // INMP441 WS  (Word Select Clock) - safe GPIO
#define I2S_SD_PIN   41   // INMP441 SD  (Serial Data In) - safe GPIO
#define VOICE_BTN_PIN 10  // Push button to GND (INPUT_PULLUP)

#define AUTO_CALIBRATE_IF_NEEDED false
#define FORCE_RECALIBRATE        false
#define CALIBRATION_KNOWN_WEIGHT_G 500.0f
#define INITIAL_WEIGHT_GRAMS       500.0f

#define WEIGHT_READ_INTERVAL_MS    5000
#define LED_POLL_INTERVAL_MS       3000
#define STAFF_CACHE_INTERVAL_MS    60000
#define HEARTBEAT_INTERVAL_MS      10000

#define LOW_SALINE_THRESHOLD_PCT     50.0f
#define RECOVER_SALINE_THRESHOLD_PCT  60.0f
