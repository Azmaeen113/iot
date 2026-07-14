#include "voice_mic.h"
#include "config.h"
#include "secrets.h"
#include "firebase_client.h"
#include "led_controller.h"
#include "wifi_manager.h"

#include <Arduino.h>
#include <WiFiClient.h>
#include <driver/i2s.h>
#include <string.h>
#include <math.h>

#if ENABLE_VOICE_MIC

/**
 * TCP SOCKET PUSH-TO-TALK AUDIO STREAMER (With Automatic Pin Diagnostic)
 */

static const int SAMPLE_RATE = 16000;
static const int RELEASE_DEBOUNCE_MS = 120;

static bool i2sReady = false;
static bool busy = false;
static bool lastBtn = true;

static bool i2sInit() {
  i2s_config_t cfg = {};
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
  cfg.sample_rate = SAMPLE_RATE;
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT;
  cfg.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT; // INMP441 L/R tied to GND -> Left Channel
  cfg.communication_format = I2S_COMM_FORMAT_STAND_I2S; // Standard Philips I2S
  cfg.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  cfg.dma_buf_count = 6;
  cfg.dma_buf_len = 256;
  cfg.use_apll = false;
  cfg.tx_desc_auto_clear = false;

  i2s_pin_config_t pins = {};
  pins.bck_io_num = I2S_SCK_PIN;  // GPIO 40
  pins.ws_io_num = I2S_WS_PIN;    // GPIO 39
  pins.data_out_num = I2S_PIN_NO_CHANGE;
  pins.data_in_num = I2S_SD_PIN;  // GPIO 41

  if (i2s_driver_install(I2S_NUM_0, &cfg, 0, NULL) != ESP_OK) {
    return false;
  }
  if (i2s_set_pin(I2S_NUM_0, &pins) != ESP_OK) {
    return false;
  }
  i2s_zero_dma_buffer(I2S_NUM_0);
  return true;
}

static bool isSwitchPressedRaw() {
  return digitalRead(VOICE_BTN_PIN) == LOW;
}

static bool switchStillHeldDebounced() {
  if (!isSwitchPressedRaw()) {
    delay(RELEASE_DEBOUNCE_MS);
    if (!isSwitchPressedRaw()) {
      return false;
    }
  }
  return true;
}

static void streamAudioOverTcpSocket() {
  if (!wifiIsConnected()) {
    Serial.println("[Voice] ERROR: WiFi not connected");
    return;
  }

  WiFiClient tcpClient;
  Serial.printf("[Voice] ESP IP=%s  SSID=%s\n",
                WiFi.localIP().toString().c_str(), WiFi.SSID().c_str());
  Serial.printf("[Voice] Connecting to TCP Voice Streamer at %s:%d...\n",
                VOICE_SERVER_IP, VOICE_SERVER_PORT);

  // A few retries — first attempt sometimes fails right after WiFi join
  bool connected = false;
  for (int attempt = 1; attempt <= 3; attempt++) {
    if (tcpClient.connect(VOICE_SERVER_IP, VOICE_SERVER_PORT, 5000)) {
      connected = true;
      break;
    }
    Serial.printf("[Voice] connect attempt %d failed\n", attempt);
    delay(250);
  }

  if (!connected) {
    Serial.printf("[Voice] ERROR: Failed to connect to %s:%d\n", VOICE_SERVER_IP, VOICE_SERVER_PORT);
    Serial.println("[Voice] Fix checklist:");
    Serial.println("  1) PC + ESP on SAME WiFi (not iPhone hotspot if TCP blocked)");
    Serial.println("  2) secrets.h VOICE_SERVER_IP == PC ipconfig IPv4");
    Serial.println("  3) voice-api running (npm start) listening :8788");
    Serial.println("  4) Windows Firewall allow TCP 8787-8788 (Run as Admin)");
    return;
  }

  Serial.println("[Voice] 🔴 LIVE RECORDING — Speak into INMP441 mic hole!");
  ledSetLocal("nurse", true);

  // Chunk buffer (256 16-bit samples = 512 bytes)
  int16_t pcmChunk[256];
  int32_t rawDma[256];
  int chunkIndex = 0;
  int totalSamplesSent = 0;
  int32_t maxRawAbs = 0;
  int16_t maxPcmPeak = 0;

  // Flush DMA buffer
  i2s_zero_dma_buffer(I2S_NUM_0);
  {
    int32_t dump[64];
    size_t br = 0;
    for (int d = 0; d < 8; d++) {
      i2s_read(I2S_NUM_0, dump, sizeof(dump), &br, pdMS_TO_TICKS(15));
    }
  }

  while (switchStillHeldDebounced()) {
    if (!tcpClient.connected()) {
      Serial.println("[Voice] ERROR: TCP socket disconnected");
      break;
    }

    size_t bytesRead = 0;
    esp_err_t err = i2s_read(I2S_NUM_0, rawDma, sizeof(rawDma), &bytesRead, pdMS_TO_TICKS(30));
    if (err != ESP_OK || bytesRead == 0) {
      continue;
    }

    int count = (int)(bytesRead / sizeof(int32_t));
    for (int i = 0; i < count; i++) {
      int32_t r = rawDma[i];
      int32_t ar = r < 0 ? -r : r;
      if (ar > maxRawAbs) maxRawAbs = ar;

      // Extract 16-bit PCM sample from 24-bit MSB word
      int32_t s = r >> 14;
      if (s == 0 && r != 0) {
        s = r >> 8;
      }
      int16_t sample16 = (int16_t)s;

      int16_t absPcm = sample16 < 0 ? -sample16 : sample16;
      if (absPcm > maxPcmPeak) maxPcmPeak = absPcm;

      pcmChunk[chunkIndex++] = sample16;

      if (chunkIndex >= 256) {
        tcpClient.write((const uint8_t*)pcmChunk, 512);
        totalSamplesSent += chunkIndex;
        chunkIndex = 0;
      }
    }
    yield();
  }

  if (chunkIndex > 0 && tcpClient.connected()) {
    tcpClient.write((const uint8_t*)pcmChunk, chunkIndex * 2);
    totalSamplesSent += chunkIndex;
  }

  ledSetLocal("nurse", false);
  tcpClient.stop();

  float durationSec = (float)totalSamplesSent / (float)SAMPLE_RATE;
  Serial.printf("[Voice] 🟢 Transmitted %.2f s (%d samples, %d bytes) over TCP socket.\n",
                durationSec, totalSamplesSent, totalSamplesSent * 2);
  Serial.printf("[Voice] Raw Max: %ld | PCM Peak: %d / 32767\n", (long)maxRawAbs, maxPcmPeak);
}

void voiceMicBegin() {
  pinMode(VOICE_BTN_PIN, INPUT_PULLUP);
  lastBtn = digitalRead(VOICE_BTN_PIN);

  i2sReady = i2sInit();
  if (i2sReady) {
    Serial.println("[Voice] TCP Socket Mic Ready — HOLD switch to record live, RELEASE to send");

    // Startup Hardware Self-Check
    int32_t testDma[64];
    size_t br = 0;
    i2s_read(I2S_NUM_0, testDma, sizeof(testDma), &br, pdMS_TO_TICKS(100));
    int count = br / sizeof(int32_t);
    int32_t maxAbs = 0;
    for (int i = 0; i < count; i++) {
      int32_t a = testDma[i] < 0 ? -testDma[i] : testDma[i];
      if (a > maxAbs) maxAbs = a;
    }
    Serial.printf("[Voice Self-Check] Boot Sample Peak: %ld | ", (long)maxAbs);
    if (maxAbs > 100) {
      Serial.println("🟢 INMP441 MIC HARDWARE WORKING!");
    } else {
      Serial.println("⚠️ SILENCE — Check INMP441 wiring (SCK=40, WS=39, SD=41, VDD=3.3V, L/R=GND)");
    }
  } else {
    Serial.println("[Voice] ERROR: I2S init failed");
  }
}

void voiceMicLoop(unsigned long now) {
  (void)now;
  if (!i2sReady || busy) return;

  bool curBtn = digitalRead(VOICE_BTN_PIN);
  if (lastBtn == HIGH && curBtn == LOW) {
    delay(40);
    if (digitalRead(VOICE_BTN_PIN) == LOW) {
      busy = true;
      streamAudioOverTcpSocket();
      busy = false;
      lastBtn = digitalRead(VOICE_BTN_PIN);
      return;
    }
  }
  lastBtn = curBtn;
}

bool voiceMicIsBusy() {
  return busy;
}

#else

void voiceMicBegin() {
  Serial.println("[Voice] Disabled (ENABLE_VOICE_MIC false)");
}

void voiceMicLoop(unsigned long now) {
  (void)now;
}

bool voiceMicIsBusy() {
  return false;
}

#endif
