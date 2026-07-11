#pragma once

#include <Arduino.h>

void firebaseBegin();
void firebaseLoop();
bool firebaseIsReady();
bool firebaseUpdateSaline(float grams, float percentRemaining, const char* status);
bool firebaseUpdateDeviceHeartbeat();

String firebaseGet(const String& path);
bool firebasePatch(const String& path, const String& jsonBody);
bool firebasePost(const String& path, const String& jsonBody);

void firebasePollEntityLEDs();
void firebaseCheckSalineAlert(float percent);
bool firebaseCreateSalineLowTask();
// Step 1: show spoken text on web live feed immediately
bool firebasePublishVoiceTranscript(const char* transcript);
// Step 2: create staff task + LEDs after AI classification
bool firebaseCreateVoiceTask(const char* entity, const char* description,
                             const char* escalationSuggested, const char* transcript);
void firebaseCompletePendingTasks(const char* staffId, const char* role);

// Fingerprint enroll command from web app (devices/<id>/enrollCommand)
void firebasePollEnrollCommand();
bool firebaseGetEnrollCommand(int* fingerprintId, char* staffIdOut, size_t staffIdLen);
void firebaseSetEnrollStatus(const char* status, const char* message);
void firebaseClearEnrollCommand();
