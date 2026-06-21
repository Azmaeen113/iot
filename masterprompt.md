# IoT Smart Saline Stand & Bedside Table — Master Build Prompt for Cursor

> **How to use this file:** Open Cursor, create a new empty folder/workspace called `saline-stand`, open Cursor's AI chat (Composer/Agent mode, not just inline edit), paste **everything inside the big fenced block below** as a single message, and let the agent scaffold the whole repo. Keep this file open in a side tab too — the "Hardware Setup" and "Today's Checklist" sections after the prompt are for *you*, not for Cursor.

---

## ⚡ Before you paste anything — 10 minute prep

Do these in parallel while you read, so Cursor doesn't block on missing accounts:

1. **Firebase project**: go to https://console.firebase.google.com → Add project → name it `saline-stand` (or similar) → disable Google Analytics (don't need it, saves time).
2. Inside the project: **Build → Realtime Database → Create Database** → start in **test mode** (we'll lock rules down later, test mode = fastest to demo today).
3. **Build → Authentication → Get Started → Sign-in method → Email/Password → Enable.** Then **Users tab → Add user** → create one user e.g. `device@salinestand.local` / a strong password. This is the credential the ESP32 will use to log in.
4. **Project settings (gear icon) → General** → copy the **Web API Key** and the **Project ID**.
5. **Realtime Database tab** → copy the **database URL** (looks like `https://saline-stand-default-rtdb.asia-southeast1.firebasedatabase.app` or similar — note the region, it matters for the REST URL).
6. Still in Project Settings → scroll to "Your apps" → click the **Web (`</>`) icon** → register a web app (nickname `saline-web`) → copy the whole `firebaseConfig` object. You'll paste this into the web app's `.env` later.
7. Have your **WiFi SSID and password** ready (use a phone hotspot if the lab/hostel WiFi has a captive portal — captive portals are the #1 reason ESP32s fail to connect).
8. Create a free **Netlify** account at https://netlify.com and connect it to your GitHub account (you'll deploy via drag-and-drop or `netlify-cli` — both covered below).

You don't need to wait for all of this — paste the Cursor prompt now, it'll scaffold code while you do the above.

---

## 📦 What you currently have vs. what the prompt builds

You told me you have: **10kg load cell + HX711 amplifier**, **ESP32 DevKit V1**, **4 LEDs** (entity indicators), and an **R307/AS608-style fingerprint sensor**. No Raspberry Pi today, so voice input is simulated **inside the web app** (browser microphone → speech-to-text, with a typed-text fallback) instead of on a Pi. This keeps the architecture identical to your original plan — when you do get the Pi running later, you literally just point it at the same Firebase path the web app's voice simulator uses, and nothing else changes.

**Today's real architecture:**

```
┌─────────────────────────┐
│   ESP32 DevKit V1        │
│  - HX711 + Load Cell     │──┐
│  - 4x LED (entities)     │  │   WiFi (HTTPS)
│  - R307/AS608 Fingerprint│  │
└─────────────────────────┘  │
                              ▼
                    ┌──────────────────┐
                    │ Firebase          │
                    │ - Realtime DB     │◄────── Web App reads/writes
                    │ - Authentication  │         (Netlify-hosted)
                    └──────────────────┘
                              ▲
                              │ Browser mic → Web Speech API
                    ┌──────────────────┐
                    │ Patient's browser │
                    │ (voice/text input)│
                    └──────────────────┘
```

---

## 🧠 THE CURSOR PROMPT — paste everything between the lines below as ONE message

```
You are helping me build a complete, working prototype of an IoT Smart Saline Stand & Bedside Table system for my university Embedded Systems & IoT lab project. I need this finished and demoable TODAY, so prioritize working end-to-end functionality over polish in the firmware, but the WEB APP must look modern, polished, and professional. Build everything in this single workspace, organized into clean subfolders. Do not ask me to confirm trivial steps — make reasonable decisions and keep moving, but call out clearly in your final summary anything I MUST do manually (Firebase console actions, uploading firmware, wiring).

============================================================
PROJECT CONTEXT
============================================================
This is a hospital saline-stand monitoring and staff-accountability system. Each bed has a "saline stand" device with:
- A load cell (weight sensor) under the saline bottle, read via an HX711 24-bit ADC
- 4 LEDs representing 4 task entities: Doctor, Nurse, Utility, Food — each LED turns on when a task is created for that entity, and turns off when ALL tasks for that entity at that bed are completed
- A fingerprint sensor (R307/AS608 family) for staff authentication — a staff member scans their finger to mark a task "done", which also logs the response time (task created → task completed) to that staff member's profile for accountability tracking

The microcontroller is an ESP32 DevKit V1. It connects to WiFi and talks directly to Firebase Realtime Database — no separate hub or MQTT broker, ESP32 writes/reads Firebase directly over HTTPS.

There is NO Raspberry Pi available today. In the original design, a Pi would capture patient voice requests, transcribe them locally, classify them into one of the 4 entities, and create a task. Since we don't have the Pi today, SIMULATE this entirely in the web app: a microphone button using the Web Speech API (SpeechRecognition) for speech-to-text, with a plain text input fallback, and a simple keyword/rule-based classifier (or a small set of LLM-free heuristics) that maps the transcribed request to one of the 4 entities and generates a clean task description. Structure this as an isolated module/function (e.g. `classifyVoiceRequest(text)`) so that later, swapping in a real Raspberry Pi (writing to the same Firebase path) requires zero changes elsewhere.

IMPORTANT BUSINESS RULE: Patient voice requests can NEVER directly create a task for "Doctor". If the classifier detects a doctor-level need, it must create the task under "Nurse" with a flag like `escalationSuggested: "doctor"` so the nurse sees a hint to escalate. Only a nurse/manager action in the dashboard can actually create or reassign a task to a Doctor.

============================================================
REPO STRUCTURE TO CREATE
============================================================
/firmware/saline-stand-esp32/   → Arduino/PlatformIO project for the ESP32 (I'll open this in Arduino IDE or PlatformIO — give me both options but default to Arduino IDE .ino since it's faster to get running today)
/webapp/                         → React + Vite + TypeScript + TailwindCSS web application
/docs/                           → README with setup steps, wiring diagrams described in text/ASCII, Firebase schema, and a TESTING_CHECKLIST.md
/firebase/                       → firebase.json, database.rules.json (security rules), and a seed script (Node.js) to populate demo data (sample beds, patients, staff with fingerprint IDs, etc.) so the dashboard isn't empty on first run

============================================================
FIREBASE REALTIME DATABASE SCHEMA — use exactly this structure
============================================================
{
  "beds": {
    "<bedId>": {
      "bedNumber": "string, e.g. 'A-101'",
      "roomId": "string, e.g. 'ROOM-A1'",
      "patient": {
        "name": "string",
        "diseaseType": "string",
        "prescription": "string",
        "admittedAt": "ISO timestamp"
      },
      "saline": {
        "status": "active | low | empty | none",
        "currentWeightGrams": number,
        "initialWeightGrams": number,
        "percentRemaining": number,
        "lastUpdated": "ISO timestamp"
      },
      "entityLEDs": {
        "doctor": boolean,
        "nurse": boolean,
        "utility": boolean,
        "food": boolean
      }
    }
  },
  "tasks": {
    "<taskId>": {
      "bedId": "string, FK to beds",
      "entity": "doctor | nurse | utility | food",
      "description": "string",
      "source": "voice | manual | saline-alert | nurse-escalation",
      "escalationSuggested": "doctor | null",
      "status": "pending | done",
      "createdAt": "ISO timestamp",
      "completedAt": "ISO timestamp | null",
      "completedByStaffId": "string | null",
      "responseTimeSeconds": "number | null"
    }
  },
  "staff": {
    "<staffId>": {
      "name": "string",
      "role": "doctor | nurse | utility | food",
      "specialty": "string | null  (for doctors, e.g. Cardiology)",
      "fingerprintId": "number (matches the numeric ID enrolled on the R307 sensor)",
      "stats": {
        "tasksCompleted": number,
        "avgResponseTimeSeconds": number,
        "totalResponseTimeSeconds": number
      }
    }
  },
  "devices": {
    "<deviceId>": {
      "bedId": "string, FK to beds",
      "lastSeen": "ISO timestamp",
      "wifiConnected": boolean,
      "firmwareVersion": "string"
    }
  }
}

Use Firebase Auth (email/password, one shared service account for the ESP32 device — I'll create this manually in the Firebase console) for the ESP32's write access, and Firebase Auth (anonymous or simple email/password per staff member — anonymous is fine for today's demo) for the web app.

============================================================
PART 1 — ESP32 FIRMWARE
============================================================
Build an Arduino (.ino) sketch, well-commented, split into logical files using Arduino's multi-tab convention (main .ino + separate .h/.cpp for wifi_manager, firebase_client, load_cell, fingerprint_handler, led_controller) so it's not one giant unreadable file, but still opens cleanly in Arduino IDE as one sketch folder.

Hardware and pin plan (use these exact pins, chosen to avoid ESP32 boot-strapping pin conflicts and ADC2/WiFi conflicts):
- HX711 DOUT → GPIO 4
- HX711 SCK  → GPIO 2
- LED Doctor → GPIO 27
- LED Nurse  → GPIO 26
- LED Utility→ GPIO 25
- LED Food   → GPIO 33
- Fingerprint sensor RX (sensor TX → ESP32 RX) → GPIO 16 (UART2 RX)
- Fingerprint sensor TX (sensor RX → ESP32 TX) → GPIO 17 (UART2 TX)
- Fingerprint sensor VCC → 5V (VIN) pin on ESP32 DevKit (NOT 3.3V — these sensors need more current than the 3.3V regulator comfortably supplies)
- Fingerprint sensor GND → GND
- HX711 VCC → 3.3V (or 5V, both work, but stay consistent — use 3.3V since the ESP32's ADC reads are more stable when peripherals share its own 3.3V rail rather than a separate 5V source with different ground noise)
- HX711 GND → GND
- All 4 LEDs: long leg (anode) → GPIO through a 220Ω resistor in series, short leg (cathode) → GND

Libraries to use (specify these EXACT names so I install the right ones from Library Manager):
- "HX711" by Bogdan Necula (for load cell reading)
- "Adafruit Fingerprint Sensor Library" by Adafruit (for the R307/AS608)
- "FirebaseClient" by Mobizt (the CURRENT actively-maintained async library — NOT the old deprecated "Firebase ESP32 Client" / "Firebase-ESP-Client" library, which is end-of-life). If FirebaseClient proves too complex to get authenticating quickly, ALSO write a fallback version using plain HTTPClient + WiFiClientSecure hitting the Firebase REST API directly (https://<DATABASE_URL>/path.json?auth=<ID_TOKEN>) — give me both as separate sketches (`main_firebaseclient.ino` and `main_rest_fallback.ino`) so if one doesn't compile cleanly in the time I have, I switch to the other instantly. Clearly document the tradeoffs of each at the top of both files.
- "ArduinoJson" by Benoit Blanchon (v7+) for building/parsing JSON payloads

Firmware behavior:
1. On boot: connect WiFi (hardcoded credentials in a `secrets.h` file that you create as a TEMPLATE called `secrets.h.example` — I will copy it to `secrets.h` and fill in real values, and you must add `secrets.h` to a `.gitignore` so I never accidentally commit credentials), then authenticate to Firebase using email/password sign-in to get an ID token, then write `devices/<deviceId>/wifiConnected = true` and `lastSeen`.
2. Tare/calibrate the load cell: on first boot only (or via a long-press calibration mode using one of the LED's GPIO temporarily repurposed as a button if needed — or simplest: a `#define CALIBRATION_MODE true/false` flag at the top of the file that when true runs a serial-monitor-guided calibration routine that prints raw readings as I place known weights, and I manually copy the resulting `calibrationFactor` constant into the firmware before the real run). Explain this clearly in comments since I need to do this physically with a real saline bag or known weight before today's demo.
3. Main loop (non-blocking, use `millis()` timing, never `delay()` longer than a few ms anywhere in loop):
   - Every 2 seconds: read the HX711, convert raw reading to grams using the calibration factor, compute `percentRemaining = currentWeightGrams / initialWeightGrams * 100`. Write `beds/<bedId>/saline/currentWeightGrams` and `percentRemaining` and `lastUpdated` to Firebase.
   - If `percentRemaining` crosses below 5%: set `beds/<bedId>/saline/status = "low"`, create a new task under `/tasks` with `entity: "nurse"`, `source: "saline-alert"`, `description: "Saline running low — please check bed <bedNumber>"`, turn on the Nurse LED (GPIO 26), and only re-trigger once per low event (use a state flag so it doesn't spam create duplicate tasks every 2 seconds while still low — only fire once on the transition from normal→low).
   - If `percentRemaining` recovers above ~15% (new bag attached) reset the state flag and set status back to `"active"`.
   - Continuously poll for fingerprint scans (non-blocking check using `getImage()` return code, don't block waiting for a finger). When a valid fingerprint match is found, look up which `entity` that staff member belongs to (the ESP32 will need a small in-memory map of `fingerprintId → entity`, OR simpler for today: just read the relevant staff record from Firebase by querying `staff` where `fingerprintId` matches — give me the simpler approach: fetch the whole `/staff` node into memory periodically (every 60s) and cache it as a local array, since the dataset is tiny). Find any task(s) under `/tasks` matching that bed and that entity with `status: "pending"`, mark them `"done"`, compute `responseTimeSeconds`, update that staff member's `stats`, and turn off that entity's LED ONLY if no other pending tasks remain for that entity at that bed.
   - Poll `beds/<bedId>/entityLEDs` from Firebase every ~3 seconds (or better — explain Firebase Streaming/listen-based updates if FirebaseClient's async library supports it easily, since polling is wasteful, but fall back to polling for reliability if streaming proves fragile under today's time pressure) and physically drive the 4 LED GPIOs to match. This LED state is the source of truth that the web app ALSO writes to (e.g. when a manual task is created from the dashboard, or when voice-simulated tasks land), so the ESP32 must reflect Firebase state, not just its own local logic.
   - Print clear, labeled debug info to Serial (115200 baud) at every step so I can watch it work over USB during the demo and troubleshoot live: WiFi status, weight readings, fingerprint scan results, every Firebase read/write attempt and its success/failure.
4. Add a watchdog-style WiFi reconnect: if WiFi drops, retry every 5 seconds without ever calling `delay()` for the whole 5 seconds (use a millis()-based timer) and without crashing or hanging the rest of the loop.
5. Give the device a hardcoded `DEVICE_ID` and `BED_ID` constant (e.g. "ESP32-BED-A101") near the top in a clearly marked CONFIG section — this is the #1 thing I'll need to change if I ever add a second stand.

Also create a short `docs/FIRMWARE_SETUP.md` that walks through, in order: installing ESP32 board support in Arduino IDE (board manager URL, exact board name to select from the boards list), installing each library by exact name from Library Manager, filling in secrets.h, the calibration procedure with a known weight, flashing, and what each LED/serial output means.

============================================================
PART 2 — WEB APPLICATION
============================================================
Stack: React 18 + Vite + TypeScript + TailwindCSS + Firebase JS SDK v10+ (modular SDK, NOT the old namespaced/compat SDK) + react-router-dom for routing + recharts for the staff performance charts.

Design direction (this is the part that MUST look premium, not a generic bootstrap dashboard):
- Clean, modern medical-tech aesthetic: think calm clinical confidence, not playful or cartoonish. Avoid generic "admin dashboard template" look.
- Color system: a cool, trustworthy primary (deep clinical blue or teal), a clear danger/alert red reserved ONLY for saline-low/empty states and overdue tasks, a success green reserved only for "completed/active/normal" states, and a generous neutral gray scale for everything else so the alert colors actually pop when they matter.
- Typography: a clean modern sans-serif (Inter or similar via Google Fonts or self-hosted), strong type hierarchy, generous whitespace, no clutter.
- Fully responsive: must work beautifully on a phone (nurse checking on the move), a tablet (mounted at nurse station), and a desktop (admin/manager view). Use a mobile-first Tailwind approach with proper breakpoints — test your own layout logic mentally for 375px, 768px, and 1440px widths.
- Subtle, purposeful motion only: smooth transitions when a bed status changes color, a gentle pulse/glow animation on cards that have an active "low saline" or "pending urgent task" alert so it's impossible to miss, NOTHING gratuitously animated.
- No fake/placeholder Lorem Ipsum anywhere visible — use the seeded demo data so screens always look real and populated.

Pages/screens to build:
1. **Login / Role select** — simple, clean. For today's demo, support a fast "Continue as Nurse / Doctor / Utility / Food / Admin" demo-mode selector (using Firebase anonymous auth under the hood, storing the chosen role+name in local app state) so I don't need to set up real per-staff accounts for every demo run — but architect the auth context so swapping to real per-staff login later is a small change, not a rewrite.
2. **Hospital Overview Dashboard** (default landing page after login) — a grid of ROOM cards, each room card shows all its beds as compact sub-cards with: bed number, patient name, a colored status indicator (green=normal, amber/yellow=saline under 15%, red/pulsing=saline under 5% or empty), and small dot indicators for any active entity LEDs (e.g. a small nurse icon lit up if a nurse task is pending for that bed). Clicking a room expands/navigates to a detailed Room View.
3. **Room View** — shows each bed in that room in more detail: full patient profile (name, disease, prescription, admitted date), a live saline gauge (radial/circular progress style, NOT a boring horizontal bar — make it feel like a real medical device readout) showing percentRemaining with the live weight in grams underneath, and the 4 entity status chips (Doctor/Nurse/Utility/Food) each showing lit/unlit plus a small badge with count of pending tasks if >0. Include the simulated voice-request widget here (microphone button + text fallback input) scoped to that bed, since in real life the patient would speak FROM that bed.
4. **Entity Dashboards** (4 separate views or 4 tabs in one view: Doctor / Nurse / Utility / Food) — each shows a real-time list of all pending tasks across ALL beds for that entity, sorted oldest-first (so the most overdue task is always at the top, with a live-updating "waiting Xm Ys" timer per task), each task card shows bed number, room, patient name, task description, source (voice/manual/saline-alert), and for doctor tasks, prominently shows if it came from a nurse escalation plus the linked patient's prescription/profile. Include a "manually create task" button here for managers/nurses to add ad-hoc tasks and assign them to a specific bed+entity (this is how a Nurse manually escalates to a Doctor, per the business rule above).
5. **Staff Accountability / Performance Dashboard** (admin-focused view) — a table of all staff members with columns: name, role, tasks completed, average response time, and a small trend sparkline or bar chart (recharts) comparing staff within the same role (e.g. all nurses) so management can see the "one nurse did 60 tasks, another did 10" pattern called out in the project brief. Make this feel analytical and clean, like a real ops dashboard, not a toy.
6. A persistent, unobtrusive **connection status indicator** somewhere in the global layout (e.g. small dot in the header) showing whether the ESP32 device(s) are online (`devices/<id>/lastSeen` within the last ~30s = online) — this single detail will look very impressive in a live demo because it visibly proves the hardware and the web app are the same live system.

Voice simulation widget specifics:
- Use the browser's built-in `SpeechRecognition` / `webkitSpeechRecognition` API for speech-to-text (no external API key needed, works great in Chrome — mention in a code comment that Safari/Firefox support is limited, and the text-input fallback exists for that reason).
- After transcription (or typed text), run it through a `classifyVoiceRequest(text: string)` function in its own `src/lib/voiceClassifier.ts` file. Implement it as clear keyword/rule-based matching (e.g. words like "doctor", "pain", "emergency", "can't breathe" → doctor-level urgency but ROUTE TO NURSE per the business rule with `escalationSuggested: "doctor"`; words like "bedsheet", "clean", "water", "food", "hungry", "meal" → utility or food; default/unclear → nurse). Document clearly in a comment block at the top of this file that this is a placeholder for what would be an on-device ML model running on a Raspberry Pi in the full version, and structure the function signature so a future real classifier is a drop-in replacement.
- Show the patient a friendly confirmation after classification: "Got it — I've notified the [Nurse/Utility/Food] team" — never expose the raw entity-routing logic or the word "escalation" to the patient-facing voice widget; that language is for staff dashboards only.

Firebase integration specifics:
- Use `onValue` (real-time listeners), not one-time `get()` calls, for anything shown live on a dashboard, so updates from the ESP32 appear instantly without refresh.
- Centralize all Firebase read/write logic into a `src/lib/firebase.ts` (init) and `src/hooks/` (custom hooks like `useBeds()`, `useTasks(entity)`, `useStaff()`) — no raw Firebase calls scattered through components.
- Use environment variables (`.env`, with `.env.example` committed and `.env` gitignored) for all Firebase config values — never hardcode the API key/project ID directly in source files even though Firebase web config isn't a deep secret, do it properly for good practice and so the repo is safe to make public later.

============================================================
PART 3 — FIREBASE SECURITY RULES
============================================================
Write `firebase/database.rules.json` with REASONABLE rules for a graded student project (not production-hospital-grade, but not wide open either): require `auth != null` for all reads and writes, allow any authenticated user (including the ESP32's device account and anonymous web sessions) to read everything, but restrict writes to `staff/*/stats` so only... (keep this simple — for today's demo it's fine if any authenticated client can write most things; just don't leave the database in fully public test-mode rules by the time we're done). Add a comment block at the top of the file explaining what's intentionally relaxed for demo purposes and what a production version would tighten.

============================================================
PART 4 — SEED DATA SCRIPT
============================================================
Write a Node.js script `firebase/seed.js` (using firebase-admin SDK) that I can run once with `node seed.js` (after I drop in a Firebase service account JSON key, which you should reference via an env var path and explain how to download it from Firebase Console → Project Settings → Service Accounts → Generate new private key) to populate: 2 rooms, 4-6 beds total (one of them matching the BED_ID hardcoded in the firmware, e.g. "ESP32-BED-A101", so the real hardware and the demo data line up), realistic patient profiles, 4-6 staff members across the 4 roles with fake fingerprintId numbers (1,2,3,4...) that I will then re-enroll to match real fingerprint IDs on the actual sensor, and a handful of sample tasks in various states (some pending, some done with realistic response times) so the Staff Accountability dashboard has something meaningful to chart immediately.

============================================================
PART 5 — DEPLOYMENT
============================================================
- Add a `netlify.toml` configured correctly for a Vite + React SPA (correct build command, publish directory `dist`, and the SPA redirect rule `/* → /index.html` with status 200 so client-side routing doesn't 404 on refresh).
- Write a short `docs/DEPLOY.md`: how to deploy via Netlify CLI (`npm install -g netlify-cli`, `netlify deploy --prod`) AND how to do it via Netlify's drag-and-drop dashboard UI as a fallback if CLI auth is annoying under time pressure, plus how to set the Firebase env vars inside Netlify's site settings (Site configuration → Environment variables) since `.env` won't be committed to git.

============================================================
PART 6 — DOCUMENTATION
============================================================
Write `docs/README.md` as the main project overview (architecture diagram in ASCII/markdown, tech stack, how the pieces connect) and `docs/TESTING_CHECKLIST.md` as a literal step-by-step runbook for TODAY: power on ESP32 → check serial monitor shows WiFi+Firebase connected → open web app → confirm bed card appears and connection indicator shows online → place a known weight on the load cell and confirm the gauge updates live → manually create a task from the Nurse dashboard and confirm the corresponding LED physically lights up on the hardware → scan an enrolled fingerprint and confirm the task marks done and the LED turns off → try the voice widget and confirm a task appears in the right entity dashboard → trigger a low-saline state (remove weight) and confirm the alert path end-to-end. This checklist is what I'll actually follow during the live demo/grading, so make it precise and exhaustive.

============================================================
GENERAL INSTRUCTIONS
============================================================
- Prioritize getting a genuinely working vertical slice over exhaustive edge-case handling — this is a lab demo today, not production software, but the CODE QUALITY and STRUCTURE should still look like competent, intentional engineering (clear naming, no dead code, comments where non-obvious decisions were made) since this will likely be reviewed/graded.
- Write a final summary at the end listing EXACTLY what manual steps remain for me: Firebase console setup I haven't automated, hardware wiring, fingerprint enrollment, calibration, and deployment — formatted as a checklist.
- If you hit a genuine ambiguity that meaningfully changes architecture, make the most pragmatic choice for "finish working today" and note the decision in your summary rather than stopping to ask me.
```

---

## 🔌 Hardware Setup — do this physically alongside Cursor's build

### Wiring summary (matches the pin plan in the prompt above)

| Component | Pin on component | Connects to ESP32 |
|---|---|---|
| HX711 | VCC | 3.3V |
| HX711 | GND | GND |
| HX711 | DT (DOUT) | GPIO 4 |
| HX711 | SCK | GPIO 2 |
| Load cell | Red, Black, White, Green | Into HX711's E+, E-, A-, A+ (check silkscreen on your specific HX711 board — color order varies by supplier, the board labels are the source of truth) |
| LED — Doctor | Anode (long leg) via 220Ω resistor | GPIO 27 |
| LED — Nurse | Anode (long leg) via 220Ω resistor | GPIO 26 |
| LED — Utility | Anode (long leg) via 220Ω resistor | GPIO 25 |
| LED — Food | Anode (long leg) via 220Ω resistor | GPIO 33 |
| All LEDs | Cathode (short leg) | GND (common ground rail) |
| Fingerprint sensor | VCC (red) | 5V / VIN pin on ESP32 |
| Fingerprint sensor | GND (black) | GND |
| Fingerprint sensor | TX (green, sensor's TX) | ESP32 GPIO 16 (RX2) |
| Fingerprint sensor | RX (white, sensor's RX) | ESP32 GPIO 17 (TX2) |

**Common rookie mistakes to avoid:**
- Fingerprint sensor TX→RX, RX→TX is **crossed**, not straight-through. If "fingerprint sensor not found" appears in Serial, swap these two wires first.
- Powering the fingerprint sensor from 3.3V often causes intermittent "not responding" — use 5V/VIN.
- All grounds (HX711, LEDs, fingerprint sensor, ESP32) must share a **common ground** — if you're using a breadboard, run one ground rail and tie everything to it.
- Load cell wiring polarity matters for getting a positive number when weight is added — if your reading goes negative when you add weight, swap A+ and A- on the HX711.

### Calibration procedure (do this for real, with a real object of known weight — a 500ml water bottle ≈ 500g works well as a stand-in for a saline bag)

1. Flash the firmware with `CALIBRATION_MODE` set to true (Cursor's generated firmware will have clear instructions in comments).
2. Open Serial Monitor at 115200 baud.
3. With nothing on the load cell, note the "raw zero" reading.
4. Place your known weight, note the new raw reading.
5. `calibrationFactor = (rawWithWeight - rawZero) / knownWeightInGrams`
6. Paste that number into the firmware's `CALIBRATION_FACTOR` constant, set `CALIBRATION_MODE` to false, reflash.

### Fingerprint enrollment

The Adafruit Fingerprint library ships an `Enroll` example sketch. Run it once per staff member you want to demo, assign each person a sequential numeric ID (1, 2, 3...), and make sure those same numbers match the `fingerprintId` field you put in `firebase/seed.js` for each staff member. Re-flash your real firmware after enrollling — enrollment and normal operation can't run from the same sketch upload.

---

## ✅ Today's execution order (suggested)

1. Paste the big prompt into Cursor now — let it scaffold everything while you do hardware.
2. Set up Firebase project + Auth + Realtime DB (the 10-minute prep at the top of this doc).
3. Wire the hardware per the table above.
4. Fill in `secrets.h` and `.env` with your real Firebase values.
5. Run the calibration procedure with a real weight.
6. Flash the real firmware, confirm Serial Monitor shows WiFi + Firebase connected and live weight readings.
7. Run `node seed.js` to populate demo data.
8. `npm run dev` the web app locally first — confirm the bed card, live saline gauge, and connection indicator all work against your real hardware before deploying.
9. Enroll 2-3 fingerprints, confirm fingerprint → task-done → LED-off works physically.
10. Deploy to Netlify (`netlify deploy --prod` or drag-and-drop the `dist` folder), set env vars in Netlify dashboard.
11. Walk through `docs/TESTING_CHECKLIST.md` end-to-end once before your actual demo time.

Good luck — this is a genuinely solid, demo-worthy project scope. The live ESP32 ↔ Firebase ↔ web app connection (especially that online/offline device indicator) is the kind of detail that makes graders sit up, so don't skip wiring that one in even under time pressure.