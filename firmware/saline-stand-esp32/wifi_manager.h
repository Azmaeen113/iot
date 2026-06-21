#pragma once

#include <WiFi.h>

void wifiBegin();
void wifiLoop();
bool wifiIsConnected();
bool wifiTimeSynced();
