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

// Online Web Dashboard Calibration & Tare Commands
bool loadCellTareOnline();
bool loadCellCalibrateOnline(float knownWeightGrams);

// Load Cell active state toggle (for starting/stopping saline measurement)
bool loadCellIsActive();
void loadCellSetActive(bool active);
void loadCellToggleActive();
bool loadCellIsCapturing();
float loadCellGetInitialWeight();
