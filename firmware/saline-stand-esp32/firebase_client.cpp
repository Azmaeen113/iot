#include "firebase_client.h"
#include "config.h"
#include "secrets.h"
#include "wifi_manager.h"
#include "led_controller.h"
#if ENABLE_LOAD_CELL
#include "load_cell.h"
#endif

#include <WiFiClientSecure.h>
#include <HTTPClient.h>

static String idToken;
static unsigned long tokenExpiresAt = 0;
static unsigned long lastHeartbeat = 0;
static bool authOk = false;
static bool lowSalineAlertFired = false;
static bool salineBelowThreshold = false; // keeps nurse LED on while weight is low

static String cachedDeviceJson = "";
static unsigned long lastDevicePoll = 0;
#define DEVICE_POLL_INTERVAL_MS 3000

static String extractJsonObject(const String& json, const char* key) {
  String needle = String("\"") + key + "\":";
  int idx = json.indexOf(needle);
  if (idx < 0) return "";
  
  int start = json.indexOf('{', idx + needle.length());
  if (start < 0) return "";
  
  int braceCount = 1;
  int pos = start + 1;
  while (pos < (int)json.length() && braceCount > 0) {
    if (json[pos] == '{') braceCount++;
    else if (json[pos] == '}') braceCount--;
    pos++;
  }
  return json.substring(start, pos);
}

static unsigned long lastRequestTime = 0;

static void limitRequestRate() {
  unsigned long now = millis();
  unsigned long elapsed = now - lastRequestTime;
  if (elapsed < 1000) {
    delay(1000 - elapsed);
  }
  lastRequestTime = millis();
}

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

static WiFiClientSecure secureClient;
static HTTPClient httpClient;

static bool refreshIdToken() {
  if (!wifiIsConnected()) return false;
  limitRequestRate();

  String url = String("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=") +
               FIREBASE_API_KEY;

  if (!httpClient.begin(secureClient, url)) return false;

  String body = String("{\"email\":\"") + FIREBASE_DEVICE_EMAIL +
                "\",\"password\":\"" + FIREBASE_DEVICE_PASS +
                "\",\"returnSecureToken\":true}";

  httpClient.addHeader("Content-Type", "application/json");
  int code = httpClient.POST(body);
  String response = httpClient.getString();
  httpClient.end();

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
  limitRequestRate();

  String url = String(FIREBASE_DATABASE_URL) + path + ".json?auth=" + idToken;
  if (!httpClient.begin(secureClient, url)) return "";

  httpClient.addHeader("Content-Type", "application/json");
  int code = 0;
  if (strcmp(method, "GET") == 0) code = httpClient.GET();
  else if (strcmp(method, "PATCH") == 0) code = httpClient.PATCH(jsonBody);
  else if (strcmp(method, "POST") == 0) code = httpClient.POST(jsonBody);
  else if (strcmp(method, "PUT") == 0) code = httpClient.PUT(jsonBody);

  String response = httpClient.getString();
  httpClient.end();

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

struct QueuedWrite {
  String method;
  String path;
  String body;
};

#define MAX_QUEUE_SIZE 12
static QueuedWrite writeQueue[MAX_QUEUE_SIZE];
static int queueHead = 0;
static int queueTail = 0;

static bool queueWrite(const String& method, const String& path, const String& body) {
  int nextTail = (queueTail + 1) % MAX_QUEUE_SIZE;
  if (nextTail == queueHead) {
    Serial.println("[Queue] ERROR: Write queue full!");
    return false;
  }
  writeQueue[queueTail].method = method;
  writeQueue[queueTail].path = path;
  writeQueue[queueTail].body = body;
  queueTail = nextTail;
  Serial.printf("[Queue] Queued %s %s\n", method.c_str(), path.c_str());
  return true;
}

bool firebaseHasQueuedWrites() {
  return queueHead != queueTail;
}

bool firebaseProcessNextQueuedWrite() {
  if (queueHead == queueTail) return false;
  
  QueuedWrite qw = writeQueue[queueHead];
  queueHead = (queueHead + 1) % MAX_QUEUE_SIZE;
  
  Serial.printf("[Queue] Processing queued %s to %s...\n", qw.method.c_str(), qw.path.c_str());
  String r = firebaseRequest(qw.method.c_str(), qw.path, qw.body);
  return r.length() > 0;
}

String firebaseGet(const String& path) {
  return firebaseRequest("GET", path);
}

bool firebasePatch(const String& path, const String& jsonBody, bool forceSync) {
  String method = "PATCH";
  if (!jsonBody.startsWith("{") && !jsonBody.startsWith("[")) {
    method = "PUT";
  }
  if (forceSync) {
    Serial.printf("[Firebase] Force-Sync %s to %s...\n", method.c_str(), path.c_str());
    return firebaseRequest(method.c_str(), path, jsonBody).length() >= 0;
  }
  return queueWrite(method, path, jsonBody);
}

bool firebasePost(const String& path, const String& jsonBody, bool forceSync) {
  if (forceSync) {
    Serial.printf("[Firebase] Force-Sync POST to %s...\n", path.c_str());
    return firebaseRequest("POST", path, jsonBody).length() > 0;
  }
  return queueWrite("POST", path, jsonBody);
}

void firebaseBegin() {
  secureClient.setInsecure();
  secureClient.setTimeout(4000);
  httpClient.setTimeout(4000);
  refreshIdToken();
}

void firebasePollDeviceCommands() {
  if (!firebaseIsReady()) return;
  String path = String("/devices/") + DEVICE_ID;
  String res = firebaseGet(path);
  if (res.length() > 5 && res != "null") {
    cachedDeviceJson = res;
  }
}

void firebaseLoop() {
  if (!authOk && wifiIsConnected()) refreshIdToken();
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

  bool doctor = jsonGetBool(json, "doctor");
  bool nurse = jsonGetBool(json, "nurse");
  bool utility = jsonGetBool(json, "utility");
  bool food = jsonGetBool(json, "food");

  // While saline is below threshold, never let a stale Firebase false turn the nurse LED off
  if (salineBelowThreshold) nurse = true;

  ledSetFromFirebase(doctor, nurse, utility, food);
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

  // Force-sync: must actually POST now (queued writes often delayed / dropped behind saline PATCHes)
  bool ok = firebasePost("/tasks", String(body), true);
  if (ok) {
    Serial.println("[Firebase] Created saline-low nurse task");
    ledSetLocal("nurse", true);
    firebasePatch(String("/beds/") + BED_ID + "/entityLEDs", "{\"nurse\":true}", true);
  } else {
    Serial.println("[Firebase] FAILED to create saline-low nurse task");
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
                             const char* escalationSuggested, const char* transcript,
                             const char* audioUrl) {
  String ts = isoTimestamp();
  String desc = escapeJson(description);
  String ent = escapeJson(entity);
  String tr = escapeJson(transcript ? transcript : "");
  String urlStr = escapeJson(audioUrl ? audioUrl : "");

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

  char voiceBody[1024];
  snprintf(voiceBody, sizeof(voiceBody),
    "{\"bedId\":\"%s\",\"bedNumber\":\"%s\",\"transcript\":\"%s\","
    "\"entity\":\"%s\",\"description\":\"%s\",\"escalationSuggested\":%s,"
    "\"audioUrl\":\"%s\",\"createdAt\":\"%s\",\"language\":\"auto\",\"deviceId\":\"%s\",\"phase\":\"task\"}",
    BED_ID, BED_NUMBER, tr.c_str(), ent.c_str(), desc.c_str(),
    escField.c_str(), urlStr.c_str(), ts.c_str(), DEVICE_ID);
  firebasePost("/voiceMessages", String(voiceBody));

  char lastVoice[1024];
  snprintf(lastVoice, sizeof(lastVoice),
    "{\"transcript\":\"%s\",\"entity\":\"%s\",\"description\":\"%s\","
    "\"escalationSuggested\":%s,\"audioUrl\":\"%s\",\"createdAt\":\"%s\",\"language\":\"auto\"}",
    tr.c_str(), ent.c_str(), desc.c_str(), escField.c_str(), urlStr.c_str(), ts.c_str());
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
  String sub = extractJsonObject(cachedDeviceJson, "enrollCommand");
  if (sub.length() < 5) return false;

  bool active = jsonGetBool(sub, "active");
  if (!active) return false;

  String status = jsonGetString(sub, "status");
  if (status != "pending" && status != "idle" && status.length() > 0 &&
      status != "waiting_finger") {
    if (status == "success" || status == "failed") return false;
  }
  if (status == "success" || status == "failed") return false;
  if (status != "pending") return false;

  int fpKey = sub.indexOf("\"fingerprintId\"");
  *fingerprintId = 1;
  if (fpKey >= 0) {
    int colon = sub.indexOf(':', fpKey);
    *fingerprintId = sub.substring(colon + 1).toInt();
    if (*fingerprintId <= 0) *fingerprintId = 1;
  }

  String sid = jsonGetString(sub, "staffId");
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
  firebasePatch(String("/devices/") + DEVICE_ID + "/enrollCommand", String(body), true);
  cachedDeviceJson = ""; // Force poll refresh
}

void firebaseClearEnrollCommand() {
  firebasePatch(String("/devices/") + DEVICE_ID + "/enrollCommand", "{\"active\":false}", true);
  cachedDeviceJson = ""; // Force poll refresh
}

bool firebaseGetTestCommand(int* fingerprintId, char* staffIdOut, size_t staffIdLen, char* staffNameOut, size_t staffNameLen) {
  String sub = extractJsonObject(cachedDeviceJson, "testCommand");
  if (sub.length() < 5) return false;

  bool active = jsonGetBool(sub, "active");
  if (!active) return false;

  String status = jsonGetString(sub, "status");
  if (status != "pending") return false;

  int fpKey = sub.indexOf("\"fingerprintId\"");
  *fingerprintId = 1;
  if (fpKey >= 0) {
    int colon = sub.indexOf(':', fpKey);
    *fingerprintId = sub.substring(colon + 1).toInt();
    if (*fingerprintId <= 0) *fingerprintId = 1;
  }

  String sid = jsonGetString(sub, "staffId");
  sid.toCharArray(staffIdOut, staffIdLen);

  String sname = jsonGetString(sub, "staffName");
  sname.toCharArray(staffNameOut, staffNameLen);

  return true;
}

void firebaseSetTestStatus(const char* status, const char* message, const char* matchedStaffName, const char* matchedRole, int matchedId) {
  String ts = isoTimestamp();
  String msg = escapeJson(message ? message : "");
  String mName = escapeJson(matchedStaffName ? matchedStaffName : "");
  String mRole = escapeJson(matchedRole ? matchedRole : "");
  char body[384];
  snprintf(body, sizeof(body),
    "{\"status\":\"%s\",\"message\":\"%s\",\"matchedStaffName\":\"%s\",\"matchedRole\":\"%s\",\"matchedId\":%d,\"updatedAt\":\"%s\"}",
    status, msg.c_str(), mName.c_str(), mRole.c_str(), matchedId, ts.c_str());
  firebasePatch(String("/devices/") + DEVICE_ID + "/testCommand", String(body), true);
  cachedDeviceJson = ""; // Force poll refresh
}

void firebaseClearTestCommand() {
  firebasePatch(String("/devices/") + DEVICE_ID + "/testCommand", "{\"active\":false}", true);
  cachedDeviceJson = ""; // Force poll refresh
}

bool firebaseGetClearCommand() {
  String sub = extractJsonObject(cachedDeviceJson, "clearCommand");
  if (sub.length() < 5) return false;

  bool active = jsonGetBool(sub, "active");
  if (!active) return false;

  String status = jsonGetString(sub, "status");
  return (status == "pending");
}

void firebaseSetClearStatus(const char* status, const char* message) {
  String ts = isoTimestamp();
  String msg = escapeJson(message ? message : "");
  char body[256];
  snprintf(body, sizeof(body),
    "{\"status\":\"%s\",\"message\":\"%s\",\"updatedAt\":\"%s\"}",
    status, msg.c_str(), ts.c_str());
  firebasePatch(String("/devices/") + DEVICE_ID + "/clearCommand", String(body));
  cachedDeviceJson = ""; // Force poll refresh
}

void firebaseClearClearCommand() {
  firebasePatch(String("/devices/") + DEVICE_ID + "/clearCommand", "{\"active\":false}");
  cachedDeviceJson = ""; // Force poll refresh
}

bool firebaseGetBuzzerTestCommand() {
  String sub = extractJsonObject(cachedDeviceJson, "buzzerTestCommand");
  if (sub.length() < 5) return false;

  bool active = jsonGetBool(sub, "active");
  if (!active) return false;

  String status = jsonGetString(sub, "status");
  return (status == "pending");
}

void firebaseClearBuzzerTestCommand() {
  firebasePatch(String("/devices/") + DEVICE_ID + "/buzzerTestCommand", "{\"active\":false,\"status\":\"done\"}", true);
  cachedDeviceJson = ""; // Force poll refresh
}

bool firebaseGetTareCommand() {
  String sub = extractJsonObject(cachedDeviceJson, "tareCommand");
  if (sub.length() < 5) return false;

  bool active = jsonGetBool(sub, "active");
  if (!active) return false;

  String status = jsonGetString(sub, "status");
  return (status == "pending");
}

void firebaseClearTareCommand() {
  firebasePatch(String("/devices/") + DEVICE_ID + "/tareCommand", "{\"active\":false,\"status\":\"done\"}", true);
  cachedDeviceJson = ""; // Force poll refresh
}

bool firebaseGetCalibrateCommand(float* knownWeightGramsOut) {
  String sub = extractJsonObject(cachedDeviceJson, "calibrateCommand");
  if (sub.length() < 5) return false;

  bool active = jsonGetBool(sub, "active");
  if (!active) return false;

  String status = jsonGetString(sub, "status");
  if (status != "pending") return false;

  int wKey = sub.indexOf("\"knownWeightGrams\"");
  if (wKey >= 0) {
    int colon = sub.indexOf(':', wKey);
    *knownWeightGramsOut = sub.substring(colon + 1).toFloat();
    if (*knownWeightGramsOut <= 0) *knownWeightGramsOut = 500.0f;
  } else {
    *knownWeightGramsOut = 500.0f;
  }
  return true;
}

void firebaseClearCalibrateCommand() {
  firebasePatch(String("/devices/") + DEVICE_ID + "/calibrateCommand", "{\"active\":false,\"status\":\"done\"}", true);
  cachedDeviceJson = ""; // Force poll refresh
}

bool firebaseGetSetActiveCommand(bool* valueOut) {
  String sub = extractJsonObject(cachedDeviceJson, "setActiveCommand");
  if (sub.length() < 5) return false;

  bool active = jsonGetBool(sub, "active");
  if (!active) return false;

  String status = jsonGetString(sub, "status");
  if (status != "pending") return false;

  *valueOut = jsonGetBool(sub, "value");
  return true;
}

void firebaseClearSetActiveCommand() {
  firebasePatch(String("/devices/") + DEVICE_ID + "/setActiveCommand", "{\"active\":false,\"status\":\"done\"}", true);
  cachedDeviceJson = ""; // Force poll refresh
}

void firebasePollEnrollCommand() {
  (void)lastEnrollPoll;
}

void firebaseCheckSalineAlert(float percent) {
  // Track live low state so LED polls cannot clear nurse while bag is still low
  salineBelowThreshold = (percent <= LOW_SALINE_THRESHOLD_PCT);

  if (salineBelowThreshold) {
    ledSetLocal("nurse", true);

    // Re-assert Firebase LED periodically (force) so dashboard + ESP stay in sync
    static unsigned long lastLedAssertMs = 0;
    unsigned long now = millis();
    if (now - lastLedAssertMs >= 4000) {
      lastLedAssertMs = now;
      firebasePatch(String("/beds/") + BED_ID + "/entityLEDs", "{\"nurse\":true}", true);
    }

    if (!lowSalineAlertFired) {
      Serial.printf("[Alert] Saline LOW (%.1f%% <= %.0f%%) — creating nurse task...\n",
                    percent, LOW_SALINE_THRESHOLD_PCT);
      if (firebaseCreateSalineLowTask()) {
        lowSalineAlertFired = true;
        firebasePatch(String("/beds/") + BED_ID + "/saline/status", "\"low\"", true);
      } else {
        Serial.println("[Alert] Will retry saline-low task on next check");
      }
    }
  } else if (percent >= RECOVER_SALINE_THRESHOLD_PCT && lowSalineAlertFired) {
    lowSalineAlertFired = false;
    salineBelowThreshold = false;
    firebasePatch(String("/beds/") + BED_ID + "/saline/status", "\"active\"", true);
    Serial.printf("[Alert] Saline recovered (%.1f%% >= %.0f%%)\n",
                  percent, RECOVER_SALINE_THRESHOLD_PCT);
  }
}

static String parseCreatedAt(const String& chunk) {
  return jsonGetString(chunk, "createdAt");
}

void firebaseCompletePendingTasks(const char* staffId, const char* role) {
  if (!staffId || !role || !role[0]) return;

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

    int nameEnd = chunkStart - 2;
    int nameBegin = json.lastIndexOf('"', nameEnd - 1) + 1;
    if (nameBegin <= 0 || nameEnd <= nameBegin) continue;
    String taskId = json.substring(nameBegin, nameEnd);

    String completedAt = isoTimestamp();
    unsigned long responseSec = 60;

    char patch[384];
    snprintf(patch, sizeof(patch),
      "{\"status\":\"done\",\"completedAt\":\"%s\",\"completedByStaffId\":\"%s\","
      "\"responseTimeSeconds\":%lu}",
      completedAt.c_str(), staffId, responseSec);

    if (firebasePatch(String("/tasks/") + taskId, String(patch), true)) {
      completed++;
      Serial.printf("[Firebase] Task %s marked done by %s (%s)\n",
                    taskId.c_str(), staffId, role);
    }
  }

  if (completed <= 0) {
    Serial.printf("[Firebase] No pending %s tasks on %s to complete\n", role, BED_ID);
    return;
  }

  // Update staff stats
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
  firebasePatch(String("/staff/") + staffId + "/stats", String(statsPatch), true);

  // Proper pending check: same BED + ROLE + pending must appear in ONE task object.
  // (Old bug: separate indexOf for entity and status matched across different tasks.)
  String tasksJson = firebaseGet("/tasks");
  bool stillPending = false;
  int p2 = 0;
  while (p2 < (int)tasksJson.length()) {
    int bedIdx = tasksJson.indexOf(bedNeedle, p2);
    if (bedIdx < 0) break;
    int chunkStart = tasksJson.lastIndexOf('{', bedIdx);
    int chunkEnd = tasksJson.indexOf('}', bedIdx);
    if (chunkStart < 0 || chunkEnd < 0) break;
    String chunk = tasksJson.substring(chunkStart, chunkEnd + 1);
    p2 = chunkEnd + 1;
    if (chunk.indexOf(entityNeedle) >= 0 && chunk.indexOf(statusNeedle) >= 0) {
      stillPending = true;
      break;
    }
  }

  if (!stillPending) {
    Serial.printf("[LED] All %s tasks done — turning OFF %s LED\n", role, role);
    ledSetLocal(role, false);
    char ledOff[64];
    snprintf(ledOff, sizeof(ledOff), "{\"%s\":false}", role);
    firebasePatch(String("/beds/") + BED_ID + "/entityLEDs", String(ledOff), true);

    // Saline-low workflow: nurse fingerprint clears the nurse LED → also stop load monitoring
    if (strcmp(role, "nurse") == 0) {
#if ENABLE_LOAD_CELL
      if (loadCellIsActive()) {
        Serial.println("[LoadCell] Nurse acknowledged alert — deactivating load sensor");
        salineBelowThreshold = false;
        lowSalineAlertFired = false;
        loadCellSetActive(false);
        firebaseUpdateSaline(0.0f, 0.0f, "inactive");
        // Keep nurse LED off after deactivating (updateSaline must not re-light)
        ledSetLocal("nurse", false);
        firebasePatch(String("/beds/") + BED_ID + "/entityLEDs", "{\"nurse\":false}", true);
      }
#endif
    }
  } else {
    Serial.printf("[LED] %s still has pending tasks — leaving LED ON\n", role);
  }
}
