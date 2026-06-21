#include "load_cell.h"
#include "config.h"
#include <HX711.h>

static HX711 scale;
static float currentGrams = 0.0f;

void loadCellBegin() {
  scale.begin(HX711_DOUT_PIN, HX711_SCK_PIN);
  scale.set_scale(CALIBRATION_FACTOR);
  scale.tare();
  Serial.println("[LoadCell] Tared — place weight on sensor");
}

void loadCellRunCalibration() {
  Serial.println("\n=== HX711 CALIBRATION MODE ===");
  Serial.println("1. Remove all weight from load cell, wait 3 seconds...");
  delay(3000);
  scale.tare();
  long rawZero = scale.read_average(20);
  Serial.printf("Raw zero: %ld\n", rawZero);

  Serial.printf("2. Place a known weight (~%.0fg) on the cell, wait 3 seconds...\n",
                  CALIBRATION_KNOWN_WEIGHT_G);
  delay(3000);
  long rawWithWeight = scale.read_average(20);
  Serial.printf("Raw with weight: %ld\n", rawWithWeight);

  float factor = (float)(rawWithWeight - rawZero) / CALIBRATION_KNOWN_WEIGHT_G;
  Serial.printf("\n>>> CALIBRATION_FACTOR = %.4f\n", factor);
  Serial.println("Copy that value into config.h, set CALIBRATION_MODE false, reflash.\n");
}

void loadCellLoop() {
  if (!scale.is_ready()) return;
  currentGrams = scale.get_units(5);
  if (currentGrams < 0) currentGrams = 0;
}

float loadCellGetGrams() {
  return currentGrams;
}
