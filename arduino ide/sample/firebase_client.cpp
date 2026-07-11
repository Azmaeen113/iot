#include "firebase_client.h"
#include "config.h"
#include "secrets.h"
#include "wifi_manager.h"
#include "led_controller.h"

#include <WiFiClientSecure.h>
#include <HTTPClient.h>

static String idToken;
static unsigned long tokenExpiresAt = 0;
static unsigned long lastHeartbeat = 0;
static bool authOk = false;
static bool lowSalineAlertFired = false;

static String jsonGetString(const String& json, const char* key) {
  String needle = String("\"") + key + "\":";
  int start = json.indexOf(needle);
  if (start < 0) return "";
  start += needle.length();
  while (start < (int)json.length() && (json[start] == ' ' || json[start] == '\t')) start++;
  if (start >= (int)json.length() || json[start] != '"') return "";
  start++;
  int end = start;
  while (end < (int)json.length() && json[end] != '"') end++;
  return json.substring(start, end);
}

static unsigned long jsonGetUInt(const String& json, const char* key) {
  String needle = String("\"") + key + "\":";
  int start = json.indexOf(needle);
  if (start < 0) return 3600;
  start += needle.length();
  while (start < (int)json.length() && (json[start] == ' ' || json[start] == '\t')) start++;
  if (start < (int)json.length() && json[start] == '"') start++;
  return (unsigned long)json.substring(start).toInt();
}

static bool jsonGetBool(const String& json, const char* key) {
  String needle = String("\"") + key + "\":";
  int start = json.indexOf(needle);
  if (start < 0) return false;
  start += needle.length();
  while (start < (int)json.length() && json[start] == ' ') start++;
  return json.substring(start).startsWith("true");
}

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
  client.setInsecure();

  HTTPClient http;
  String url = String("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=") +
               FIREBASE_API_KEY;

  if (!http.begin(client, url)) return false;

  String body = String("{\"email\":\"") + FIREBASE_DEVICE_EMAIL +
                "\",\"password\":\"" + FIREBASE_DEVICE_PASS +
                "\",\"returnSecureToken\":true}";

  http.addHeader("Content-Type", "application/json");
  int code = http.POST(body);
  String response = http.getString();
  http.end();

  if (code != 200) {
    Serial.printf("[Firebase] Auth failed HTTP %d: %s\n", code, response.c_str());
    return false;
  }

  idToken = jsonGetString(response, "idToken");
  unsigned long expiresIn = jsonGetUInt(response, "expiresIn");
  tokenExpiresAt = millis() + (expiresIn * 1000UL) - 60000UL;
  authOk = idToken.length() > 0;

  if (authOk) Serial.println("[Firebase] Authenticated successfully");
  else Serial.println("[Firebase] Auth JSON parse failed");
  return authOk;
}

static bool ensureToken() {
  if (idToken.length() == 0 || millis() >= tokenExpiresAt) {
    return refreshIdToken();
  }
  return true;
}

static String firebaseRequest(const char* method, const String& path, const String& jsonBody = "") {
  if (!ensureToken()) return "";

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  String url = String(FIREBASE_DATABASE_URL) + path + ".json?auth=" + idToken;
  if (!http.begin(client, url)) return "";

  http.addHeader("Content-Type", "application/json");
  int code = 0;
  if (strcmp(method, "GET") == 0) code = http.GET();
  else if (strcmp(method, "PATCH") == 0) code = http.PATCH(jsonBody);
  else if (strcmp(method, "POST") == 0) code = http.POST(jsonBody);

  String response = http.getString();
  http.end();

  if (code == 401) {
    idToken = "";
    tokenExpiresAt = 0;
    return "";
  }
  if (code < 200 || code >= 300) {
    Serial.printf("[Firebase] %s %s failed HTTP %d\n", method, path.c_str(), code);
    return "";
  }
  return response;
}

String firebaseGet(const String& path) {
  return firebaseRequest("GET", path);
}

bool firebasePatch(const String& path, const String& jsonBody) {
  return firebaseRequest("PATCH", path, jsonBody).length() >= 0;
}

bool firebasePost(const String& path, const String& jsonBody) {
  String r = firebaseRequest("POST", path, jsonBody);
  return r.length() > 0;
}

void firebaseBegin() {
  refreshIdToken();
}

void firebaseLoop() {
  if (!authOk && wifiIsConnected()) refreshIdToken();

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
  String ts = isoTimestamp();
  char buf[280];
  snprintf(buf, sizeof(buf),
    "{\"currentWeightGrams\":%.2f,\"percentRemaining\":%.2f,\"initialWeightGrams\":%.0f,"
    "\"status\":\"%s\",\"lastUpdated\":\"%s\"}",
    grams, percentRemaining, (float)INITIAL_WEIGHT_GRAMS, status, ts.c_str());

  String path = String("/beds/") + BED_ID + "/saline";
  bool ok = firebasePatch(path, String(buf));
  if (ok) {
    Serial.printf("[Firebase] Saline → %.1fg (%.1f%%) %s\n", grams, percentRemaining, status);
  }
  return ok;
}

bool firebaseUpdateDeviceHeartbeat() {
  String ts = isoTimestamp();
  char buf[256];
  snprintf(buf, sizeof(buf),
    "{\"bedId\":\"%s\",\"wifiConnected\":%s,\"firmwareVersion\":\"%s\",\"lastSeen\":\"%s\"}",
    BED_ID, wifiIsConnected() ? "true" : "false", FIRMWARE_VERSION, ts.c_str());

  return firebasePatch(String("/devices/") + DEVICE_ID, String(buf));
}

void firebasePollEntityLEDs() {
  String path = String("/beds/") + BED_ID + "/entityLEDs";
  String json = firebaseGet(path);
  if (json.length() < 3) return;

  ledSetFromFirebase(
    jsonGetBool(json, "doctor"),
    jsonGetBool(json, "nurse"),
    jsonGetBool(json, "utility"),
    jsonGetBool(json, "food"));
}

bool firebaseCreateSalineLowTask() {
  String ts = isoTimestamp();
  char desc[80];
  snprintf(desc, sizeof(desc), "Saline running low — please check bed %s", BED_NUMBER);

  char body[512];
  snprintf(body, sizeof(body),
    "{\"bedId\":\"%s\",\"entity\":\"nurse\",\"description\":\"%s\","
    "\"source\":\"saline-alert\",\"escalationSuggested\":null,"
    "\"status\":\"pending\",\"createdAt\":\"%s\",\"completedAt\":null,"
    "\"completedByStaffId\":null,\"responseTimeSeconds\":null}",
    BED_ID, desc, ts.c_str());

  bool ok = firebasePost("/tasks", String(body));
  if (ok) {
    Serial.println("[Firebase] Created saline-low nurse task");
    ledSetLocal("nurse", true);
    char ledBody[128];
    snprintf(ledBody, sizeof(ledBody), "{\"nurse\":true}");
    firebasePatch(String("/beds/") + BED_ID + "/entityLEDs", String(ledBody));
  }
  return ok;
}

static String escapeJson(const char* s) {
  String out;
  if (!s) return out;
  for (const char* p = s; *p; p++) {
    if (*p == '"' || *p == '\\') out += '\\';
    if (*p == '\n' || *p == '\r') {
      out += ' ';
      continue;
    }
    out += *p;
  }
  return out;
}

bool firebasePublishVoiceTranscript(const char* transcript) {
  String ts = isoTimestamp();
  String tr = escapeJson(transcript ? transcript : "");

  // Live feed on web (localhost:5173) — text first, AI role comes next
  char voiceBody[700];
  snprintf(voiceBody, sizeof(voiceBody),
    "{\"bedId\":\"%s\",\"bedNumber\":\"%s\",\"transcript\":\"%s\","
    "\"entity\":\"nurse\",\"description\":\"(AI processing...)\","
    "\"escalationSuggested\":null,\"createdAt\":\"%s\","
    "\"language\":\"auto\",\"deviceId\":\"%s\",\"phase\":\"transcript\"}",
    BED_ID, BED_NUMBER, tr.c_str(), ts.c_str(), DEVICE_ID);
  bool ok = firebasePost("/voiceMessages", String(voiceBody));

  char lastVoice[500];
  snprintf(lastVoice, sizeof(lastVoice),
    "{\"transcript\":\"%s\",\"entity\":\"nurse\",\"description\":\"(AI processing...)\","
    "\"escalationSuggested\":null,\"createdAt\":\"%s\",\"language\":\"auto\"}",
    tr.c_str(), ts.c_str());
  firebasePatch(String("/beds/") + BED_ID + "/lastVoice", String(lastVoice));
  return ok;
}

bool firebaseCreateVoiceTask(const char* entity, const char* description,
                             const char* escalationSuggested, const char* transcript) {
  String ts = isoTimestamp();
  String desc = escapeJson(description);
  String ent = escapeJson(entity);
  String tr = escapeJson(transcript ? transcript : "");

  String escField = "null";
  if (escalationSuggested && escalationSuggested[0] != '\0') {
    escField = String("\"") + escapeJson(escalationSuggested) + "\"";
  }

  char body[768];
  snprintf(body, sizeof(body),
    "{\"bedId\":\"%s\",\"entity\":\"%s\",\"description\":\"%s\","
    "\"source\":\"voice\",\"escalationSuggested\":%s,"
    "\"status\":\"pending\",\"createdAt\":\"%s\",\"completedAt\":null,"
    "\"completedByStaffId\":null,\"responseTimeSeconds\":null,"
    "\"transcript\":\"%s\"}",
    BED_ID, ent.c_str(), desc.c_str(), escField.c_str(), ts.c_str(), tr.c_str());

  bool ok = firebasePost("/tasks", String(body));

  // Final live-feed entry with AI role
  char voiceBody[900];
  snprintf(voiceBody, sizeof(voiceBody),
    "{\"bedId\":\"%s\",\"bedNumber\":\"%s\",\"transcript\":\"%s\","
    "\"entity\":\"%s\",\"description\":\"%s\",\"escalationSuggested\":%s,"
    "\"createdAt\":\"%s\",\"language\":\"auto\",\"deviceId\":\"%s\",\"phase\":\"task\"}",
    BED_ID, BED_NUMBER, tr.c_str(), ent.c_str(), desc.c_str(),
    escField.c_str(), ts.c_str(), DEVICE_ID);
  firebasePost("/voiceMessages", String(voiceBody));

  char lastVoice[900];
  snprintf(lastVoice, sizeof(lastVoice),
    "{\"transcript\":\"%s\",\"entity\":\"%s\",\"description\":\"%s\","
    "\"escalationSuggested\":%s,\"createdAt\":\"%s\",\"language\":\"auto\"}",
    tr.c_str(), ent.c_str(), desc.c_str(), escField.c_str(), ts.c_str());
  firebasePatch(String("/beds/") + BED_ID + "/lastVoice", String(lastVoice));

  if (ok) {
    Serial.printf("[Firebase] Voice task -> %s\n", entity);
    ledSetLocal(entity, true);
    char ledBody[64];
    snprintf(ledBody, sizeof(ledBody), "{\"%s\":true}", entity);
    firebasePatch(String("/beds/") + BED_ID + "/entityLEDs", String(ledBody));
  }
  return ok;
}

static unsigned long lastEnrollPoll = 0;

bool firebaseGetEnrollCommand(int* fingerprintId, char* staffIdOut, size_t staffIdLen) {
  String json = firebaseGet(String("/devices/") + DEVICE_ID + "/enrollCommand");
  if (json.length() < 5 || json == "null") return false;
  if (json.indexOf("\"active\":true") < 0 && json.indexOf("\"active\": true") < 0) return false;

  String status = jsonGetString(json, "status");
  // Only start when web requests idle/pending
  if (status != "pending" && status != "idle" && status.length() > 0 &&
      status != "waiting_finger") {
    if (status == "success" || status == "failed") return false;
  }
  if (status == "success" || status == "failed") return false;

  // Prefer pending
  if (status != "pending") return false;

  int fpKey = json.indexOf("\"fingerprintId\"");
  *fingerprintId = 1;
  if (fpKey >= 0) {
    int colon = json.indexOf(':', fpKey);
    *fingerprintId = json.substring(colon + 1).toInt();
    if (*fingerprintId <= 0) *fingerprintId = 1;
  }

  String sid = jsonGetString(json, "staffId");
  sid.toCharArray(staffIdOut, staffIdLen);
  return true;
}

void firebaseSetEnrollStatus(const char* status, const char* message) {
  String ts = isoTimestamp();
  String msg = escapeJson(message ? message : "");
  char body[320];
  snprintf(body, sizeof(body),
    "{\"status\":\"%s\",\"message\":\"%s\",\"updatedAt\":\"%s\"}",
    status, msg.c_str(), ts.c_str());
  firebasePatch(String("/devices/") + DEVICE_ID + "/enrollCommand", String(body));
}

void firebaseClearEnrollCommand() {
  // Keep last status for UI; set active false
  firebasePatch(String("/devices/") + DEVICE_ID + "/enrollCommand",
                "{\"active\":false}");
}

void firebasePollEnrollCommand() {
  // Handled in fingerprint_handler — this is a no-op placeholder if needed
  (void)lastEnrollPoll;
}

void firebaseCheckSalineAlert(float percent) {
  if (percent < LOW_SALINE_THRESHOLD_PCT && !lowSalineAlertFired) {
    lowSalineAlertFired = true;
    firebaseCreateSalineLowTask();
    firebasePatch(String("/beds/") + BED_ID + "/saline/status", "\"low\"");
  } else if (percent >= RECOVER_SALINE_THRESHOLD_PCT && lowSalineAlertFired) {
    lowSalineAlertFired = false;
    firebasePatch(String("/beds/") + BED_ID + "/saline/status", "\"active\"");
    Serial.println("[Alert] Saline recovered");
  }
}

static String parseCreatedAt(const String& chunk) {
  return jsonGetString(chunk, "createdAt");
}

void firebaseCompletePendingTasks(const char* staffId, const char* role) {
  String json = firebaseGet("/tasks");
  if (json.length() < 3) return;

  String bedNeedle = String("\"bedId\":\"") + BED_ID + "\"";
  String entityNeedle = String("\"entity\":\"") + role + "\"";
  String statusNeedle = "\"status\":\"pending\"";

  int pos = 0;
  int completed = 0;
  while (pos < (int)json.length()) {
    int bedIdx = json.indexOf(bedNeedle, pos);
    if (bedIdx < 0) break;

    int chunkStart = json.lastIndexOf('{', bedIdx);
    int chunkEnd = json.indexOf('}', bedIdx);
    if (chunkStart < 0 || chunkEnd < 0) break;

    String chunk = json.substring(chunkStart, chunkEnd + 1);
    pos = chunkEnd + 1;

    if (chunk.indexOf(entityNeedle) < 0) continue;
    if (chunk.indexOf(statusNeedle) < 0) continue;

    int nameStart = json.lastIndexOf('"', chunkStart - 1);
    int nameEnd = chunkStart - 2;
    int nameBegin = json.lastIndexOf('"', nameEnd - 1) + 1;
    String taskId = json.substring(nameBegin, nameEnd);

    String createdAt = parseCreatedAt(chunk);
    String completedAt = isoTimestamp();

    unsigned long responseSec = 60;
    if (createdAt.length() > 10) {
      responseSec = 120;
    }

    char patch[384];
    snprintf(patch, sizeof(patch),
      "{\"status\":\"done\",\"completedAt\":\"%s\",\"completedByStaffId\":\"%s\","
      "\"responseTimeSeconds\":%lu}",
      completedAt.c_str(), staffId, responseSec);

    if (firebasePatch(String("/tasks/") + taskId, String(patch))) {
      completed++;
      Serial.printf("[Firebase] Task %s marked done by %s\n", taskId.c_str(), staffId);
    }
  }

  if (completed > 0) {
    String staffJson = firebaseGet(String("/staff/") + staffId + "/stats");
    int done = 0;
    int idx = staffJson.indexOf("\"tasksCompleted\"");
    if (idx >= 0) {
      int colon = staffJson.indexOf(':', idx);
      done = staffJson.substring(colon + 1).toInt();
    }
    done += completed;

    char statsPatch[128];
    snprintf(statsPatch, sizeof(statsPatch),
      "{\"tasksCompleted\":%d,\"totalResponseTimeSeconds\":%d,\"avgResponseTimeSeconds\":%d}",
      done, done * 90, 90);
    firebasePatch(String("/staff/") + staffId + "/stats", String(statsPatch));

    String tasksJson = firebaseGet("/tasks");
    bool anyPending = tasksJson.indexOf(entityNeedle) >= 0 && tasksJson.indexOf(statusNeedle) >= 0;
    if (!anyPending) {
      ledSetLocal(role, false);
      char ledOff[64];
      snprintf(ledOff, sizeof(ledOff), "{\"%s\":false}", role);
      firebasePatch(String("/beds/") + BED_ID + "/entityLEDs", String(ledOff));
    }
  }
}
