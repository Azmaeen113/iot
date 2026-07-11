/**
 * Netlify function: ESP32 bedside mic → Whisper STT → AI role → JSON for ESP32.
 * ESP32 then writes the task to Firebase (device already authenticated).
 *
 * On Netlify: enable AI Gateway (no OPENAI_API_KEY needed after first prod deploy).
 * Locally via `netlify dev`: set OPENAI_API_KEY.
 */

import OpenAI from 'openai';
import { toFile } from 'openai';

const API_KEY = process.env.VOICE_API_KEY || 'saline-voice-demo-key';

const SYSTEM_PROMPT = `You are a hospital bedside assistant. Patients may speak Bangla or English.
Roles: nurse (চিকিৎসা/ব্যথা), utility (চাদর/পরিষ্কার), food (খাবার/খিদে).
NEVER assign doctor. Medical urgency → nurse + escalationSuggested "doctor".
description in Bangla if patient spoke Bangla. JSON only:
{"entity":"nurse"|"utility"|"food","description":"...","escalationSuggested":"doctor"|null}`;

function ruleBasedFallback(transcript) {
  const lower = (transcript || '').toLowerCase();
  const description = (transcript || '').trim() || 'Patient assistance requested';
  if (/doctor|emergency|urgent|pain|hurt|breathe|breathing|chest|bleeding|fever|dizzy|critical/.test(lower)) {
    return { entity: 'nurse', description, escalationSuggested: 'doctor' };
  }
  if (/food|hungry|meal|eat|breakfast|lunch|dinner|drink|water|thirsty/.test(lower)) {
    return { entity: 'food', description, escalationSuggested: null };
  }
  if (/clean|sheet|blanket|pillow|trash|toilet|bathroom|towel|cold|hot|fan/.test(lower)) {
    return { entity: 'utility', description, escalationSuggested: null };
  }
  return { entity: 'nurse', description, escalationSuggested: null };
}

function enforceBusinessRules(result, transcript) {
  let entity = result?.entity;
  let escalationSuggested = result?.escalationSuggested ?? null;
  let description = (result?.description || transcript || 'Patient assistance requested').trim();
  if (entity === 'doctor') {
    entity = 'nurse';
    escalationSuggested = 'doctor';
  }
  if (!['nurse', 'utility', 'food'].includes(entity)) entity = 'nurse';
  if (escalationSuggested !== 'doctor') escalationSuggested = null;
  return { entity, description, escalationSuggested };
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, x-api-key, x-bed-id, x-device-id',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    },
    body: JSON.stringify(body),
  };
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const key = event.headers['x-api-key'] || event.headers['X-Api-Key'];
  if (key !== API_KEY) return json(401, { error: 'Unauthorized' });

  const bedId = event.headers['x-bed-id'] || event.headers['X-Bed-Id'] || 'bed-a101';
  const deviceId = event.headers['x-device-id'] || event.headers['X-Device-Id'] || 'unknown';

  const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'unused-on-gateway',
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });

  try {
    // Text mode: JSON body { "text": "..." }
    const contentType = (event.headers['content-type'] || event.headers['Content-Type'] || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const body = JSON.parse(event.body || '{}');
      const transcript = (body.text || '').trim();
      let classified;
      try {
        const completion = await openai.chat.completions.create({
          model: 'gpt-4o-mini',
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `Patient said: "${transcript}"` },
          ],
        });
        classified = enforceBusinessRules(
          JSON.parse(completion.choices[0]?.message?.content || '{}'),
          transcript,
        );
      } catch {
        classified = ruleBasedFallback(transcript);
      }
      return json(200, { ok: true, bedId, transcript, ...classified, source: 'ai-text' });
    }

    // Audio mode: base64 or raw WAV
    let wavBuffer;
    if (event.isBase64Encoded) {
      wavBuffer = Buffer.from(event.body || '', 'base64');
    } else {
      wavBuffer = Buffer.from(event.body || '', 'binary');
    }

    if (wavBuffer.length < 100) {
      return json(400, { ok: false, error: 'Audio too short' });
    }

    console.log(`[voice] ${wavBuffer.length} bytes from ${deviceId} bed=${bedId}`);

    const file = await toFile(wavBuffer, 'patient.wav', { type: 'audio/wav' });
    const transcription = await openai.audio.transcriptions.create({
      file,
      model: 'whisper-1',
    });
    const transcript = (transcription.text || '').trim();

    let classified;
    try {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `Patient said: "${transcript}"` },
        ],
      });
      classified = enforceBusinessRules(
        JSON.parse(completion.choices[0]?.message?.content || '{}'),
        transcript,
      );
    } catch {
      classified = ruleBasedFallback(transcript);
    }

    return json(200, {
      ok: true,
      bedId,
      transcript,
      ...classified,
      source: 'ai',
    });
  } catch (err) {
    console.error('[voice]', err);
    return json(500, { ok: false, error: String(err.message || err) });
  }
}
