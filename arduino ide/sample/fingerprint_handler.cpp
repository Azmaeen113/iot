#include "fingerprint_handler.h"
#include "config.h"
#include "firebase_client.h"
#include "led_controller.h"

#if ENABLE_FINGERPRINT
#include <HardwareSerial.h>
#include <Adafruit_Fingerprint.h>

static HardwareSerial fpSerial(2);
static Adafruit_Fingerprint finger(&fpSerial);

struct StaffEntry {
  int fingerprintId;
  char staffId[24];
  char role[12];
};

static StaffEntry staffCache[12];
static int staffCount = 0;
static unsigned long lastStaffFetch = 0;
static unsigned long lastEnrollPoll = 0;
static bool sensorOk = false;

void fingerprintRefreshStaffCache() {
  String json = firebaseGet("/staff");
  if (json.length() < 3) return;

  staffCount = 0;
  int searchFrom = 0;
  while (staffCount < 12) {
    int fpKey = json.indexOf("\"fingerprintId\"", searchFrom);
    if (fpKey < 0) break;

    int colon = json.indexOf(':', fpKey);
    int comma = json.indexOf(',', colon);
    int endNum = comma > 0 ? comma : json.indexOf('}', colon);
    int fid = json.substring(colon + 1, endNum).toInt();

    // Find staff id key before this object — walk back to "staff-xxx"
    int objStart = json.lastIndexOf('{', fpKey);
    int idEnd = json.lastIndexOf('"', objStart - 1);
    int idStart = json.lastIndexOf('"', idEnd - 1) + 1;
    String sid = json.substring(idStart, idEnd);

    // role may appear before or after fingerprintId in object
    int roleKey = json.indexOf("\"role\"", objStart);
    String role = "nurse";
    if (roleKey > 0 && roleKey < objStart + 200) {
      int roleColon = json.indexOf(':', roleKey);
      int q1 = json.indexOf('"', roleColon + 1);
      int q2 = json.indexOf('"', q1 + 1);
      role = json.substring(q1 + 1, q2);
    }

    staffCache[staffCount].fingerprintId = fid;
    sid.toCharArray(staffCache[staffCount].staffId, 24);
    role.toCharArray(staffCache[staffCount].role, 12);
    staffCount++;
    searchFrom = fpKey + 10;
  }

  Serial.printf("[Fingerprint] Staff cache: %d entries\n", staffCount);
  lastStaffFetch = millis();
}

void fingerprintBegin() {
  fpSerial.begin(57600, SERIAL_8N1, FP_RX_PIN, FP_TX_PIN);
  finger.begin(57600);

  if (finger.verifyPassword()) {
    sensorOk = true;
    Serial.println("[Fingerprint] Sensor found");
  } else {
    sensorOk = false;
    Serial.println("[Fingerprint] Sensor NOT found — check wiring TX/RX + 5V");
  }

  fingerprintRefreshStaffCache();
}

static bool findStaff(int fid, char* outStaffId, char* outRole) {
  for (int i = 0; i < staffCount; i++) {
    if (staffCache[i].fingerprintId == fid) {
      strcpy(outStaffId, staffCache[i].staffId);
      strcpy(outRole, staffCache[i].role);
      return true;
    }
  }
  return false;
}

static bool waitForFinger(uint8_t slot) {
  unsigned long start = millis();
  while (millis() - start < 15000) {
    uint8_t p = finger.getImage();
    if (p == FINGERPRINT_NOFINGER) {
      delay(50);
      continue;
    }
    if (p != FINGERPRINT_OK) {
      delay(50);
      continue;
    }
    p = finger.image2Tz(slot);
    if (p == FINGERPRINT_OK) return true;
  }
  return false;
}

static void runEnrollFromWeb() {
  if (!sensorOk || !firebaseIsReady()) return;

  int fid = 0;
  char staffId[24] = "";
  if (!firebaseGetEnrollCommand(&fid, staffId, sizeof(staffId))) return;

  Serial.printf("[Fingerprint] ENROLL mode ID=%d staff=%s\n", fid, staffId);
  firebaseSetEnrollStatus("waiting_finger", "Place finger on sensor (1st scan)");
  ledSetLocal("nurse", true);

  if (!waitForFinger(1)) {
    firebaseSetEnrollStatus("failed", "Timeout — no finger (1st scan)");
    firebaseClearEnrollCommand();
    ledSetLocal("nurse", false);
    return;
  }

  firebaseSetEnrollStatus("waiting_finger", "Remove finger, then place again (2nd scan)");
  delay(1500);
  {
    unsigned long t0 = millis();
    while (millis() - t0 < 5000) {
      if (finger.getImage() == FINGERPRINT_NOFINGER) break;
      delay(50);
    }
  }

  if (!waitForFinger(2)) {
    firebaseSetEnrollStatus("failed", "Timeout — no finger (2nd scan)");
    firebaseClearEnrollCommand();
    ledSetLocal("nurse", false);
    return;
  }

  uint8_t p = finger.createModel();
  if (p != FINGERPRINT_OK) {
    firebaseSetEnrollStatus("failed", "Could not create model — try again");
    firebaseClearEnrollCommand();
    ledSetLocal("nurse", false);
    return;
  }

  p = finger.storeModel(fid);
  if (p != FINGERPRINT_OK) {
    firebaseSetEnrollStatus("failed", "Store failed on sensor");
    firebaseClearEnrollCommand();
    ledSetLocal("nurse", false);
    return;
  }

  char okMsg[80];
  snprintf(okMsg, sizeof(okMsg), "Enrolled fingerprint ID %d", fid);
  firebaseSetEnrollStatus("success", okMsg);
  // Keep active false so we don't re-enroll
  delay(200);
  firebaseClearEnrollCommand();
  fingerprintRefreshStaffCache();
  ledSetLocal("nurse", false);
  Serial.printf("[Fingerprint] Enrolled ID %d OK\n", fid);
}

static void runMatchScan() {
  uint8_t p = finger.getImage();
  if (p == FINGERPRINT_NOFINGER) return;
  if (p != FINGERPRINT_OK) return;

  if (finger.image2Tz() != FINGERPRINT_OK) return;
  if (finger.fingerSearch() != FINGERPRINT_OK) {
    Serial.println("[Fingerprint] No match");
    return;
  }

  int fid = finger.fingerID;
  Serial.printf("[Fingerprint] Match ID %d (confidence %d)\n", fid, finger.confidence);

  char staffId[24] = "";
  char role[12] = "";
  if (!findStaff(fid, staffId, role)) {
    Serial.println("[Fingerprint] ID not in staff list — assign ID in web Fingerprint page");
    return;
  }

  Serial.printf("[Fingerprint] Staff %s role %s — completing tasks\n", staffId, role);
  firebaseCompletePendingTasks(staffId, role);
}

void fingerprintLoop(unsigned long now) {
  if (!sensorOk) return;

  if (now - lastStaffFetch >= STAFF_CACHE_INTERVAL_MS) {
    fingerprintRefreshStaffCache();
  }

  // Poll enroll command every 2s
  if (firebaseIsReady() && now - lastEnrollPoll >= 2000) {
    lastEnrollPoll = now;
    runEnrollFromWeb();
  }

  // Don't match-scan while enroll might be active — enroll blocks inside runEnrollFromWeb
  runMatchScan();
}

#else

void fingerprintRefreshStaffCache() {}
void fingerprintBegin() {
  Serial.println("[Fingerprint] Disabled (ENABLE_FINGERPRINT false)");
}
void fingerprintLoop(unsigned long now) {
  (void)now;
}

#endif
