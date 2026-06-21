/**
 * Seed script for the weight-sensing demo slice.
 *
 * Usage:
 *   1. Firebase Console → Project Settings → Service Accounts → Generate new private key
 *   2. Save as firebase/service-account.json (gitignored)
 *   3. Set FIREBASE_DATABASE_URL in .env or export it
 *   4. node seed.js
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

const seedData = {
  beds: {
    'bed-a101': {
      bedNumber: 'A-101',
      roomId: 'room-a1',
      patient: {
        name: 'Rajesh Kumar',
        diseaseType: 'Post-operative recovery',
        prescription: 'Normal saline 500ml @ 20 drops/min',
        admittedAt: '2026-06-20T08:00:00Z',
      },
      saline: {
        status: 'active',
        currentWeightGrams: 500,
        initialWeightGrams: 500,
        percentRemaining: 100,
        lastUpdated: new Date().toISOString(),
      },
      entityLEDs: {
        doctor: false,
        nurse: false,
        utility: false,
        food: false,
      },
    },
  },
  devices: {
    'ESP32-BED-A101': {
      bedId: 'bed-a101',
      lastSeen: new Date().toISOString(),
      wifiConnected: false,
      firmwareVersion: '0.1.0-weight-slice',
    },
  },
};

async function seed() {
  console.log('Seeding Firebase Realtime Database...');
  console.log('URL:', databaseURL);

  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Timed out — is Realtime Database created? Check DATABASE_URL.')), 15000),
  );

  await Promise.race([db.ref().update(seedData), timeout]);
  console.log('Done. Bed bed-a101 ready for ESP32 DEVICE_ID ESP32-BED-A101');
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
