/**
 * Full seed for Saline Stand demo.
 * Usage: cd firebase && npm install && node seed.js
 * Requires: firebase/service-account.json or GOOGLE_APPLICATION_CREDENTIALS
 */

const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

const serviceAccountPath =
  process.env.GOOGLE_APPLICATION_CREDENTIALS ||
  path.join(__dirname, 'service-account.json');

const databaseURL =
  process.env.FIREBASE_DATABASE_URL ||
  'https://iot-project-f9851-default-rtdb.firebaseio.com';

admin.initializeApp({
  credential: fs.existsSync(serviceAccountPath)
    ? admin.credential.cert(require(serviceAccountPath))
    : admin.credential.applicationDefault(),
  databaseURL,
});

const db = admin.database();
const now = new Date();
const ago = (mins) => new Date(now.getTime() - mins * 60000).toISOString();

const seedData = {
  beds: {
    'bed-a101': {
      bedNumber: 'A-101',
      roomId: 'room-a1',
      patient: {
        name: 'Nihad',
        diseaseType: 'Post-operative recovery',
        prescription: 'Normal saline 500ml @ 20 drops/min',
        admittedAt: '2026-06-20T08:00:00Z',
      },
      saline: {
        status: 'active',
        currentWeightGrams: 480,
        initialWeightGrams: 500,
        percentRemaining: 96,
        lastUpdated: now.toISOString(),
      },
      entityLEDs: { doctor: false, nurse: true, utility: false, food: false },
    },
    'bed-a102': {
      bedNumber: 'A-102',
      roomId: 'room-a1',
      patient: {
        name: 'Fatima Rahman',
        diseaseType: 'Dengue fever',
        prescription: 'IV fluids + platelet monitoring',
        admittedAt: '2026-06-19T14:00:00Z',
      },
      saline: {
        status: 'active',
        currentWeightGrams: 320,
        initialWeightGrams: 500,
        percentRemaining: 64,
        lastUpdated: now.toISOString(),
      },
      entityLEDs: { doctor: false, nurse: false, utility: true, food: false },
    },
    'bed-b201': {
      bedNumber: 'B-201',
      roomId: 'room-b2',
      patient: {
        name: 'Karim Ahmed',
        diseaseType: 'Hypertension',
        prescription: 'Saline 0.9% 1000ml @ 30 drops/min',
        admittedAt: '2026-06-18T10:00:00Z',
      },
      saline: {
        status: 'low',
        currentWeightGrams: 45,
        initialWeightGrams: 1000,
        percentRemaining: 4.5,
        lastUpdated: now.toISOString(),
      },
      entityLEDs: { doctor: true, nurse: true, utility: false, food: false },
    },
    'bed-b202': {
      bedNumber: 'B-202',
      roomId: 'room-b2',
      patient: {
        name: 'Ayesha Begum',
        diseaseType: 'Diabetes management',
        prescription: 'Insulin + saline maintenance',
        admittedAt: '2026-06-21T06:00:00Z',
      },
      saline: {
        status: 'active',
        currentWeightGrams: 410,
        initialWeightGrams: 500,
        percentRemaining: 82,
        lastUpdated: now.toISOString(),
      },
      entityLEDs: { doctor: false, nurse: false, utility: false, food: true },
    },
  },
  staff: {
    'staff-doc1': {
      name: 'Dr. Samira Khan',
      role: 'doctor',
      specialty: 'Cardiology',
      fingerprintId: 1,
      stats: { tasksCompleted: 12, avgResponseTimeSeconds: 180, totalResponseTimeSeconds: 2160 },
    },
    'staff-nurse1': {
      name: 'Nurse Priya Das',
      role: 'nurse',
      specialty: null,
      fingerprintId: 2,
      stats: { tasksCompleted: 45, avgResponseTimeSeconds: 95, totalResponseTimeSeconds: 4275 },
    },
    'staff-nurse2': {
      name: 'Nurse Arif Hossain',
      role: 'nurse',
      specialty: null,
      fingerprintId: 3,
      stats: { tasksCompleted: 38, avgResponseTimeSeconds: 110, totalResponseTimeSeconds: 4180 },
    },
    'staff-util1': {
      name: 'Rahim Miah',
      role: 'utility',
      specialty: null,
      fingerprintId: 4,
      stats: { tasksCompleted: 22, avgResponseTimeSeconds: 240, totalResponseTimeSeconds: 5280 },
    },
    'staff-food1': {
      name: 'Hasina Akter',
      role: 'food',
      specialty: null,
      fingerprintId: 5,
      stats: { tasksCompleted: 30, avgResponseTimeSeconds: 150, totalResponseTimeSeconds: 4500 },
    },
  },
  tasks: {
    'task-001': {
      bedId: 'bed-a101',
      entity: 'nurse',
      description: 'Patient reports mild pain near IV site',
      source: 'voice',
      escalationSuggested: null,
      status: 'pending',
      createdAt: ago(8),
      completedAt: null,
      completedByStaffId: null,
      responseTimeSeconds: null,
    },
    'task-002': {
      bedId: 'bed-b201',
      entity: 'nurse',
      description: 'Saline running low — please check bed B-201',
      source: 'saline-alert',
      escalationSuggested: null,
      status: 'pending',
      createdAt: ago(15),
      completedAt: null,
      completedByStaffId: null,
      responseTimeSeconds: null,
    },
    'task-003': {
      bedId: 'bed-b201',
      entity: 'doctor',
      description: 'Nurse escalation: patient breathing difficulty',
      source: 'nurse-escalation',
      escalationSuggested: null,
      status: 'pending',
      createdAt: ago(12),
      completedAt: null,
      completedByStaffId: null,
      responseTimeSeconds: null,
    },
    'task-004': {
      bedId: 'bed-a102',
      entity: 'utility',
      description: 'Clean bedsheets requested',
      source: 'voice',
      escalationSuggested: null,
      status: 'pending',
      createdAt: ago(25),
      completedAt: null,
      completedByStaffId: null,
      responseTimeSeconds: null,
    },
    'task-005': {
      bedId: 'bed-b202',
      entity: 'food',
      description: 'Evening meal — diabetic diet',
      source: 'manual',
      escalationSuggested: null,
      status: 'pending',
      createdAt: ago(5),
      completedAt: null,
      completedByStaffId: null,
      responseTimeSeconds: null,
    },
    'task-done-001': {
      bedId: 'bed-a101',
      entity: 'nurse',
      description: 'Check saline drip rate',
      source: 'manual',
      escalationSuggested: null,
      status: 'done',
      createdAt: ago(120),
      completedAt: ago(115),
      completedByStaffId: 'staff-nurse1',
      responseTimeSeconds: 300,
    },
    'task-done-002': {
      bedId: 'bed-a102',
      entity: 'food',
      description: 'Lunch tray delivery',
      source: 'voice',
      escalationSuggested: null,
      status: 'done',
      createdAt: ago(90),
      completedAt: ago(82),
      completedByStaffId: 'staff-food1',
      responseTimeSeconds: 480,
    },
  },
  devices: {
    'ESP32-BED-A101': {
      bedId: 'bed-a101',
      lastSeen: now.toISOString(),
      wifiConnected: false,
      firmwareVersion: '1.0.0',
    },
  },
};

async function seed() {
  console.log('Seeding full demo data to', databaseURL);
  await db.ref().set(seedData);
  console.log('Done — 4 beds, 5 staff, 7 tasks, 1 device');
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
