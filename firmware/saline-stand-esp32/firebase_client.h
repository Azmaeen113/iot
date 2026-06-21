#pragma once

#include <Arduino.h>

void firebaseBegin();
void firebaseLoop();
bool firebaseIsReady();
bool firebaseUpdateSaline(float grams, float percentRemaining, const char* status);
bool firebaseUpdateDeviceHeartbeat();
