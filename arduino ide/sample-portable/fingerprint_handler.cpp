#include "fingerprint_handler.h"
#include "config.h"
#include "firebase_client.h"
#include "led_controller.h"

#if ENABLE_FINGERPRINT
#include <HardwareSerial.h>
#include <Adafruit_Fingerprint.h>

static HardwareSerial fpSerial(1);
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

static void triggerBuzzerSingleBeep() {
#if ENABLE_BUZZER
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, HIGH);
  delay(200);
  digitalWrite(BUZZER_PIN, LOW);
#endif
}

static void triggerBuzzer4SecDeleteBeep() {
#if ENABLE_BUZZER
  pinMode(BUZZER_PIN, OUTPUT);
  Serial.println("[Buzzer] 🔊 4-Second Delete Warning Beep Active!");
  digitalWrite(BUZZER_PIN, HIGH);
  delay(4000);
  digitalWrite(BUZZER_PIN, LOW);
#endif
}

static void runBuzzerTestFromWeb() {
  if (!firebaseIsReady()) return;
  if (!firebaseGetBuzzerTestCommand()) return;

  Serial.println("[Buzzer] 🔊 1-Second Test Beep Command Received!");
#if ENABLE_BUZZER
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, HIGH);
  delay(1000);
  digitalWrite(BUZZER_PIN, LOW);
#endif
  firebaseClearBuzzerTestCommand();
}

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

    int objStart = json.lastIndexOf('{', fpKey);
    int idEnd = json.lastIndexOf('"', objStart - 1);
    int idStart = json.lastIndexOf('"', idEnd - 1) + 1;
    String sid = json.substring(idStart, idEnd);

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

static bool tryFingerprintUart(int8_t rxPin, int8_t txPin) {
  fpSerial.end();
  delay(50);
  // HardwareSerial.begin(baud, config, rxPin, txPin)
  // rxPin = ESP RX  ← must connect to AS608 TX
  // txPin = ESP TX  → must connect to AS608 RX
  fpSerial.begin(57600, SERIAL_8N1, rxPin, txPin);
  delay(200);
  finger.begin(57600);
  delay(100);
  return finger.verifyPassword();
}

void fingerprintBegin() {
#if ENABLE_BUZZER
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
#endif

  Serial.printf("[Fingerprint] Trying UART ESP_RX=GPIO%d ← AS608_TX, ESP_TX=GPIO%d → AS608_RX\n",
                FP_RX_PIN, FP_TX_PIN);

  // Master pinout: AS608 TX→GPIO8, AS608 RX→GPIO18  =>  ESP RX=8, ESP TX=18
  if (tryFingerprintUart(FP_RX_PIN, FP_TX_PIN)) {
    sensorOk = true;
    Serial.printf("[Fingerprint] Sensor found (ESP RX=%d, TX=%d)\n", FP_RX_PIN, FP_TX_PIN);
  } else if (tryFingerprintUart(FP_TX_PIN, FP_RX_PIN)) {
    // Physical wires were swapped relative to the table — still usable
    sensorOk = true;
    Serial.printf("[Fingerprint] Sensor found after RX/TX SWAP (ESP RX=%d, TX=%d)\n",
                  FP_TX_PIN, FP_RX_PIN);
    Serial.println("[Fingerprint] NOTE: your wires are opposite the master pinout table");
  } else {
    sensorOk = false;
    Serial.println("[Fingerprint] Sensor NOT found");
    Serial.println("[Fingerprint] Wire like this (crossed):");
    Serial.println("  AS608 TX  →  ESP32-S3 GPIO 8   (ESP RX)");
    Serial.println("  AS608 RX  →  ESP32-S3 GPIO 18  (ESP TX)");
    Serial.println("  AS608 VCC →  5V (DevKit V1 VIN)   AS608 GND → common GND");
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

static void runClearFromWeb() {
  if (!sensorOk || !firebaseIsReady()) return;
  if (!firebaseGetClearCommand()) return;

  Serial.println("[Fingerprint] CLEAR ALL COMMAND RECEIVED — emptying sensor DB...");
  firebaseSetClearStatus("clearing", "Clearing all fingerprints from sensor...");

  // 0x01 = packet receive error — often transient UART glitch; retry a few times
  uint8_t p = FINGERPRINT_PACKETRECIEVEERR;
  for (int attempt = 1; attempt <= 3; attempt++) {
    p = finger.emptyDatabase();
    if (p == FINGERPRINT_OK) break;
    Serial.printf("[Fingerprint] Clear attempt %d failed code: 0x%02X — retrying...\n", attempt, p);
    delay(200);
  }

  if (p == FINGERPRINT_OK) {
    Serial.println("[Fingerprint] All fingerprints cleared successfully! Triggering 4s buzzer...");
    firebaseSetClearStatus("success", "Successfully cleared all fingerprints from sensor!");
    triggerBuzzer4SecDeleteBeep();
  } else {
    Serial.printf("[Fingerprint] Clear failed code: 0x%02X (check 5V, GND, TX↔RX on GPIO8/18)\n", p);
    firebaseSetClearStatus("failed", "Failed to clear sensor DB (UART timeout). Check wiring TX/RX + 5V.");
  }
  delay(500);
  firebaseClearClearCommand();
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

  finger.deleteModel(fid);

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

  triggerBuzzerSingleBeep();

  delay(200);
  firebaseClearEnrollCommand();
  fingerprintRefreshStaffCache();
  ledSetLocal("nurse", false);
  Serial.printf("[Fingerprint] Enrolled ID %d OK\n", fid);
}

static void runTestFromWeb() {
  if (!sensorOk || !firebaseIsReady()) return;

  int expectedFid = 0;
  char staffId[24] = "";
  char staffName[48] = "";
  if (!firebaseGetTestCommand(&expectedFid, staffId, sizeof(staffId), staffName, sizeof(staffName))) return;

  Serial.printf("[Fingerprint] TEST VERIFY mode for staff=%s (%s), expected ID=%d\n", staffId, staffName, expectedFid);
  firebaseSetTestStatus("waiting_finger", "Place finger on sensor to test & verify...");

  ledSetFromFirebase(true, true, true, true);

  if (!waitForFinger(1)) {
    firebaseSetTestStatus("failed", "Timeout — no finger detected during test scan.");
    firebaseClearTestCommand();
    ledSetFromFirebase(false, false, false, false);
    return;
  }

  uint8_t p = finger.fingerSearch();
  if (p != FINGERPRINT_OK) {
    Serial.println("[Fingerprint] Test scan: Finger NOT recognized in database.");
    firebaseSetTestStatus("failed", "Verification Failed: Fingerprint not recognized / not enrolled in sensor memory.");
    firebaseClearTestCommand();
    ledSetFromFirebase(false, false, false, false);
    return;
  }

  int matchedFid = finger.fingerID;
  int confidence = finger.confidence;
  Serial.printf("[Fingerprint] Test scan matched ID %d (confidence %d)\n", matchedFid, confidence);

  char matchedStaffId[24] = "";
  char matchedRole[12] = "";
  bool foundStaff = findStaff(matchedFid, matchedStaffId, matchedRole);

  if (matchedFid == expectedFid) {
    char okMsg[128];
    snprintf(okMsg, sizeof(okMsg), "VERIFIED! Fingerprint matches %s (ID #%d, Role: %s)", 
             staffName[0] ? staffName : staffId, matchedFid, matchedRole[0] ? matchedRole : "Staff");
    Serial.printf("[Fingerprint] VERIFIED OK: %s\n", okMsg);

    triggerBuzzerSingleBeep();

    ledSetFromFirebase(true, true, true, true);
    firebaseSetTestStatus("verified", okMsg, staffName[0] ? staffName : staffId, matchedRole, matchedFid);
    delay(2000);
  } else if (foundStaff) {
    char warnMsg[128];
    snprintf(warnMsg, sizeof(warnMsg), "MISMATCH: Scanned finger belongs to another staff (ID #%d, Role: %s), expected ID #%d",
             matchedFid, matchedRole, expectedFid);
    Serial.printf("[Fingerprint] MISMATCH: %s\n", warnMsg);
    firebaseSetTestStatus("warning", warnMsg, "", matchedRole, matchedFid);
    triggerBuzzerSingleBeep();
  } else {
    char warnMsg[128];
    snprintf(warnMsg, sizeof(warnMsg), "UNASSIGNED: Fingerprint matched ID #%d on sensor, but no staff member assigned to ID #%d",
             matchedFid, matchedFid);
    Serial.printf("[Fingerprint] UNASSIGNED: %s\n", warnMsg);
    firebaseSetTestStatus("warning", warnMsg, "", "", matchedFid);
    triggerBuzzerSingleBeep();
  }

  delay(500);
  firebaseClearTestCommand();
  ledSetFromFirebase(false, false, false, false);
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

  triggerBuzzerSingleBeep();

  Serial.printf("[Fingerprint] Staff %s role %s — completing tasks\n", staffId, role);
  firebaseCompletePendingTasks(staffId, role);
}

static bool isFingerprintCommandActive() {
  int fid;
  char sid[24];
  char sname[48];
  if (firebaseGetClearCommand()) return true;
  if (firebaseGetEnrollCommand(&fid, sid, sizeof(sid))) return true;
  if (firebaseGetTestCommand(&fid, sid, sizeof(sid), sname, sizeof(sname))) return true;
  return false;
}

void fingerprintLoop(unsigned long now) {
  bool cmdActive = false;
  if (firebaseIsReady() && now - lastEnrollPoll >= 1000) {
    lastEnrollPoll = now;
    
    // Always run buzzer test from web even if fingerprint sensor is offline/disconnected
    runBuzzerTestFromWeb();
    
    if (sensorOk) {
      cmdActive = isFingerprintCommandActive();
      runClearFromWeb();
      runEnrollFromWeb();
      runTestFromWeb();
    }
  } else if (firebaseIsReady() && sensorOk) {
    cmdActive = isFingerprintCommandActive();
  }

  if (!sensorOk) return;

  if (now - lastStaffFetch >= STAFF_CACHE_INTERVAL_MS) {
    fingerprintRefreshStaffCache();
  }

  if (!cmdActive) {
    runMatchScan();
  }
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
