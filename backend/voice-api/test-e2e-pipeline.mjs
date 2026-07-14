/**
 * End-to-end check: Whisper STT -> local Ollama classification -> role assignment
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { processVoiceAudio, processVoiceText, warmupLocalLlm } from './classify.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API = 'http://127.0.0.1:8787';
const KEY = process.env.VOICE_API_KEY || 'saline-voice-demo-key';

const TEXT_SAMPLES = [
  { text: 'আমার খুব ব্যথা হচ্ছে, ডাক্তার দরকার', expect: 'nurse' },
  { text: 'খাবার দিন, খিদে পেয়েছে', expect: 'food' },
  { text: 'রুমটা পরিষ্কার করুন', expect: 'utility' },
  { text: 'I need my medicine please', expect: 'nurse' },
  { text: 'Can I get some water', expect: 'food' },
  { text: 'হ্যালো', expect: 'none' },
];

function ok(cond, msg) {
  const pass = cond ? 'PASS' : 'FAIL';
  console.log(`  [${pass}] ${msg}`);
  return cond;
}

async function testTextDirect() {
  console.log('\n=== 1. Direct: text -> local LLM (no Whisper) ===\n');
  let passed = 0;
  for (const { text, expect } of TEXT_SAMPLES) {
    const t0 = Date.now();
    const r = await processVoiceText(text);
    const ms = Date.now() - t0;
    const entityOk = r.entity === expect || (expect === 'nurse' && r.entity === 'nurse');
    console.log(`"${text.slice(0, 40)}..."`);
    console.log(`  entity=${r.entity} (want ${expect}) sentiment=${r.sentiment} source=${r.source} ${ms}ms`);
    console.log(`  desc: ${r.description}`);
    if (r.escalationSuggested) console.log(`  escalate: ${r.escalationSuggested}`);
    if (ok(entityOk, `entity matches`)) passed++;
    if (ok(r.source.startsWith('local-llm'), `used local LLM (not pure fallback)`)) passed++;
    console.log('');
  }
  return passed;
}

async function testAudioDirect(wavPath) {
  console.log(`\n=== 2. Full pipeline: audio -> Whisper -> local LLM ===`);
  console.log(`File: ${path.basename(wavPath)} (${fs.statSync(wavPath).size} bytes)\n`);

  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.includes('your-key')) {
    console.log('  [SKIP] OPENAI_API_KEY not set — cannot test Whisper STT');
    return 0;
  }

  const buf = fs.readFileSync(wavPath);
  const t0 = Date.now();
  const r = await processVoiceAudio(buf);
  const ms = Date.now() - t0;

  console.log(`  transcript: "${r.transcript}"`);
  console.log(`  entity=${r.entity} desc=${r.description}`);
  console.log(`  sentiment=${r.sentiment} escalate=${r.escalationSuggested ?? 'null'}`);
  console.log(`  source=${r.source} total=${ms}ms`);

  let passed = 0;
  if (ok(['local-llm', 'local-llm+rules', 'fallback-rules', 'audio-player-only'].includes(r.source), 'valid source')) passed++;
  if (ok(r.entity && ['nurse', 'utility', 'food', 'none'].includes(r.entity), 'valid entity')) passed++;
  if (ok(r.transcript && r.transcript.length > 0, 'got transcript')) passed++;
  return passed;
}

async function testHttpText() {
  console.log('\n=== 3. HTTP POST /voice/text ===\n');
  const body = JSON.stringify({ text: 'আমার ওষুধ দরকার' });
  const t0 = Date.now();
  const res = await fetch(`${API}/voice/text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': KEY },
    body,
  });
  const ms = Date.now() - t0;
  const data = await res.json();
  console.log(`  status=${res.status} ${ms}ms`);
  console.log(`  ${JSON.stringify(data, null, 2)}`);
  let passed = 0;
  if (ok(res.ok && data.ok, 'HTTP ok')) passed++;
  if (ok(data.entity === 'nurse', 'Bangla medicine -> nurse')) passed++;
  if (ok(String(data.source).includes('local-llm'), 'local LLM used')) passed++;
  return passed;
}

async function testHttpVoice(wavPath) {
  console.log(`\n=== 4. HTTP POST /voice (full audio upload) ===\n`);
  const buf = fs.readFileSync(wavPath);
  const t0 = Date.now();
  const res = await fetch(`${API}/voice`, {
    method: 'POST',
    headers: {
      'Content-Type': 'audio/wav',
      'x-api-key': KEY,
      'x-bed-id': 'bed-a101',
    },
    body: buf,
  });
  const ms = Date.now() - t0;
  const data = await res.json();
  console.log(`  status=${res.status} ${ms}ms`);
  console.log(`  transcript: "${data.transcript}"`);
  console.log(`  entity=${data.entity} source=${data.source ?? 'n/a'}`);
  console.log(`  desc: ${data.description}`);
  let passed = 0;
  if (ok(res.ok && data.ok, 'HTTP ok')) passed++;
  if (ok(data.transcript, 'got transcript')) passed++;
  if (ok(data.entity, 'got entity')) passed++;
  return passed;
}

async function main() {
  console.log('Voice pipeline E2E check');
  console.log('========================');
  await warmupLocalLlm();

  let total = 0;
  total += await testTextDirect();

  const recDir = path.join(__dirname, 'recordings');
  const latest = path.join(recDir, 'latest.wav');
  if (fs.existsSync(latest)) {
    total += await testAudioDirect(latest);
    total += await testHttpVoice(latest);
  }

  try {
    total += await testHttpText();
  } catch (e) {
    console.log(`  [FAIL] HTTP text test: ${e.message} — is voice API running? (npm start)`);
  }

  console.log('\n========================');
  console.log(`Checks passed: ${total}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
