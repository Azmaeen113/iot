/**
 * Quick smoke test for local Ollama classification.
 * Usage: node test-local-llm.mjs
 */
import 'dotenv/config';
import { processVoiceText } from './classify.js';

const samples = [
  'আমার খুব ব্যথা হচ্ছে, ডাক্তার দরকার',
  'খাবার দিন, খিদে পেয়েছে',
  'রুমটা পরিষ্কার করুন',
  'I need my medicine please',
];

console.log('Testing local LLM classification...\n');

for (const text of samples) {
  const start = Date.now();
  const result = await processVoiceText(text);
  const ms = Date.now() - start;
  console.log(`Input:  ${text}`);
  console.log(`Result: entity=${result.entity} sentiment=${result.sentiment} source=${result.source} (${ms}ms)`);
  console.log(`Desc:   ${result.description}`);
  if (result.escalationSuggested) console.log(`Escalate: ${result.escalationSuggested}`);
  console.log('');
}
