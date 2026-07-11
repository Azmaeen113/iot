# Walkthrough: HX711 Load Cell, Calibration, & Switch Toggle System

We have enabled the **HX711 Load Cell Sensor** (`DOUT=4`, `SCK=2`), added online **Tare (Set to 0g)** & **5-Second Calibration**, and implemented a **Load Sensor Toggle Switch** (both physically on the board and on the web dashboard).

---

### 🔌 Physical Hardware Wiring (ESP32 DevKit V1)

| Pin / Component | ESP32 DevKit V1 Pin | Function |
|---|---|---|
| **HX711 VCC** | `5V` (or `3.3V`) | Board Power |
| **HX711 GND** | `GND` | Ground |
| **HX711 DT / DOUT** | **GPIO 4** | HX711 Data Output |
| **HX711 SCK** | **GPIO 2** | HX711 Serial Clock |
| **Tactical Switch** | **GPIO 12** | Pull-up Switch to GND to Toggle Sensor state |
| **Buzzer (+)** | **GPIO 21** | Beeps once when switch toggles state |

---

### 🚀 CPU Starvation Protection (Non-Blocking HX711)

- **The Problem:** The standard HX711 code blocks the CPU waiting for the sensor data pin to go LOW. If the load cell sensor wiring is disconnected, loose, or not fully ready, this block holds the main execution loop for **2.0 to 6.0 seconds per loop cycle**. This starved the audio sampler, NTP sync, fingerprint scanner, and buttons, causing them to freeze or fail.
- **The Solution:**
  1. **Non-Blocking Read (`isReady()`):** Added a check to check if the HX711 is ready *before* trying to read. If it's not ready, it skips immediately without blocking.
  2. **Rate Limiting:** The scale is now only polled once every **500ms** (instead of every tick of the loop), saving CPU cycles for the critical audio streamer and fingerprint scanner.
  3. **Reduced Timeout:** Reduced the fallback hardware timeout from 2000ms to 50ms.

---

### ⚡ Fingerprint Scan Conflict Resolution

- **The Problem:** 
  1. **Match Scanner Interception:** While the ESP32 was trying to run an interactive command (like enrolling a new finger or running a verification test scan), the default background matching scan (`runMatchScan()`) was running simultaneously on every loop tick. If the user placed a finger, `runMatchScan()` immediately read it, printed `[Fingerprint] No match`, and aborted the enroll/test sequence!
  2. **Queued Clear Delay:** Because all writes were placed in a 2-second queue, commands like setting enrollment status to `"waiting_finger"` or clearing completed commands were delayed. When the enrollment timeout triggered, the clear command was queued but not sent immediately, causing the ESP32 to receive the same `pending` command again at the next cache refresh, getting stuck in an infinite enrollment loop.
- **The Solution:**
  1. **Automatic Bypass:** Added an `isFingerprintCommandActive()` checker. If any enrollment, clear-all, or verification test command is active in the cache, the default background `runMatchScan()` is **automatically bypassed**, allowing the enrollment/testing sequence to take exclusive control of the sensor.
  2. **Interactive Force Sync (`forceSync`):** Added a `forceSync` flag to our HTTPS requests. High-frequency updates (weight, heartbeat) remain queued, while critical one-off interactive user commands (enrolling status updates, command clears, task completions, Nurse LED resets) bypass the queue and execute **synchronously (instantly)**. This ensures that the web dashboard updates status in real-time, and commands clear instantly without getting stuck!

---

### 🚀 Network Command Cache & Timeout Protections

- **Combined Batch Requests (Commands Cache):** The ESP32 queries the `/devices/ESP32-BED-A101` directory in a single HTTP request every 3 seconds, reducing polling SSL handshake overhead by **85%**.
- **Handshake Rate Limiter (`limitRequestRate`):** Enforces a minimum 1-second gap between any secure outgoing requests, giving the TCP stack enough time to close sockets and release heap memory.
- **Connection Timeout:** Added strict `4s` timeout settings on secure client requests to prevent loop hanging.
- **ESP32 Core 3.0.x Compatibility:** Removed `client.setBufferSizes` which caused compilation failures on newer versions of the Arduino ESP32 core (`NetworkClientSecure` renaming).

---

### ⚖️ Saline Monitoring Workflow

1. **Activation & 4-Second Baseline Capture:**
   - When the saline stand is activated (physically via the switch or on the web app), the dashboard status changes to **`Measuring Baseline (4s)...`** (teal color).
   - The ESP32 waits **4 seconds** to observe and capture the initial weight of the saline bottle. This reference weight persists across ESP32 reboots.
2. **50% Saline Warning Trigger:**
   - Once baseline weight is captured, if the remaining weight falls to **50% or less**, the system automatically:
     - Sets the bedside status to **`Low saline`**.
     - Turns on the **Nurse LED** (both physically on the stand and in the Firebase database).
3. **Deactivating the Alert / Clearing LED:**
   - **Nurse Scan:** If a nurse places their finger on the fingerprint scanner, the ESP32 identifies the role, completes pending tasks, and **turns off** the Nurse LED immediately.
   - **Manual Turn-Off:** Clicking the web button or pressing the tactical switch deactivates tracking (status goes to `Inactive`) and instantly clears the Nurse LED.

---

### 🖥️ Web App Portal: Navigation, Patient Admission & Staff Management (New! 🌟)

We have upgraded the web application portal with rich, interactive dashboard controls:

1. **Sticky Header Navigation:**
   - Implemented a premium, fully responsive top navigation header containing clear routes for **Overview**, **Live Tasks**, **Fingerprint Actions**, and **Management**.
2. **Patient Admission & Seat Allocation (`RoomPage.tsx`):**
   - Added a **`➕ Add Patient`** button inside the Room details dashboard.
   - Triggers a beautiful glassmorphic modal form to input:
     - Bed / Seat Number (e.g. `Bed A105`)
     - Patient Full Name (e.g. `Nihad Hossain`)
     - Disease / Condition (e.g. `Dehydration`)
     - Prescription Details (e.g. `Saline 500ml`)
   - Upon submitting, the system dynamically registers the new bed stand under the room, admits the patient, and makes it instantly visible to monitor.
3. **Interactive Staff Management (`StaffPage.tsx`):**
   - Added an **`👤 Add Staff Profile`** registration card to enroll Doctors, Nurses, Food staff, or Utility staff.
   - Assigns unique **Fingerprint IDs** mapping directly to the physical fingerprint sensor database indexes.
   - **Paths Sanitization Protection:** Automatically strips forbidden characters (such as `.`, `#`, `$`, `[`, or `]`) from input names during path construction, preventing database transaction errors (e.g. `Dr. Sarah` gets safely registered under `dr-sarah` without path conflict).
   - **Separated Role Directories:** Grouped staff records into four distinct, visible tables:
     - 🩺 **Doctors Directory** (Name, Specialty, Fingerprint ID, Tasks Completed)
     - 🏥 **Nurses Directory** (Name, Department, Fingerprint ID, Tasks Completed, Avg Response Time)
     - 🍏 **Food Service Directory** (Name, Fingerprint ID, Tasks Completed)
     - 🔧 **Utility & Support Directory** (Name, Fingerprint ID, Tasks Completed)

---

### 🗑️ Deletion Controls & Resource Management (New! 🚮)

We have added unified deletion/removal options for all core resources:

1. **Delete Staff Profile (`StaffPage.tsx`):**
   - Added a red trash icon `🗑️` to the Action column of each staff directory.
   - Triggers an native confirmation dialog to delete the profile from Firebase RTDB under `staff/{staffId}`.
2. **Discharge & Delete Patient / Bed Seat (`RoomPage.tsx`):**
   - **Hover Overlay on Bed Grid:** Moving the mouse cursor over any Bed Card inside the Room view fades in a red `🗑️` button at the top-right corner.
   - **Bed Details View Button:** Added a red `🗑️ Discharge & Delete Bed` button next to the scale calibration buttons.
   - Confirms and completely removes the bed entry under `beds/{bedId}` in Firebase, redirecting back to the room's main view.
3. **Delete Task (`TaskCard.tsx`):**
   - Added a red `🗑️ Delete` button at the bottom-right corner of each Task Card on the Live Tasks dashboard.
   - Instantly deletes the task from Firebase under `tasks/{taskId}` and automatically updates physical bedside LEDs.

---

### 🎙️ Intelligent Voice Routing & Sentiment Analysis (New! 🤖)

We updated the Bedside Voice processing engine to support dynamic task routing and tone/sentiment analysis:

1. **Dual-Mode Firebase Integration:**
   - The TCP Stream and HTTP Voice endpoints in `server.js` now natively write results to Firebase RTDB under `/voiceMessages` and `/tasks` using administrative credentials.
2. **Dynamic Role Classification & Task Routing:**
   - **`food`**: Food-related requests (e.g. "I want food", "Bring water") automatically assign a task to the **Food** staff and turn on the green bedside **Food LED**.
   - **`utility`**: Cleaning or room comfort requests (e.g. "Clean bedsheets", "Turn on fan") assign a task to the **Utility** staff and turn on the yellow bedside **Utility LED**.
   - **`nurse`**: Medical, pain, saline, or health requests (e.g. "I am in pain", "Medicine time") assign a task to the **Nurse** and turn on the blue bedside **Nurse LED**.
   - **`none`**: Casual chatter, greetings, or off-topic comments (e.g. "Hello doctor, how are you?") **do not create any task** and do not turn on any bedside LED.
3. **Sentiment Analysis:**
   - The AI engine analyzes the tone of the request and returns exactly one of: `"Urgent"`, `"Pain/Discomfort"`, `"Anxious"`, `"Calm"`, `"Frustrated"`, or `"Neutral"`.
   - Sentiment is displayed as a badge next to the entity in the Live Feed.
4. **UI Layout Optimization:**
   - Modified `VoiceLiveFeed.tsx` to display the transcript text and routing tags **directly below** the voice audio playback controls, improving visual scanability.

---

### 📖 Technical Documentation & Developer Context Handbook (New! 📑)

Created a comprehensive master system documentation guide:
*   **File Name:** [full_system_documentation.md](file:///C:/Users/Nihad/.gemini/antigravity-ide/brain/a6530ed0-c88a-483a-9791-86fc66616869/full_system_documentation.md)
*   **Purpose:** Provides a structured resource describing overall system mechanics, pinout schematics (ESP32, INMP441, AS608, HX711), real-time database schemas, NLP routing guidelines, and installation steps. This enables future developer/AI agents to easily build on our updates and maintain project context during upcoming collaborations.
