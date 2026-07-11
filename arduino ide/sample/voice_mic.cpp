#include "voice_mic.h"
#include "config.h"
#include "secrets.h"
#include "firebase_client.h"
#include "led_controller.h"
#include "wifi_manager.h"

#include <Arduino.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <driver/i2s.h>
#include <string.h>
#include <math.h>

#if ENABLE_VOICE_MIC

// Push-to-talk: HOLD = record, RELEASE (debounced) = stop and upload.
// Length = how long you hold (up to MAX_SECONDS). ESP32 RAM only.

static const int SAMPLE_RATE = 8000;
static const int MAX_SECONDS = 10;
static const int ABS_MAX_SAMPLES = SAMPLE_RATE * MAX_SECONDS;
static const int WAV_HEADER = 44;
static const int MIN_SAMPLES = SAMPLE_RATE / 5; // 0.2 s
static const int RELEASE_DEBOUNCE_MS = 120;

static bool i2sReady = false;
static bool busy = false;
static bool lastBtn = true;

static void writeWavHeader(uint8_t* hdr, int dataBytes) {
  hdr[0] = 'R';
  hdr[1] = 'I';
  hdr[2] = 'F';
  hdr[3] = 'F';
  uint32_t chunkSize = 36 + (uint32_t)dataBytes;
  hdr[4] = (uint8_t)(chunkSize & 0xFF);
  hdr[5] = (uint8_t)((chunkSize >> 8) & 0xFF);
  hdr[6] = (uint8_t)((chunkSize >> 16) & 0xFF);
  hdr[7] = (uint8_t)((chunkSize >> 24) & 0xFF);
  hdr[8] = 'W';
  hdr[9] = 'A';
  hdr[10] = 'V';
  hdr[11] = 'E';
  hdr[12] = 'f';
  hdr[13] = 'm';
  hdr[14] = 't';
  hdr[15] = ' ';
  hdr[16] = 16;
  hdr[17] = 0;
  hdr[18] = 0;
  hdr[19] = 0;
  hdr[20] = 1;
  hdr[21] = 0;
  hdr[22] = 1;
  hdr[23] = 0;
  uint32_t sr = (uint32_t)SAMPLE_RATE;
  hdr[24] = (uint8_t)(sr & 0xFF);
  hdr[25] = (uint8_t)((sr >> 8) & 0xFF);
  hdr[26] = (uint8_t)((sr >> 16) & 0xFF);
  hdr[27] = (uint8_t)((sr >> 24) & 0xFF);
  uint32_t br = sr * 2;
  hdr[28] = (uint8_t)(br & 0xFF);
  hdr[29] = (uint8_t)((br >> 8) & 0xFF);
  hdr[30] = (uint8_t)((br >> 16) & 0xFF);
  hdr[31] = (uint8_t)((br >> 24) & 0xFF);
  hdr[32] = 2;
  hdr[33] = 0;
  hdr[34] = 16;
  hdr[35] = 0;
  hdr[36] = 'd';
  hdr[37] = 'a';
  hdr[38] = 't';
  hdr[39] = 'a';
  hdr[40] = (uint8_t)(dataBytes & 0xFF);
  hdr[41] = (uint8_t)((dataBytes >> 8) & 0xFF);
  hdr[42] = (uint8_t)((dataBytes >> 16) & 0xFF);
  hdr[43] = (uint8_t)((dataBytes >> 24) & 0xFF);
}

static bool i2sInit() {
  i2s_config_t cfg = {};
  cfg.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX);
  cfg.sample_rate = SAMPLE_RATE;
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT;
  cfg.channel_format = I2S_CHANNEL_FMT_ONLY_LEFT;
  cfg.communication_format = (i2s_comm_format_t)(I2S_COMM_FORMAT_I2S | I2S_COMM_FORMAT_I2S_MSB);
  cfg.intr_alloc_flags = ESP_INTR_FLAG_LEVEL1;
  cfg.dma_buf_count = 4;
  cfg.dma_buf_len = 256;
  cfg.use_apll = false;
  cfg.tx_desc_auto_clear = false;
  cfg.fixed_mclk = 0;

  i2s_pin_config_t pins = {};
  pins.bck_io_num = I2S_SCK_PIN;
  pins.ws_io_num = I2S_WS_PIN;
  pins.data_out_num = I2S_PIN_NO_CHANGE;
  pins.data_in_num = I2S_SD_PIN;

  if (i2s_driver_install(I2S_NUM_0, &cfg, 0, NULL) != ESP_OK) {
    return false;
  }
  if (i2s_set_pin(I2S_NUM_0, &pins) != ESP_OK) {
    return false;
  }
  i2s_zero_dma_buffer(I2S_NUM_0);
  return true;
}

static bool isSpaceChar(char c) {
  if (c == ' ') {
    return true;
  }
  if (c == '\t') {
    return true;
  }
  return false;
}

static String jsonGetString(const String& json, const char* key) {
  String needle = String("\"") + key + "\":";
  int start = json.indexOf(needle);
  if (start < 0) {
    return "";
  }
  start += needle.length();
  while (start < (int)json.length()) {
    if (!isSpaceChar(json[start])) {
      break;
    }
    start++;
  }
  if (start >= (int)json.length()) {
    return "";
  }
  if (json[start] == 'n') {
    return "";
  }
  if (json[start] != '"') {
    return "";
  }
  start++;
  int end = start;
  while (end < (int)json.length()) {
    if (json[end] == '"') {
      break;
    }
    end++;
  }
  return json.substring(start, end);
}

static bool switchIsHeld() {
  if (digitalRead(VOICE_BTN_PIN) == LOW) {
    return true;
  }
  return false;
}

// Stop only after switch released for RELEASE_DEBOUNCE_MS (fixes bounce / 0.17s cuts)
static bool switchStillHeldDebounced() {
  if (switchIsHeld()) {
    return true;
  }
  unsigned long t0 = millis();
  while ((millis() - t0) < (unsigned long)RELEASE_DEBOUNCE_MS) {
    if (switchIsHeld()) {
      return true;
    }
    delay(5);
    yield();
  }
  return false;
}

static void normalizePcm(int16_t* pcm, int n) {
  int32_t peak = 0;
  for (int i = 0; i < n; i++) {
    int32_t v = pcm[i];
    if (v < 0) {
      v = -v;
    }
    if (v > peak) {
      peak = v;
    }
  }
  Serial.printf("[Voice] Peak before normalize: %ld\n", (long)peak);
  if (peak < 8) {
    return;
  }
  // Scale so peak reaches ~70% of int16 range (helps Whisper)
  const int32_t target = 22000;
  for (int i = 0; i < n; i++) {
    int32_t s = ((int32_t)pcm[i] * target) / peak;
    if (s > 32767) {
      s = 32767;
    }
    if (s < -32768) {
      s = -32768;
    }
    pcm[i] = (int16_t)s;
  }
}

static bool uploadAndCreateTask(uint8_t* buf, int len) {
  bool isHttps = false;
  if (String(VOICE_API_URL).startsWith("https")) {
    isHttps = true;
  }

  HTTPClient http;
  WiFiClientSecure secure;
  WiFiClient plain;

  if (isHttps) {
    secure.setInsecure();
    if (!http.begin(secure, VOICE_API_URL)) {
      Serial.println("[Voice] HTTP begin failed");
      return false;
    }
  } else {
    if (!http.begin(plain, VOICE_API_URL)) {
      Serial.println("[Voice] HTTP begin failed");
      return false;
    }
  }

  http.addHeader("Content-Type", "audio/wav");
  http.addHeader("x-api-key", VOICE_API_KEY);
  http.addHeader("x-bed-id", BED_ID);
  http.addHeader("x-device-id", DEVICE_ID);
  http.setTimeout(90000);

  Serial.printf("[Voice] Uploading %d bytes to %s\n", len, VOICE_API_URL);
  int code = http.POST(buf, len);
  String body = http.getString();
  http.end();

  Serial.printf("[Voice] API HTTP %d: %s\n", code, body.c_str());

  if (code < 200) {
    return false;
  }
  if (code >= 300) {
    return false;
  }

  String entity = jsonGetString(body, "entity");
  String description = jsonGetString(body, "description");
  String escalation = jsonGetString(body, "escalationSuggested");
  String transcript = jsonGetString(body, "transcript");

  if (entity.length() == 0) {
    entity = "nurse";
  }
  if (description.length() == 0) {
    if (transcript.length() > 0) {
      description = transcript;
    } else {
      description = "Patient assistance requested";
    }
  }

  Serial.printf("[Voice] 1) Transcript text: %s\n", transcript.c_str());

  // Show text on website FIRST (port 5173 live feed)
  firebasePublishVoiceTranscript(transcript.c_str());
  Serial.println("[Voice] 2) Transcript stored to Firebase (web live feed)");

  // Then AI role already in response - create task + LEDs
  const char* esc = nullptr;
  if (escalation.length() > 0) {
    esc = escalation.c_str();
  }
  bool ok = firebaseCreateVoiceTask(entity.c_str(), description.c_str(), esc, transcript.c_str());
  if (ok) {
    Serial.printf("[Voice] 3) AI role=%s task created\n", entity.c_str());
  }
  return ok;
}

static int16_t rawToPcm(int32_t r, int shift) {
  int32_t s = r >> shift;
  if (s > 32767) {
    s = 32767;
  }
  if (s < -32768) {
    s = -32768;
  }
  return (int16_t)s;
}

static bool pushToTalkCaptureAndSend() {
  uint32_t freeHeap = ESP.getFreeHeap();
  Serial.printf("[Voice] Free heap: %u\n", freeHeap);

  const uint32_t reserve = 50000;
  int maxSamples = ABS_MAX_SAMPLES;
  if (freeHeap > reserve) {
    int byHeap = (int)((freeHeap - reserve - WAV_HEADER) / 2);
    if (byHeap < maxSamples) {
      maxSamples = byHeap;
    }
  }
  if (maxSamples < SAMPLE_RATE) {
    maxSamples = SAMPLE_RATE;
  }

  int maxWavBytes = WAV_HEADER + maxSamples * 2;
  uint8_t* wavBuf = (uint8_t*)malloc(maxWavBytes);
  if (wavBuf == nullptr) {
    maxSamples = SAMPLE_RATE * 3;
    maxWavBytes = WAV_HEADER + maxSamples * 2;
    wavBuf = (uint8_t*)malloc(maxWavBytes);
  }
  if (wavBuf == nullptr) {
    Serial.println("[Voice] ERROR: not enough RAM");
    return false;
  }

  // Optional int32 capture for best bit-shift selection
  int32_t* rawCapture = (int32_t*)malloc((size_t)maxSamples * sizeof(int32_t));
  bool haveRaw32 = (rawCapture != nullptr);

  float maxSec = (float)maxSamples / (float)SAMPLE_RATE;
  Serial.printf("[Voice] Max record length: %.1f s\n", maxSec);

  int16_t* pcm = (int16_t*)(wavBuf + WAV_HEADER);
  int sampleIndex = 0;
  int32_t raw[128];
  int32_t maxRawAbs = 0;
  int32_t firstRaw[4] = {0, 0, 0, 0};
  int firstCount = 0;

  i2s_zero_dma_buffer(I2S_NUM_0);
  {
    int32_t dump[64];
    size_t br = 0;
    for (int d = 0; d < 15; d++) {
      i2s_read(I2S_NUM_0, dump, sizeof(dump), &br, pdMS_TO_TICKS(20));
    }
  }

  Serial.println("[Voice] Recording... speak into the MIC hole");
  ledSetLocal("nurse", true);

  while (switchStillHeldDebounced()) {
    if (sampleIndex >= maxSamples) {
      Serial.println("[Voice] Max length reached");
      break;
    }
    size_t bytesRead = 0;
    esp_err_t err = i2s_read(I2S_NUM_0, raw, sizeof(raw), &bytesRead, pdMS_TO_TICKS(50));
    if (err != ESP_OK) {
      continue;
    }
    int n = (int)(bytesRead / sizeof(int32_t));
    for (int i = 0; i < n; i++) {
      if (sampleIndex >= maxSamples) {
        break;
      }
      int32_t r = raw[i];
      if (firstCount < 4) {
        firstRaw[firstCount] = r;
        firstCount++;
      }
      int32_t ar = r;
      if (ar < 0) {
        ar = -ar;
      }
      if (ar > maxRawAbs) {
        maxRawAbs = ar;
      }

      if (haveRaw32) {
        rawCapture[sampleIndex] = r;
      }
      // Default INMP441 decode (>> 8); may be replaced below
      pcm[sampleIndex] = rawToPcm(r, 8);
      sampleIndex++;
    }
    yield();
  }

  ledSetLocal("nurse", false);

  float secs = (float)sampleIndex / (float)SAMPLE_RATE;
  Serial.printf("[Voice] Recorded %.2f s (%d samples)\n", secs, sampleIndex);
  Serial.printf("[Voice] Raw maxAbs=%ld first=[%ld %ld %ld %ld]\n",
                (long)maxRawAbs, (long)firstRaw[0], (long)firstRaw[1],
                (long)firstRaw[2], (long)firstRaw[3]);

  if (sampleIndex < MIN_SAMPLES) {
    Serial.println("[Voice] Too short - keep holding while you speak");
    free(rawCapture);
    free(wavBuf);
    return false;
  }

  if (maxRawAbs < 64) {
    Serial.println("[Voice] MIC SILENT - no audio from sensor!");
    Serial.println("  Check INMP441:");
    Serial.println("  VDD->3.3V  GND->GND  L/R->GND");
    Serial.println("  SD->GPIO32  WS->GPIO15  SCK->GPIO14");
    Serial.println("  Speak into the small hole on the mic board");
    free(rawCapture);
    free(wavBuf);
    return false;
  }

  // Choose best bit shift using full int32 capture
  if (haveRaw32) {
    int64_t e8 = 0;
    int64_t e11 = 0;
    int64_t e14 = 0;
    int64_t e16 = 0;
    for (int i = 0; i < sampleIndex; i++) {
      int32_t r = rawCapture[i];
      int32_t a = r >> 8;
      int32_t b = r >> 11;
      int32_t c = r >> 14;
      int32_t d = r >> 16;
      e8 += (int64_t)a * (int64_t)a;
      e11 += (int64_t)b * (int64_t)b;
      e14 += (int64_t)c * (int64_t)c;
      e16 += (int64_t)d * (int64_t)d;
    }
    int shift = 8;
    int64_t best = e8;
    if (e11 > best) {
      best = e11;
      shift = 11;
    }
    if (e14 > best) {
      best = e14;
      shift = 14;
    }
    if (e16 > best) {
      best = e16;
      shift = 16;
    }
    Serial.printf("[Voice] Using bit shift %d\n", shift);
    for (int i = 0; i < sampleIndex; i++) {
      pcm[i] = rawToPcm(rawCapture[i], shift);
    }
    free(rawCapture);
    rawCapture = nullptr;
  }

  normalizePcm(pcm, sampleIndex);

  int32_t peak = 0;
  for (int i = 0; i < sampleIndex; i++) {
    int32_t v = pcm[i];
    if (v < 0) {
      v = -v;
    }
    if (v > peak) {
      peak = v;
    }
  }
  Serial.printf("[Voice] Peak after normalize: %ld\n", (long)peak);

  if (peak < 100) {
    Serial.println("[Voice] Still silent after decode - check mic wiring/power");
    free(wavBuf);
    return false;
  }

  int pcmBytes = sampleIndex * 2;
  writeWavHeader(wavBuf, pcmBytes);
  int wavLen = WAV_HEADER + pcmBytes;

  bool ok = uploadAndCreateTask(wavBuf, wavLen);
  free(wavBuf);
  return ok;
}

void voiceMicBegin() {
  pinMode(VOICE_BTN_PIN, INPUT_PULLUP);

  Serial.printf("[Voice] Free heap at init: %u\n", ESP.getFreeHeap());

  if (!i2sInit()) {
    Serial.println("[Voice] ERROR: I2S init failed - check mic GPIO 14/15/32");
    i2sReady = false;
    return;
  }
  i2sReady = true;

  Serial.println("[Voice] Ready - HOLD switch to talk (up to 10s), RELEASE to send");
  Serial.printf("[Voice] Free heap after I2S: %u\n", ESP.getFreeHeap());
}

void voiceMicLoop(unsigned long now) {
  (void)now;
  if (!i2sReady) {
    return;
  }
  if (busy) {
    return;
  }
  if (!wifiIsConnected()) {
    return;
  }

  bool pressed = switchIsHeld();

  if (pressed) {
    if (!lastBtn) {
      // Debounce press: must stay held 30ms
      delay(30);
      if (!switchIsHeld()) {
        lastBtn = true;
        return;
      }

      busy = true;
      Serial.println("[Voice] Switch pressed - recording");

      if (pushToTalkCaptureAndSend()) {
        Serial.println("[Voice] Done - check http://localhost:5173 Overview");
      } else {
        Serial.println("[Voice] Failed");
      }

      if (firebaseIsReady()) {
        firebasePollEntityLEDs();
      }

      while (switchIsHeld()) {
        delay(10);
        yield();
      }
      delay(50);
      busy = false;
      lastBtn = true;
      return;
    }
  }

  lastBtn = pressed;
}

#else

void voiceMicBegin() {
  Serial.println("[Voice] Disabled (ENABLE_VOICE_MIC false)");
}

void voiceMicLoop(unsigned long now) {
  (void)now;
}

#endif
