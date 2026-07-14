/**
 * Dual-Mode Local Voice API for ESP32 Bedside Mic
 *
 * 1. HTTP API (Port 8787): Web app interface, static WAV serving (/recordings/latest.wav) & debug endpoint (/debug).
 * 2. TCP Socket Stream (Port 8788): Push-to-Talk live audio streamer for ESP32 (zero RAM buffer limit!).
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import net from 'net';
import os from 'os';
import { fileURLToPath } from 'url';
import adminPkg from 'firebase-admin';
import { getDatabase } from 'firebase-admin/database';
import { processVoiceAudio, processVoiceText, warmupLocalLlm, createSttClient } from './classify.js';

const { initializeApp, cert } = adminPkg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HTTP_PORT = Number(process.env.PORT || 8787);
const TCP_PORT = Number(process.env.TCP_PORT || 8788);
const API_KEY = process.env.VOICE_API_KEY || 'saline-voice-demo-key';

// Initialize firebase admin using service account
const serviceAccountPath = path.join(__dirname, '../../iot-project-f9851-firebase-adminsdk-fbsvc-472642f16c.json');
let db;

try {
  if (fs.existsSync(serviceAccountPath)) {
    initializeApp({
      credential: cert(JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'))),
      databaseURL: 'https://iot-project-f9851-default-rtdb.firebaseio.com'
    });
    db = getDatabase();
    console.log('[Firebase] Admin SDK initialized successfully.');
  } else {
    console.warn('[Firebase] Warning: Service account file not found. Database updates disabled.');
  }
} catch (e) {
  console.error('[Firebase] Init failed:', e.message);
}

// Resolve bed details dynamically
async function getBedIdAndNumber() {
  try {
    if (db) {
      const bedsSnap = await db.ref('beds').once('value');
      if (bedsSnap.exists()) {
        const beds = bedsSnap.val();
        const firstBedId = Object.keys(beds)[0] || 'bed-a101';
        const bedNumber = beds[firstBedId]?.bedNumber || 'A-101';
        return { bedId: firstBedId, bedNumber };
      }
    }
  } catch (e) {
    console.warn('[Firebase] Bed lookup failed:', e.message);
  }
  return { bedId: 'bed-a101', bedNumber: 'A-101' };
}

// Helper to save voice message/tasks & update LEDs
async function saveVoiceRequestToFirebase({
  bedId,
  audioUrl,
  transcript,
  entity,
  description,
  escalationSuggested,
  sentiment,
  rawPeak
}) {
  if (!db) return;

  try {
    const createdAt = new Date().toISOString();
    let finalBedId = bedId;
    let finalBedNumber = 'A-101';

    if (!finalBedId) {
      const resolved = await getBedIdAndNumber();
      finalBedId = resolved.bedId;
      finalBedNumber = resolved.bedNumber;
    } else {
      const bedSnap = await db.ref(`beds/${finalBedId}`).once('value');
      if (bedSnap.exists()) {
        finalBedNumber = bedSnap.val()?.bedNumber || finalBedId.toUpperCase().replace('BED-', '');
      }
    }

    // 1. Publish voice message log to /voiceMessages
    const voiceMsgRef = db.ref('voiceMessages').push();
    const voiceMsg = {
      bedId: finalBedId,
      bedNumber: finalBedNumber,
      transcript,
      entity,
      description,
      escalationSuggested: escalationSuggested || null,
      audioUrl: audioUrl || null,
      rawPeak: rawPeak || null,
      createdAt,
      language: 'bn',
      deviceId: 'esp32-bedside',
      phase: entity === 'none' ? 'transcript' : 'task',
      sentiment: sentiment || 'Neutral'
    };
    await voiceMsgRef.set(voiceMsg);

    // 2. Set last voice under /beds/{bedId}/lastVoice
    await db.ref(`beds/${finalBedId}/lastVoice`).set({
      transcript,
      entity,
      description,
      escalationSuggested: escalationSuggested || null,
      audioUrl: audioUrl || null,
      rawPeak: rawPeak || null,
      createdAt,
      language: 'bn',
      sentiment: sentiment || 'Neutral'
    });

    // 3. If entity is NOT "none", create a task under /tasks and turn on corresponding LED
    if (entity && entity !== 'none') {
      const taskRef = db.ref('tasks').push();
      const task = {
        bedId: finalBedId,
        entity,
        description,
        source: 'voice',
        escalationSuggested: escalationSuggested || null,
        status: 'pending',
        createdAt,
        completedAt: null,
        completedByStaffId: null,
        responseTimeSeconds: null,
        transcript
      };
      await taskRef.set(task);

      // Turn on corresponding LED
      await db.ref(`beds/${finalBedId}/entityLEDs`).update({
        [entity]: true
      });
      console.log(`[Firebase] Task created for ${entity} and LED turned on.`);
    } else {
      console.log(`[Firebase] Entity is "none", no task created and no LED turned on.`);
    }
  } catch (err) {
    console.error('[Firebase] Error saving voice data:', err.message);
  }
}

// Ensure recordings directory exists
const recDir = path.join(__dirname, 'recordings');
if (!fs.existsSync(recDir)) {
  fs.mkdirSync(recDir, { recursive: true });
}

// Helper to get local LAN IP (prefer Wi-Fi; allow VOICE_PUBLIC_IP override)
function getLocalIp() {
  if (process.env.VOICE_PUBLIC_IP) return process.env.VOICE_PUBLIC_IP.trim();

  const interfaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(interfaces)) {
    for (const netObj of interfaces[name] || []) {
      const family = netObj.family;
      if ((family === 'IPv4' || family === 4) && !netObj.internal) {
        candidates.push({ name, address: netObj.address });
      }
    }
  }
  const wifi = candidates.find((c) => /wi-?fi|wlan|wireless/i.test(c.name));
  if (wifi) return wifi.address;
  return candidates[0]?.address || 'localhost';
}

function publicAudioUrl(filename) {
  // Recompute IP each time — network can change (Ethernet ↔ Wi-Fi)
  const ip = getLocalIp();
  return `http://${ip}:${HTTP_PORT}/recordings/${filename}`;
}

// Generates 44-byte WAV header for 16kHz 16-bit Mono PCM
function createWavBuffer(pcmBuffer, sampleRate = 16000) {
  const dataBytes = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);          // Subchunk1Size
  header.writeUInt16LE(1, 20);           // AudioFormat (PCM)
  header.writeUInt16LE(1, 22);           // NumChannels (Mono)
  header.writeUInt32LE(sampleRate, 24);  // SampleRate
  header.writeUInt32LE(sampleRate * 2, 28); // ByteRate (SampleRate * 1 * 2)
  header.writeUInt16LE(2, 32);           // BlockAlign (1 * 2)
  header.writeUInt16LE(16, 34);          // BitsPerSample (16 bits)
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);

  return Buffer.concat([header, pcmBuffer]);
}

// Calculate peak 16-bit PCM amplitude
function getPcmPeakAmplitude(pcmBuffer) {
  if (!pcmBuffer || pcmBuffer.length < 2) return 0;
  let maxAbs = 0;
  for (let i = 0; i < pcmBuffer.length - 1; i += 2) {
    const sample = pcmBuffer.readInt16LE(i);
    const abs = Math.abs(sample);
    if (abs > maxAbs) maxAbs = abs;
  }
  return maxAbs;
}

// Auto-Gain Boost: Scales low-amplitude PCM up to target 24000 (75% full scale)
function applyAutoGainBoost(pcmBuffer, targetLevel = 24000) {
  const currentPeak = getPcmPeakAmplitude(pcmBuffer);
  if (currentPeak > 5 && currentPeak < targetLevel) {
    const gain = targetLevel / currentPeak;
    console.log(`[voice] Auto-Gain Boost applied: x${gain.toFixed(2)} (Peak ${currentPeak} -> ${targetLevel})`);
    for (let i = 0; i < pcmBuffer.length - 1; i += 2) {
      let sample = Math.round(pcmBuffer.readInt16LE(i) * gain);
      if (sample > 32767) sample = 32767;
      if (sample < -32768) sample = -32768;
      pcmBuffer.writeInt16LE(sample, i);
    }
  }
  return getPcmPeakAmplitude(pcmBuffer);
}

// ============================================================
// 1. EXPRESS HTTP SERVER (Port 8787)
// ============================================================
const app = express();
app.use(cors());
app.use('/recordings', express.static(recDir, {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.wav')) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  },
}));

function checkKey(req, res) {
  const key = req.header('x-api-key') || req.query.key;
  if (key !== API_KEY) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'saline-voice-api',
    localIp: getLocalIp(),
    tcpPort: TCP_PORT,
    llm: process.env.LOCAL_LLM_MODEL || 'qwen2.5:3b-instruct',
    llmUrl: process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434/v1',
  });
});

app.get('/debug', (_req, res) => {
  const latestPath = path.join(recDir, 'latest.wav');
  const exists = fs.existsSync(latestPath);
  const size = exists ? fs.statSync(latestPath).size : 0;

  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Saline Stand Voice Debugger</title>
      <style>
        body { font-family: sans-serif; padding: 2rem; background: #0f172a; color: #f8fafc; }
        .card { background: #1e293b; border-radius: 12px; padding: 1.5rem; max-width: 600px; margin: 0 auto; border: 1px solid #334155; }
        audio { width: 100%; margin-top: 1rem; }
        .badge { display: inline-block; padding: 4px 10px; border-radius: 6px; font-weight: bold; font-size: 12px; }
        .ok { background: #059669; color: white; }
        .warn { background: #d97706; color: white; }
      </style>
    </head>
    <body>
      <div class="card">
        <h2>🎙️ Bedside Voice Live Debugger</h2>
        <p>Status: <span class="badge ${exists && size > 100 ? 'ok' : 'warn'}">${exists ? 'Audio Captured (' + size + ' bytes)' : 'No Audio Captured Yet'}</span></p>
        <p>Local IP: <code>${getLocalIp()}</code> | TCP Stream Port: <code>${TCP_PORT}</code></p>
        ${exists ? `
          <p>Click Play to listen to recorded audio (volume up on PC/speakers):</p>
          <audio controls autoplay src="/recordings/latest.wav?t=${Date.now()}"></audio>
        ` : '<p>Hold tactical switch on ESP32, speak into the mic, and release.</p>'}
      </div>
    </body>
    </html>
  `);
});

app.post(
  '/voice',
  express.raw({ type: ['audio/wav', 'audio/webm', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'application/octet-stream', '*/*'], limit: '15mb' }),
  async (req, res) => {
    if (!checkKey(req, res)) return;
    const bedId = req.header('x-bed-id') || 'bed-a101';
    const host = req.headers.host || `${getLocalIp()}:${HTTP_PORT}`;
    const sttLang = req.header('x-stt-lang') || process.env.WHISPER_LANGUAGE || 'bn';
    const skipFirebase = req.header('x-skip-firebase') === '1';
    const filenameHint = (req.header('x-audio-filename') || '').toLowerCase();

    try {
      let buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || []);
      if (!buffer.length) {
        return res.status(400).json({ ok: false, error: 'Empty audio body' });
      }

      const looksLikeWav =
        buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WAVE';

      let outBuffer = buffer;
      let rawPeak = 0;
      let whisperName = 'patient.wav';

      if (looksLikeWav) {
        const pcmPart = buffer.subarray(44);
        applyAutoGainBoost(pcmPart);
        outBuffer = Buffer.from(buffer);
        pcmPart.copy(outBuffer, 44);
        rawPeak = getPcmPeakAmplitude(outBuffer.subarray(44));
        whisperName = 'patient.wav';
      } else {
        // Browser MediaRecorder uploads (webm/ogg/m4a) — send as-is to Whisper
        if (filenameHint.endsWith('.webm') || req.headers['content-type']?.includes('webm')) {
          whisperName = 'patient.webm';
        } else if (filenameHint.endsWith('.ogg') || req.headers['content-type']?.includes('ogg')) {
          whisperName = 'patient.ogg';
        } else if (filenameHint.endsWith('.m4a') || filenameHint.endsWith('.mp4') || req.headers['content-type']?.includes('mp4')) {
          whisperName = 'patient.m4a';
        } else if (filenameHint.endsWith('.mp3') || req.headers['content-type']?.includes('mpeg')) {
          whisperName = 'patient.mp3';
        } else {
          whisperName = filenameHint || 'patient.webm';
        }
      }

      const latestPath = path.join(recDir, looksLikeWav ? 'latest.wav' : `latest.${whisperName.split('.').pop()}`);
      const recPath = path.join(recDir, `rec_${Date.now()}_${whisperName}`);
      fs.writeFileSync(latestPath, outBuffer);
      fs.writeFileSync(recPath, outBuffer);

      // Prefer unique file so each message keeps its own recording
      const audioUrl = `http://${host}/recordings/${path.basename(recPath)}`;
      const result = await processVoiceAudio(outBuffer, createSttClient(), {
        language: sttLang,
        filename: whisperName,
      });

      if (!skipFirebase) {
        saveVoiceRequestToFirebase({
          bedId,
          audioUrl,
          transcript: result.transcript,
          entity: result.entity,
          description: result.description,
          escalationSuggested: result.escalationSuggested,
          sentiment: result.sentiment,
          rawPeak
        }).catch(e => console.error('[HTTP voice] Firebase save failed:', e.message));
      }

      res.json({
        ok: true,
        bedId,
        audioUrl,
        rawPeak,
        transcript: result.transcript,
        entity: result.entity,
        description: result.description,
        escalationSuggested: result.escalationSuggested,
        sentiment: result.sentiment,
        source: result.source,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: String(err.message || err) });
    }
  },
);

app.post('/voice/text', express.json(), async (req, res) => {
  if (!checkKey(req, res)) return;
  try {
    const text = req.body?.text || '';
    const bedId = req.body?.bedId || req.header('x-bed-id') || null;
    const result = await processVoiceText(text);

    if (bedId) {
      await saveVoiceRequestToFirebase({
        bedId,
        audioUrl: null,
        transcript: result.transcript,
        entity: result.entity,
        description: result.description,
        escalationSuggested: result.escalationSuggested,
        sentiment: result.sentiment,
        rawPeak: null,
      });
    }

    res.json({ ok: true, ...result, bedId: bedId || undefined });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err.message || err) });
  }
});

app.listen(HTTP_PORT, '0.0.0.0', () => {
  const ip = getLocalIp();
  console.log(`\n╔══════════════════════════════════════════════════╗`);
  console.log(`║  Saline Stand — Voice API Server (Dual Mode)    ║`);
  console.log(`╚══════════════════════════════════════════════════╝`);
  console.log(`  HTTP Server: http://${ip}:${HTTP_PORT}`);
  console.log(`  TCP Stream:  ${ip}:${TCP_PORT}`);
  console.log(`  Local LLM:   ${process.env.LOCAL_LLM_MODEL || 'qwen2.5:3b-instruct'}`);
  console.log(`  OpenAI LLM:  ${process.env.OPENAI_CLASSIFY_MODEL || 'gpt-4o-mini'} (fallback if local fails)`);
  console.log(`  Debug Page:  http://localhost:${HTTP_PORT}/debug\n`);
  warmupLocalLlm();
});

// ============================================================
// 2. TCP SOCKET STREAMING SERVER (Port 8788)
// ============================================================
const tcpServer = net.createServer((socket) => {
  const remoteAddr = `${socket.remoteAddress}:${socket.remotePort}`;
  console.log(`[TCP] ESP32 connected: ${remoteAddr} — Push-to-Talk recording started...`);

  const chunks = [];

  socket.on('data', (chunk) => {
    chunks.push(chunk);
  });

  socket.on('end', async () => {
    const rawPcm = Buffer.concat(chunks);
    console.log(`[TCP] Stream finished from ${remoteAddr} — Received ${rawPcm.length} bytes raw PCM`);

    if (rawPcm.length < 300) {
      console.log('[TCP] Recording too short, ignoring');
      return;
    }

    // Apply Auto Gain Boost on PCM audio
    const peak = applyAutoGainBoost(rawPcm);
    console.log(`[TCP] Normalized Peak PCM Amplitude: ${peak} / 32767 (${peak > 100 ? 'SIGNAL OK' : 'SILENT MIC'})`);

    const wavBuffer = createWavBuffer(rawPcm, 16000);
    const latestPath = path.join(recDir, 'latest.wav');
    const recPath = path.join(recDir, `rec_${Date.now()}.wav`);

    fs.writeFileSync(latestPath, wavBuffer);
    fs.writeFileSync(recPath, wavBuffer);

    try {
      const result = await processVoiceAudio(wavBuffer, createSttClient(), {
        language: process.env.WHISPER_LANGUAGE || 'bn',
      });
      console.log(`[TCP] AI Transcript: "${result.transcript}"`);
      console.log(`[TCP] AI Role: ${result.entity} -> ${result.description}`);

      const recName = path.basename(recPath);
      const audioUrl = publicAudioUrl(recName);
      console.log(`[TCP] Playback URL: ${audioUrl}`);

      // Save to Firebase (async background call)
      saveVoiceRequestToFirebase({
        bedId: null, // this will dynamically look up the bedId in Firebase (usually resolves to 'bed-a101')
        audioUrl,
        transcript: result.transcript,
        entity: result.entity,
        description: result.description,
        escalationSuggested: result.escalationSuggested,
        sentiment: result.sentiment,
        rawPeak: peak
      }).catch(e => console.error('[TCP voice] Firebase save failed:', e.message));

    } catch (err) {
      console.error('[TCP] Processing error:', err.message || err);
    }
  });

  socket.on('error', (err) => {
    console.warn(`[TCP] Socket error from ${remoteAddr}:`, err.message);
  });
});

tcpServer.listen(TCP_PORT, '0.0.0.0', () => {
  console.log(`[TCP] Push-to-Talk Streaming Server listening on 0.0.0.0:${TCP_PORT}`);
});
