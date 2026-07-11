#pragma once

void ledBegin();
void ledLoop(unsigned long now);
void ledSetLocal(const char* entity, bool on);
void ledSetFromFirebase(bool doctor, bool nurse, bool utility, bool food);
