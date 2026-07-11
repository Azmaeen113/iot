/**
 * INMP441 I2S Microphone Hardware Diagnostic Tester (Native ESP32 I2S0 Pins)
 * 
 * Upload this sketch to test your INMP441 mic hardware.
 * Open Serial Monitor at 115200 baud.
 */

#include <Arduino.h>
#include <driver/i2s.h>

#define I2S_SCK_PIN  14   // INMP441 SCK (Native I2S0 Bit Clock)
#define I2S_WS_PIN   15   // INMP441 WS  (Native I2S0 Word Select)
#define I2S_SD_PIN   32   // INMP441 SD  (Native I2S0 Serial Data In)

void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println("\n=============================================");
  Serial.println("   INMP441 I2S Mic Hardware Diagnostic Test   ");
  Serial.println("=============================================");
  Serial.println("Checking Native ESP32 I2S0 pins:");
  Serial.printf("  SCK (Bit Clock)    -> GPIO %d\n", I2S_SCK_PIN);
  Serial.printf("  WS  (Word Select)  -> GPIO %d\n", I2S_WS_PIN);
  Serial.printf("  SD  (Serial Data)  -> GPIO %d\n", I2S_SD_PIN);
  Serial.println("Expected INMP441 Power Pins:");
  Serial.println("  VDD -> 3.3V (NOT 5V!)");
  Serial.println("  GND -> GND");
  Serial.println("  L/R -> GND");
  Serial.println("=============================================\n");

  i2s_config_t cfg = {};
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
  cfg.sample_rate = 16000;
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT;
  cfg.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT;
  cfg.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  cfg.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  cfg.dma_buf_count = 4;
  cfg.dma_buf_len = 256;

  i2s_pin_config_t pins = {};
  pins.bck_io_num = I2S_SCK_PIN;
  pins.ws_io_num = I2S_WS_PIN;
  pins.data_out_num = I2S_PIN_NO_CHANGE;
  pins.data_in_num = I2S_SD_PIN;

  if (i2s_driver_install(I2S_NUM_0, &cfg, 0, NULL) != ESP_OK) {
    Serial.println("[ERROR] Failed to install I2S driver!");
    return;
  }
  if (i2s_set_pin(I2S_NUM_0, &pins) != ESP_OK) {
    Serial.println("[ERROR] Failed to set I2S pins!");
    return;
  }

  Serial.println("I2S Initialized OK! Reading mic data in real-time...\n");
}

void loop() {
  int32_t samples[64];
  size_t bytesRead = 0;

  esp_err_t err = i2s_read(I2S_NUM_0, samples, sizeof(samples), &bytesRead, pdMS_TO_TICKS(100));
  if (err != ESP_OK || bytesRead == 0) {
    Serial.println("[FAIL] Could not read I2S stream");
    delay(500);
    return;
  }

  int count = bytesRead / sizeof(int32_t);
  int32_t maxAbs = 0;
  int nonZeroCount = 0;

  for (int i = 0; i < count; i++) {
    int32_t val = samples[i];
    int32_t absVal = val < 0 ? -val : val;
    if (absVal > maxAbs) maxAbs = absVal;
    if (absVal > 100) nonZeroCount++;
  }

  Serial.printf("Raw Peak: %8ld | Active Samples: %2d/%d | Status: ", (long)maxAbs, nonZeroCount, count);

  if (maxAbs == 0) {
    Serial.println("❌ SILENCE (0x00000000) — Check SCK(14), WS(15), SD(32), VDD(3.3V)");
  } else if (maxAbs < 64) {
    Serial.println("⚠️ VERY LOW SIGNAL — Unsoldered header pins or floating L/R line!");
  } else {
    Serial.println("🟢 MIC WORKING! Audio signal detected!");
  }

  delay(250);
}
