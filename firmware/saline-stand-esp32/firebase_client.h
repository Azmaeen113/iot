#pragma once

#include <Arduino.h>

void firebaseBegin();
void firebaseLoop();
bool firebaseIsReady();
bool firebaseUpdateSaline(float grams, float percentRemaining, const char* status);
bool firebaseUpdateDeviceHeartbeat();
void firebasePollDeviceCommands();
bool firebaseHasQueuedWrites();
bool firebaseProcessNextQueuedWrite();

String firebaseGet(const String& path);
bool firebasePatch(const String& path, const String& jsonBody, bool forceSync = false);
bool firebasePost(const String& path, const String& jsonBody, bool forceSync = false);

void firebasePollEntityLEDs();
void firebaseCheckSalineAlert(float percent);
bool firebaseCreateSalineLowTask();
// Step 1: show spoken text on web live feed immediately
bool firebasePublishVoiceTranscript(const char* transcript);
// Step 2: create staff task + LEDs after AI classification
bool firebaseCreateVoiceTask(const char* entity, const char* description,
                             const char* escalationSuggested, const char* transcript,
                             const char* audioUrl = "");
void firebaseCompletePendingTasks(const char* staffId, const char* role);

// Fingerprint enroll command from web app (devices/<id>/enrollCommand)
void firebasePollEnrollCommand();
bool firebaseGetEnrollCommand(int* fingerprintId, char* staffIdOut, size_t staffIdLen);
void firebaseSetEnrollStatus(const char* status, const char* message);
void firebaseClearEnrollCommand();

// Fingerprint test/verify command from web app (devices/<id>/testCommand)
bool firebaseGetTestCommand(int* fingerprintId, char* staffIdOut, size_t staffIdLen, char* staffNameOut, size_t staffNameLen);
void firebaseSetTestStatus(const char* status, const char* message, const char* matchedStaffName = "", const char* matchedRole = "", int matchedId = 0);
void firebaseClearTestCommand();

// Fingerprint clear all command from web app (devices/<id>/clearCommand)
bool firebaseGetClearCommand();
void firebaseSetClearStatus(const char* status, const char* message);
void firebaseClearClearCommand();

// Buzzer test command from web app (devices/<id>/buzzerTestCommand)
bool firebaseGetBuzzerTestCommand();
void firebaseClearBuzzerTestCommand();

// Load cell online commands from web app
bool firebaseGetTareCommand();
void firebaseClearTareCommand();
bool firebaseGetCalibrateCommand(float* knownWeightGramsOut);
void firebaseClearCalibrateCommand();

// Load cell active state online command
bool firebaseGetSetActiveCommand(bool* valueOut);
void firebaseClearSetActiveCommand();
