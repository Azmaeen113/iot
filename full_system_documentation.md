# 🏥 Smart Saline Stand & Bedside Assistant — End-to-End System Handbook

This document provides a comprehensive technical overview of the **Smart Saline Stand & Bedside Assistant** project. It serves as a master context document for developers, collaborators, and AI coding assistants for subsequent feature expansion, hardware integration, and deployment.

---

## 1. System Architecture Overview

The system is a fully integrated IoT healthcare solution composed of three core parts:
1. **ESP32 IoT Firmware:** Controls bedside hardware sensors (weight sensor, digital microphone, fingerprint scanner, alerts LEDs, and buzzers) and communicates with Firebase and the voice backend.
2. **Web Dashboard (React + TypeScript + Vite):** Hospital management dashboard for nursing stations. Features live saline monitoring, room management, patient enrollment, staff profiles, and a task management system.
3. **Voice AI Server (Node.js + Express + TCP Socket):** Handles incoming live audio streams, processes Speech-to-Text (OpenAI Whisper), performs entity routing & sentiment analysis (GPT-4o-mini), and writes tasks directly to the database.

### 🔄 Data & Control Flow
```mermaid
graph TD
    ESP32[ESP32 Bedside Unit] <-->|Realtime DB Sync| Firebase[(Firebase Realtime Database)]
    ESP32 -->|TCP Socket Stream: Port 8788| VoiceAPI[Voice API Server Node.js]
    VoiceAPI -->|Whisper & GPT-4o-mini| OpenAI[OpenAI API]
    VoiceAPI -->|Save Messages & Tasks| Firebase
    WebDashboard[React Web Dashboard] <-->|Firebase SDK Client| Firebase
```

---

## 2. Hardware Specifications & Pin Connections

The project runs on a standard **ESP32 Dev Module** connected to digital and analog components.

> [!CAUTION]
> Ensure **VDD / VCC** connections are strictly matched. The INMP441 microphone and AS608 fingerprint scanner are highly sensitive to voltage surges. Do not connect them to 5V (VIN) as this will destroy the chips.

### 📌 Pinout Mapping Table

| Component Name | Pin Label on Board | ESP32 GPIO Pin | Connection Type & Notes |
| :--- | :--- | :--- | :--- |
| **INMP441 Digital Mic** | VDD | **3.3V** | Power (Do NOT use 5V) |
| | GND | **GND** | Ground |
| | L/R (Channel select) | **GND** | Selects Left Channel (Mono Mode) |
| | SCK (Serial Clock) | **GPIO 14** | I2S0 Bit Clock |
| | WS (Word Select) | **GPIO 15** | I2S0 Word Select (LRCK) |
| | SD (Serial Data) | **GPIO 32** | I2S0 Data Input |
| **AS608 Finger Scanner** | VCC | **3.3V** | Power |
| | GND | **GND** | Ground |
| | TX | **GPIO 16** | ESP32 RX2 (Serial2 Interface) |
| | RX | **GPIO 17** | ESP32 TX2 (Serial2 Interface) |
| **HX711 Load Cell** | VCC | **5V / VIN** | Power (Excitation voltage for load cell) |
| | GND | **GND** | Ground |
| | DOUT (Data Output) | **GPIO 4** | Data line |
| | SCK (Serial Clock) | **GPIO 2** | Clock line |
| **Tactical Switch (Mic)**| Pin 1 | **GPIO 13** | Push-to-Talk button (`INPUT_PULLUP`, Active LOW) |
| | Pin 2 | **GND** | Pulls pin to GND when pressed |
| **Tactical Switch (Saline)**| Pin 1 | **GPIO 12** | Local toggle/tare button (`INPUT_PULLUP`, Active LOW) |
| | Pin 2 | **GND** | Pulls pin to GND when pressed |
| **Buzzer** | VCC / + | **GPIO 21** | Beep alarms and user interactions |
| | GND | **GND** | Ground |
| **Doctor LED (Violet)** | + / Anode | **GPIO 27** | Alert LED |
| **Nurse LED (Blue)** | + / Anode | **GPIO 26** | Alert LED |
| **Utility LED (Yellow)** | + / Anode | **GPIO 18** | Alert LED |
| **Food LED (Green)** | + / Anode | **GPIO 19** | Alert LED |

---

## 3. Realtime Database (Firebase) Schema

The database is structured to facilitate two-way synchronous communication.

```json
{
  "beds": {
    "bed-a101": {
      "bedNumber": "A-101",
      "roomId": "room-a1",
      "patient": {
        "name": "Nihad Hossain",
        "diseaseType": "Dehydration",
        "prescription": "Normal saline 500ml @ 80ml/hr",
        "admittedAt": "2026-07-07T04:00:00Z"
      },
      "saline": {
        "status": "active",
        "currentWeightGrams": 480,
        "initialWeightGrams": 500,
        "percentRemaining": 96,
        "lastUpdated": "2026-07-07T04:12:00Z"
      },
      "entityLEDs": {
        "doctor": false,
        "nurse": false,
        "utility": false,
        "food": false
      },
      "lastVoice": {
        "transcript": "খাবার দিন, আমি ক্ষুধার্ত",
        "entity": "food",
        "description": "খাবার দিন, আমি ক্ষুধার্ত",
        "escalationSuggested": null,
        "audioUrl": "http://192.168.0.119:8787/recordings/latest.wav",
        "rawPeak": 28400,
        "createdAt": "2026-07-07T04:13:00Z",
        "language": "bn",
        "sentiment": "Neutral"
      }
    }
  },
  "staff": {
    "staff-nurse1": {
      "name": "Arif Hossain",
      "role": "nurse",
      "specialty": null,
      "fingerprintId": 2,
      "stats": {
        "tasksCompleted": 12,
        "avgResponseTimeSeconds": 85,
        "totalResponseTimeSeconds": 1020
      }
    }
  },
  "tasks": {
    "-O2xKj91ks89asldk": {
      "bedId": "bed-a101",
      "entity": "food",
      "description": "খাবার দিন, আমি ক্ষুধার্ত",
      "source": "voice",
      "escalationSuggested": null,
      "status": "pending",
      "createdAt": "2026-07-07T04:13:00Z",
      "completedAt": null,
      "completedByStaffId": null,
      "responseTimeSeconds": null,
      "transcript": "খাবার দিন, আমি ক্ষুধার্ত"
    }
  },
  "devices": {
    "ESP32-BED-A101": {
      "bedId": "bed-a101",
      "lastSeen": "2026-07-07T04:15:00Z",
      "wifiConnected": true,
      "firmwareVersion": "1.0.0",
      "enrollCommand": null,
      "testCommand": null,
      "clearCommand": null
    }
  },
  "voiceMessages": {
    "-O2xKj92ms90asldm": {
      "bedId": "bed-a101",
      "bedNumber": "A-101",
      "transcript": "খাবার দিন, আমি ক্ষুধার্ত",
      "entity": "food",
      "description": "খাবার দিন, আমি ক্ষুধার্ত",
      "escalationSuggested": null,
      "audioUrl": "http://192.168.0.119:8787/recordings/latest.wav",
      "rawPeak": 28400,
      "createdAt": "2026-07-07T04:13:00Z",
      "language": "bn",
      "deviceId": "esp32-bedside",
      "phase": "task",
      "sentiment": "Neutral"
    }
  }
}
```

---

## 4. Speech-to-Text & AI Voice Routing Pipeline

When the patient holds down the PTT button, speaks, and releases:
1. **Low-Memory Socket Streaming:** The ESP32 collects 16kHz I2S samples and immediately streams raw 16-bit Mono PCM bytes over a raw TCP socket (`Port 8788`) to the backend. This avoids buffer storage in the ESP32's limited RAM.
2. **Gain Normalization:** The voice server wraps the PCM data in a WAV container and runs an **Auto-Gain Normalizer** that boosts the amplitude up to 75% full-scale to prevent Whisper from reading silence.
3. **STT & NLP Classification:**
   - **STT (OpenAI Whisper):** Transcribes the speech in both Bangla and English.
   - **NLP (GPT-4o-mini):** Inspects the text and decides the correct department routing and analyzes patient sentiment.
4. **Department Routing & LED Control Rules:**
   - **`food`** (e.g. food, hunger, drinks) ➔ Creates a pending task for the **Food Service** team and sets `entityLEDs/food` to `true` (lighting up the green LED).
   - **`utility`** (e.g. cleaning, bedsheets, trash, toilet) ➔ Creates a pending task for the **Utility & Support** team and sets `entityLEDs/utility` to `true` (lighting up the yellow LED).
   - **`nurse`** (e.g. pain, symptoms, medicine, IV, saline) ➔ Creates a pending task for the **Nursing** team and sets `entityLEDs/nurse` to `true` (lighting up the blue LED).
   - **`none`** (e.g. greetings, noise, off-topic chats) ➔ Registers a log under `voiceMessages` but **does not create a task** and **does not turn on any LED**.
   - **`doctor` / Emergency:** (e.g. chest pain, breathing trouble, emergency) ➔ Automatically routes the task to the **Nurse** with the `escalationSuggested` flag set to `"doctor"`. This prompts the nurse at the station to immediately dispatch a physician.
5. **Sentiment Analysis:** Analyzes tone into one of: `"Urgent"`, `"Pain/Discomfort"`, `"Anxious"`, `"Calm"`, `"Frustrated"`, or `"Neutral"`, displaying the status badge on the web.

---

## 5. Critical Database & Sync Optimizations

### 🔀 Path Sanitization
Firebase path keys cannot contain special characters like `.`, `#`, `$`, `[`, or `]`. When creating staff entries (e.g. registering a doctor named `Dr. Samira`), the web application automatically sanitizes the path name:
```typescript
const sanitizeKey = (name: string) => name.toLowerCase().replace(/[\.#\$\[\]]/g, '').replace(/\s+/g, '-');
// "Dr. Samira Khan" becomes path-friendly "dr-samira-khan"
```

### ⏳ Sync vs. Queue Requests in Firmware
To avoid crashing the ESP32 network stack with high-frequency updates, the firmware divides writes:
*   **Queued Writes (Weight, heartbeats):** Dispatched via a non-blocking outbox queue slots every 2.0s to avoid heap exhaustion.
*   **Forced Sync Writes (Buzzer triggers, enrollment verification, manual clears):** Run with `forceSync = true` to immediately skip the queue and execute HTTP PATCH/POST calls synchronously so that database status updates are instant.

### 🚫 Enrollment Match Lockout
To prevent the background fingerprint scanner matcher loop (`runMatchScan()`) from intercepting a scan when the admin triggers an **Enrollment** or **Verification Test** command from the web console, we added an exclusion check:
```cpp
if (isFingerprintCommandActive()) {
    // Temporarily halt background matching loops to allow the command handler full sensor access
    return;
}
```

---

## 6. How to Set Up & Run the Project

### 🔌 Hardware Setup
1. Wire the components to the ESP32 according to the **Pinout Mapping Table**.
2. Make sure you solder the male headers to the **INMP441 microphone** module; unsoldered connections will create clock synchronization errors and read pure silence.

### 💻 Local Voice API Server Setup
1. Navigate to the server folder:
   ```bash
   cd backend/voice-api
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file and set your credentials:
   ```env
   OPENAI_API_KEY=your-openai-api-key
   VOICE_API_KEY=saline-voice-demo-key
   PORT=8787
   TCP_PORT=8788
   ```
4. Place your Firebase Admin Service Account JSON file in the project root: `d:\IOT project\IOT project\iot-project-f9851-firebase-adminsdk-fbsvc-472642f16c.json`.
5. Start the server:
   ```bash
   npm start
   ```
   *(Note down the resolved local IP address printed in the console logs, e.g. `192.168.0.119`)*.

### ⚙️ ESP32 Firmware Setup
1. Open Arduino IDE and load `arduino ide/sample-portable/sample-portable.ino`.
2. Open `secrets.h` and configure:
   - `WIFI_SSID` & `WIFI_PASSWORD`
   - `VOICE_SERVER_IP` to the PC local IP (e.g. `"192.168.0.119"`)
   - `VOICE_API_URL` to `http://<PC_IP>:8787/voice`
3. Install the required libraries via **Tools ➔ Manage Libraries**:
   - `Adafruit Fingerprint Sensor Library`
   - `ArduinoJson` (v7+)
   - `HX711`
4. Connect the ESP32 via USB, select your port (`COM5` / `COM3`), select board **ESP32 Dev Module**, and click **Upload**.

### 🌐 Web Dashboard Setup
1. Navigate to the webapp folder:
   ```bash
   cd webapp
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Open your browser and navigate to: [http://localhost:5173/](http://localhost:5173/)
