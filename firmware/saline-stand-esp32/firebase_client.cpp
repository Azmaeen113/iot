#include "firebase_client.h"
#include "config.h"
#include "secrets.h"
#include "wifi_manager.h"

#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

static String idToken;
static unsigned long tokenExpiresAt = 0;
static unsigned long lastHeartbeat = 0;
static const unsigned long HEARTBEAT_INTERVAL_MS = 10000;
static bool authOk = false;

static String isoTimestamp() {
  struct tm timeinfo;
  if (getLocalTime(&timeinfo)) {
    char buf[25];
    strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
    return String(buf);
  }
  return String("1970-01-01T00:00:00Z");
}

static bool refreshIdToken() {
  if (!wifiIsConnected()) return false;

  WiFiClientSecure client;
  client.setInsecure(); // Demo project — use cert bundle in production

  HTTPClient http;
  String url = String("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=") +
               FIREBASE_API_KEY;

  if (!http.begin(client, url)) {
    Serial.println("[Firebase] Auth HTTP begin failed");
    return false;
  }

  StaticJsonDocument<256> req;
  req["email"] = FIREBASE_DEVICE_EMAIL;
  req["password"] = FIREBASE_DEVICE_PASS;
  req["returnSecureToken"] = true;

  String body;
  serializeJson(req, body);

  http.addHeader("Content-Type", "application/json");
  int code = http.POST(body);
  String response = http.getString();
  http.end();

  if (code != 200) {
    Serial.printf("[Firebase] Auth failed HTTP %d: %s\n", code, response.c_str());
    return false;
  }

  StaticJsonDocument<1024> doc;
  if (deserializeJson(doc, response)) {
    Serial.println("[Firebase] Auth JSON parse failed");
    return false;
  }

  idToken = doc["idToken"].as<const char*>();
  unsigned long expiresIn = doc["expiresIn"].as<unsigned long>();
  tokenExpiresAt = millis() + (expiresIn * 1000UL) - 60000UL;
  authOk = idToken.length() > 0;

  Serial.println("[Firebase] Authenticated successfully");
  return authOk;
}

static bool ensureToken() {
  if (idToken.length() == 0 || millis() >= tokenExpiresAt) {
    return refreshIdToken();
  }
  return true;
}

static bool firebasePatch(const String& path, const String& jsonBody) {
  if (!ensureToken()) return false;

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  String url = String(FIREBASE_DATABASE_URL) + path + ".json?auth=" + idToken;

  if (!http.begin(client, url)) {
    Serial.println("[Firebase] PATCH begin failed");
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  int code = http.PATCH(jsonBody);
  String response = http.getString();
  http.end();

  if (code != 200) {
    Serial.printf("[Firebase] PATCH %s failed HTTP %d: %s\n", path.c_str(), code, response.c_str());
    if (code == 401) {
      idToken = "";
      tokenExpiresAt = 0;
    }
    return false;
  }

  return true;
}

void firebaseBegin() {
  refreshIdToken();
}

void firebaseLoop() {
  if (!authOk && wifiIsConnected()) {
    refreshIdToken();
  }

  unsigned long now = millis();
  if (now - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeat = now;
    firebaseUpdateDeviceHeartbeat();
  }
}

bool firebaseIsReady() {
  return authOk && wifiIsConnected();
}

bool firebaseUpdateSaline(float grams, float percentRemaining, const char* status) {
  StaticJsonDocument<256> doc;
  doc["currentWeightGrams"] = grams;
  doc["percentRemaining"] = percentRemaining;
  doc["status"] = status;
  doc["lastUpdated"] = isoTimestamp();

  String body;
  serializeJson(doc, body);

  String path = String("/beds/") + BED_ID + "/saline";
  bool ok = firebasePatch(path, body);

  if (ok) {
    Serial.printf("[Firebase] Saline → %.1fg (%.1f%%) status=%s\n",
                  grams, percentRemaining, status);
  }
  return ok;
}

bool firebaseUpdateDeviceHeartbeat() {
  StaticJsonDocument<256> doc;
  doc["bedId"] = BED_ID;
  doc["wifiConnected"] = wifiIsConnected();
  doc["firmwareVersion"] = FIRMWARE_VERSION;
  doc["lastSeen"] = isoTimestamp();

  String body;
  serializeJson(doc, body);

  String path = String("/devices/") + DEVICE_ID;
  return firebasePatch(path, body);
}
