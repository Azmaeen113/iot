#pragma once

void loadCellInitHardware();
bool loadCellHasSavedCalibration();
bool loadCellRunCalibration();
void loadCellBegin();
void loadCellLoop();
float loadCellGetGrams();
float loadCellGetGramsRaw();
long loadCellGetRaw();
long loadCellGetOffset();
