/**
 * Speech → text (Whisper, Bangla + English) → AI role assignment.
 *
 * Classification order:
 *   1) Local Ollama LLM (preferred)
 *   2) OpenAI chat model (fallback if local fails)
 *   3) Keyword rules (last resort)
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

/**
 * Speech-to-text client. Uses OpenAI Whisper (audio -> text).
 * Kept on OpenAI because it only transcribes; the reasoning LLM prefers local Ollama.
 */
export function createSttClient() {
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'unused-on-gateway',
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });
}

/**
 * Local classification LLM client (Ollama OpenAI-compatible API).
 */
export function createLlmClient() {
  return new OpenAI({
    apiKey: process.env.LOCAL_LLM_API_KEY || 'ollama-local',
    baseURL: process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434/v1',
  });
}

/**
 * Cloud OpenAI classification client (fallback when local Ollama fails).
 * Same SDK as STT — uses OPENAI_API_KEY / optional OPENAI_BASE_URL.
 */
export function createCloudLlmClient() {
  return new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'unused-on-gateway',
    baseURL: process.env.OPENAI_BASE_URL || undefined,
  });
}

const LLM_MODEL = process.env.LOCAL_LLM_MODEL || 'qwen2.5:3b-instruct';
const CLOUD_LLM_MODEL = process.env.OPENAI_CLASSIFY_MODEL || 'gpt-4o-mini';

/** Back-compat alias (older callers imported createOpenAIClient). */
export const createOpenAIClient = createSttClient;

function hasOpenAiKey() {
  const key = process.env.OPENAI_API_KEY || '';
  return Boolean(key) && !key.includes('your-key') && key !== 'unused-on-gateway';
}

async function runChatClassify(client, model, transcript) {
  const completion = await client.chat.completions.create({
    model,
    temperature: 0,
    max_tokens: 120,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: `Patient said exactly: "${transcript}"\nClassify only this text. Do not invent extra needs. Reply with JSON only.`,
      },
    ],
  });
  return JSON.parse(completion.choices[0]?.message?.content || '{}');
}

/** Classify with local Ollama. */
async function classifyWithLocalLlm(transcript, llm = createLlmClient()) {
  return runChatClassify(llm, LLM_MODEL, transcript);
}

/** Classify with OpenAI cloud model (kept as fallback). */
async function classifyWithCloudLlm(transcript, llm = createCloudLlmClient()) {
  if (!hasOpenAiKey()) {
    throw new Error('OPENAI_API_KEY not configured for cloud LLM fallback');
  }
  return runChatClassify(llm, CLOUD_LLM_MODEL, transcript);
}

/** Merge LLM JSON with keyword rules. Rules win for medical cases and when LLM says none. */
function mergeLlmWithRules(parsed, transcript) {
  const fromLlm = enforceBusinessRules(parsed, transcript);
  const fromRules = ruleBasedFallback(transcript);

  // Emergency / doctor escalation — always trust keyword rules
  if (fromRules.escalationSuggested === 'doctor') {
    return { result: enforceBusinessRules(fromRules, transcript), usedRules: true };
  }
  // Medicine, pain, nurse — rules override wrong LLM (e.g. "ওষুধ" classified as food)
  if (fromRules.entity === 'nurse' && fromLlm.entity !== 'nurse') {
    return { result: enforceBusinessRules(fromRules, transcript), usedRules: true };
  }
  // Clear food / utility requests — never drop to none if keywords match
  if (fromRules.entity === 'food' && fromLlm.entity === 'none') {
    return { result: enforceBusinessRules(fromRules, transcript), usedRules: true };
  }
  if (fromRules.entity === 'utility' && fromLlm.entity === 'none') {
    return { result: enforceBusinessRules(fromRules, transcript), usedRules: true };
  }
  if (fromLlm.entity !== 'none') {
    return { result: fromLlm, usedRules: false };
  }
  if (fromRules.entity === 'none') {
    return { result: fromLlm, usedRules: false };
  }
  return { result: enforceBusinessRules(fromRules, transcript), usedRules: true };
}

/**
 * Preferred path: local Ollama → OpenAI GPT fallback → keyword rules.
 * Returns { ...classification, source }.
 */
async function classifyTranscript(transcript, forText = false) {
  // 1) Local Ollama
  try {
    const parsed = await classifyWithLocalLlm(transcript);
    const { result, usedRules } = mergeLlmWithRules(parsed, transcript);
    if (forText) {
      return {
        ...result,
        source: usedRules ? 'local-llm-text+rules' : 'local-llm-text',
      };
    }
    return {
      ...result,
      source: usedRules ? 'local-llm+rules' : 'local-llm',
    };
  } catch (localErr) {
    console.warn('[voice] Local LLM failed — trying OpenAI fallback:', localErr.message);
  }

  // 2) OpenAI cloud (kept; not removed)
  try {
    const parsed = await classifyWithCloudLlm(transcript);
    const { result, usedRules } = mergeLlmWithRules(parsed, transcript);
    if (forText) {
      return {
        ...result,
        source: usedRules ? 'openai-text+rules' : 'openai-text',
      };
    }
    return {
      ...result,
      source: usedRules ? 'openai+rules' : 'openai',
    };
  } catch (cloudErr) {
    console.warn('[voice] OpenAI LLM fallback failed — using keyword rules:', cloudErr.message);
  }

  // 3) Keyword rules
  return { ...ruleBasedFallback(transcript), source: 'fallback-rules' };
}

/** Keep the Ollama model resident (GPU/RAM) so classification stays low-latency. */
async function pinOllamaModel() {
  const base = (process.env.LOCAL_LLM_BASE_URL || 'http://127.0.0.1:11434/v1').replace(/\/v1\/?$/, '');
  try {
    await fetch(`${base}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: LLM_MODEL,
        prompt: '',
        keep_alive: -1,
        options: { num_predict: 1 },
      }),
    });
  } catch {
    /* optional — OpenAI-compat warmup below still runs */
  }
}

/** Load model into GPU/RAM on server start so the first patient voice is fast. */
export async function warmupLocalLlm() {
  await pinOllamaModel();
  const llm = createLlmClient();
  try {
    const t0 = Date.now();
    await llm.chat.completions.create({
      model: LLM_MODEL,
      temperature: 0,
      max_tokens: 48,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: 'Patient said exactly: "hello"\nClassify only this text. Do not invent extra needs. Reply with JSON only.' },
      ],
    });
    console.log(`[voice] Local LLM ready (${LLM_MODEL}) — warmup ${Date.now() - t0}ms`);
  } catch (err) {
    console.warn(
      '[voice] Local LLM warmup failed — will use OpenAI classify fallback if key set, else keyword rules:',
      err.message,
    );
  }
  if (hasOpenAiKey()) {
    console.log(`[voice] OpenAI classify fallback ready (${CLOUD_LLM_MODEL})`);
  } else {
    console.warn('[voice] OPENAI_API_KEY missing — cloud classify fallback unavailable (Whisper STT also needs it)');
  }
}

export async function processVoiceAudio(wavBuffer, openai = createSttClient(), options = {}) {
  if (!wavBuffer || wavBuffer.length < 100) {
    throw new Error('Audio too short or empty');
  }

  // Prefer Bangla for this ward. OpenAI Whisper rejects ISO code "bn", so we
  // guide with a Bangla prompt instead of the language= field.
  const preferBangla = (options.language || process.env.WHISPER_LANGUAGE || 'bn')
    .toLowerCase()
    .startsWith('bn');
  const filename = options.filename || 'patient.wav';
  const mime =
    filename.endsWith('.webm') ? 'audio/webm'
      : filename.endsWith('.ogg') ? 'audio/ogg'
        : filename.endsWith('.m4a') || filename.endsWith('.mp4') ? 'audio/mp4'
          : filename.endsWith('.mp3') ? 'audio/mpeg'
            : 'audio/wav';

  let transcript = '';

  try {
    const file = await toFile(wavBuffer, filename, { type: mime });
    const transcription = await openai.audio.transcriptions.create({
      file,
      model: 'whisper-1',
      temperature: 0,
      prompt: preferBangla
        ? 'রোগী বাংলায় কথা বলছেন। উদাহরণ: খাবার দিন, আমার খিদে পেয়েছে, ওষুধ দরকার, নার্স ডাকো, ডাক্তার লাগবে, রুম পরিষ্কার করুন, পানি দিন, শরীর ব্যথা।'
        : 'Hospital patient bedside voice. Food, medicine, nurse, doctor, clean, water, pain, help.',
    });
    transcript = (transcription.text || '').trim();
  } catch (err) {
    console.warn('[voice] Whisper STT skipped / failed:', err.message);
    transcript = '(Bedside Voice Recorded)';
  }

  console.log('[voice] Raw transcript:', JSON.stringify(transcript), preferBangla ? `(Bangla, ${filename})` : `(${filename})`);

  if (isHallucinatedTranscript(transcript) || transcript === '(Bedside Voice Recorded)') {
    const cleanText = 'Bedside Voice Recorded';
    return {
      transcript: cleanText,
      ...ruleBasedFallback(cleanText),
      source: 'audio-player-only',
    };
  }

  const classified = await classifyTranscript(transcript, false);
  return { transcript, ...classified };
}

export async function processVoiceText(text) {
  const transcript = (text || '').trim();
  if (!transcript) {
    throw new Error('Empty text');
  }
  if (isHallucinatedTranscript(transcript)) {
    throw new Error('Text too short or invalid');
  }

  const classified = await classifyTranscript(transcript, true);
  return { transcript, ...classified };
}
