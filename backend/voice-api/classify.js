/**
 * Speech → text (Whisper, Bangla + English) → AI role assignment.
 *
 * BUSINESS RULE: never assign "doctor" directly from patient voice.
 */

import OpenAI from 'openai';
import { toFile } from 'openai';

const SYSTEM_PROMPT = `You are a hospital bedside assistant. Patients may speak Bangla (Bengali) or English.

Roles (pick exactly one entity):
- nurse: medical care, medication, IV/saline, pain, symptoms, general help, medicine, health illness (চিকিৎসা, ওষুধ, ব্যথা, নার্স, ইনজেকশন, স্যালাইন, শরীর খারাপ)
- utility: cleaning, bedsheets, room, trash, bathroom non-medical, cleaning staff (চাদর, পরিষ্কার, গরম, ঠান্ডা, ময়লা, বাথরুম, টয়লেট)
- food: meals, hunger, drinks, food (খাবার, খিদে, পানি, চা, দুধ, ভাত)
- none: random or casual talk, greetings, noise, off-topic comments, or no connection to hospital/patient needs (হ্যালো, কেমন আছেন, অপ্রাসঙ্গিক কথা)

CRITICAL RULES:
1. NEVER set entity to "doctor". Patient voice cannot create doctor tasks.
2. If patient needs a doctor / emergency / severe pain / breathing trouble (ডাক্তার, জরুরি, শ্বাসকষ্ট, বুক ব্যথা), set entity to "nurse" and escalationSuggested to "doctor".
3. Otherwise escalationSuggested must be null.
4. description: short staff task text. Prefer Bangla if patient spoke Bangla, else English.
5. Use ONLY what the patient actually said. Do not invent requests from nonsense words.
6. sentiment: analyze tone/sentiment. Pick exactly one of: "Urgent", "Pain/Discomfort", "Anxious", "Calm", "Frustrated", "Neutral".
7. Reply with JSON only:
{"entity":"nurse"|"utility"|"food"|"none","description":"...","escalationSuggested":"doctor"|null,"sentiment":"Urgent"|"Pain/Discomfort"|"Anxious"|"Calm"|"Frustrated"|"Neutral"}`;

/** Whisper often invents these when audio is silence/noise or returns prompt text. */
function isHallucinatedTranscript(transcript) {
  const s = (transcript || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!s) return true;
  if (s.length < 2) return true;

  // Filter prompt template leakage
  if (s.includes('bangla or english')) return true;
  if (s.includes('food nurse pain or room help')) return true;
  if (s.includes('hospital patient speaking')) return true;

  const bad = new Set([
    'you',
    'the',
    'a',
    'i',
    'um',
    'uh',
    'ah',
    'oh',
    'ok',
    'okay',
    'bye',
    'hi',
    'hello',
    'hmm',
    'mm',
    'mhm',
    'thank you',
    'thanks',
    'thanks for watching',
    'thank you for watching',
    'subscribe',
    'music',
    'applause',
    'silence',
    'blank',
    'you you',
    'the the',
  ]);

  if (bad.has(s)) return true;

  // Single short English token only (e.g. "you", "yeah")
  if (/^[a-z]{1,4}$/i.test(s)) return true;

  // Classic Whisper silence hallucinations
  if (s.includes('un.org')) return true;
  if (s.includes('thanks for watching')) return true;
  if (s.includes('thank you for watching')) return true;
  if (s.includes('for more') && s.includes('visit')) return true;
  if (s.includes('subscribe')) return true;
  if (s.includes('www.')) return true;
  if (s.includes('http')) return true;

  return false;
}

function ruleBasedFallback(transcript) {
  const lower = (transcript || '').toLowerCase();
  const description = (transcript && transcript !== '(Voice Recorded)' && !transcript.includes('Voice Recording'))
    ? transcript.trim()
    : 'রোগীর সহায়তা প্রয়োজন (Bedside Voice)';

  const doctorKw =
    /doctor|emergency|urgent|pain|hurt|breathe|breathing|chest|bleeding|fever|dizzy|critical|ডাক্তার|জরুরি|ব্যথা|শ্বাস|বুক/;
  const foodKw =
    /food|hungry|meal|eat|breakfast|lunch|dinner|drink|water|thirsty|খাবার|খিদে|পানি|চা|দুধ|ভাত/;
  const utilKw =
    /clean|sheet|blanket|pillow|trash|toilet|bathroom|towel|cold|hot|fan|চাদর|পরিষ্কার|গরম|ঠান্ডা|পাখা/;
  const nurseKw =
    /nurse|medication|medicine|injection|iv|saline|drip|bandage|help|assistance|নার্স|ওষুধ|ইনজেকশন|স্যালাইন|সাহায্য/;

  if (doctorKw.test(lower) || doctorKw.test(transcript || '')) {
    return { entity: 'nurse', description, escalationSuggested: 'doctor', sentiment: 'Pain/Discomfort' };
  }
  if (foodKw.test(lower) || foodKw.test(transcript || '')) {
    return { entity: 'food', description, escalationSuggested: null, sentiment: 'Neutral' };
  }
  if (utilKw.test(lower) || utilKw.test(transcript || '')) {
    return { entity: 'utility', description, escalationSuggested: null, sentiment: 'Neutral' };
  }
  if (nurseKw.test(lower) || nurseKw.test(transcript || '')) {
    return { entity: 'nurse', description, escalationSuggested: null, sentiment: 'Neutral' };
  }
  return { entity: 'none', description, escalationSuggested: null, sentiment: 'Neutral' };
}

function enforceBusinessRules(result, transcript) {
  let entity = result?.entity;
  let escalationSuggested = result?.escalationSuggested ?? null;
  let description = (result?.description || transcript || 'রোগীর সহায়তা প্রয়োজন').trim();
  let sentiment = result?.sentiment || 'Neutral';

  if (entity === 'doctor') {
    entity = 'nurse';
    escalationSuggested = 'doctor';
  }
  if (!['nurse', 'utility', 'food', 'none'].includes(entity)) entity = 'none';
  if (escalationSuggested !== 'doctor') escalationSuggested = null;
  return { entity, description, escalationSuggested, sentiment };
}

export function createOpenAIClient() {
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'unused-on-gateway',
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });
}

export async function processVoiceAudio(wavBuffer, openai = createOpenAIClient()) {
  if (!wavBuffer || wavBuffer.length < 100) {
    throw new Error('Audio too short or empty');
  }

  let transcript = '';

  try {
    const file = await toFile(wavBuffer, 'patient.wav', { type: 'audio/wav' });
    const transcription = await openai.audio.transcriptions.create({
      file,
      model: 'whisper-1',
      temperature: 0,
      prompt: 'রোগীর ভয়েস মেসেজ। Hospital patient bedside voice assistance request.',
    });
    transcript = (transcription.text || '').trim();
  } catch (err) {
    console.warn('[voice] Whisper STT skipped / failed:', err.message);
    transcript = '(Bedside Voice Recorded)';
  }

  console.log('[voice] Raw transcript:', JSON.stringify(transcript));

  if (isHallucinatedTranscript(transcript) || transcript === '(Bedside Voice Recorded)') {
    const cleanText = 'Bedside Voice Recorded';
    return {
      transcript: cleanText,
      ...ruleBasedFallback(cleanText),
      source: 'audio-player-only',
    };
  }

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Patient said exactly: "${transcript}"\nClassify only this text. Do not invent extra needs.`,
        },
      ],
    });
    const parsed = JSON.parse(completion.choices[0]?.message?.content || '{}');
    return { transcript, ...enforceBusinessRules(parsed, transcript), source: 'ai' };
  } catch (err) {
    console.error('[voice] AI classify failed:', err.message);
    return { transcript, ...ruleBasedFallback(transcript), source: 'fallback-rules' };
  }
}

export async function processVoiceText(text, openai = createOpenAIClient()) {
  const transcript = (text || '').trim();
  if (!transcript) {
    throw new Error('Empty text');
  }
  if (isHallucinatedTranscript(transcript)) {
    throw new Error('Text too short or invalid');
  }

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Patient said exactly: "${transcript}"\nClassify only this text.`,
        },
      ],
    });
    const parsed = JSON.parse(completion.choices[0]?.message?.content || '{}');
    return { transcript, ...enforceBusinessRules(parsed, transcript), source: 'ai-text' };
  } catch {
    return { transcript, ...ruleBasedFallback(transcript), source: 'fallback-rules' };
  }
}
