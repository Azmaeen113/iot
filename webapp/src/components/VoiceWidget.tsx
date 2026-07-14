import { useCallback, useRef, useState } from 'react';
import { classifyVoiceRequest, patientConfirmationEntity } from '../lib/voiceClassifier';
import { createTask, publishVoiceMessage } from '../lib/db';
import type { EntityType } from '../types';

interface VoiceWidgetProps {
  bedId: string;
}

const VOICE_API_URL = import.meta.env.VITE_VOICE_API_URL || 'http://localhost:8787';
const VOICE_API_KEY = import.meta.env.VITE_VOICE_API_KEY || 'saline-voice-demo-key';

type PipelineResult = {
  ok?: boolean;
  transcript?: string;
  entity?: string;
  description?: string;
  escalationSuggested?: 'doctor' | null;
  sentiment?: string;
  source?: string;
  error?: string;
};

type Phase = 'idle' | 'listening' | 'processing';

interface SpeechRec extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecEvent) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

interface SpeechRecEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } } & { length: number }>;
}

function getSpeechRecognitionCtor(): (new () => SpeechRec) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function normalizeEntity(entity: string | undefined): EntityType | 'none' {
  if (entity === 'nurse' || entity === 'utility' || entity === 'food' || entity === 'none') return entity;
  if (entity === 'doctor') return 'nurse';
  return 'none';
}

export default function VoiceWidget({ bedId }: VoiceWidgetProps) {
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [interim, setInterim] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);

  const recognitionRef = useRef<SpeechRec | null>(null);
  const finalTextRef = useRef('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const tickRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const shouldProcessOnEndRef = useRef(false);
  const bedIdRef = useRef(bedId);
  bedIdRef.current = bedId;

  const clearTick = () => {
    if (tickRef.current != null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };

  const saveResult = useCallback(async (transcript: string, pipeline: PipelineResult | null) => {
    const trimmed = transcript.trim();
    if (!trimmed || trimmed === 'Bedside Voice Recorded') {
      setResultMsg('No speech detected. Speak again, upload audio, or type your request.');
      return;
    }

    const rules = classifyVoiceRequest(trimmed);
    let entity = normalizeEntity(pipeline?.entity);
    let description = (pipeline?.description || rules.description || trimmed).trim();
    let escalationSuggested = pipeline?.escalationSuggested ?? rules.escalationSuggested;
    let sentiment = pipeline?.sentiment || rules.sentiment || 'Neutral';
    let source = pipeline?.source || 'fallback-rules';

    if (entity === 'none' && rules.entity !== 'none') {
      entity = rules.entity;
      description = rules.description;
      escalationSuggested = rules.escalationSuggested;
      sentiment = rules.sentiment;
      source = `${source}+rules`;
    }
    if (rules.escalationSuggested === 'doctor') {
      entity = 'nurse';
      escalationSuggested = 'doctor';
    }

    if (entity === 'none') {
      await publishVoiceMessage({
        bedId: bedIdRef.current,
        transcript: trimmed,
        entity: 'none',
        description,
        sentiment,
      });
      setResultMsg(`Heard: "${trimmed}"\nNo staff task.\nSource: ${source}`);
    } else {
      await createTask({
        bedId: bedIdRef.current,
        entity,
        description,
        source: 'voice',
        escalationSuggested: escalationSuggested === 'doctor' ? 'doctor' : null,
        transcript: trimmed,
        sentiment,
      });
      setResultMsg(
        `Heard: "${trimmed}"\n→ ${entity.toUpperCase()} task created` +
          (escalationSuggested ? ` (escalate→${escalationSuggested})` : '') +
          `\n${patientConfirmationEntity(entity)} team notified.\nSource: ${source}`,
      );
    }
    setText(trimmed);
  }, []);

  const classifyText = useCallback(
    async (trimmed: string) => {
      setPhase('processing');
      setHint('Local LLM classifying…');
      setResultMsg(null);
      try {
        const res = await fetch(`${VOICE_API_URL}/voice/text`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': VOICE_API_KEY },
          body: JSON.stringify({ text: trimmed }),
        });
        const data = res.ok ? ((await res.json()) as PipelineResult) : null;
        await saveResult(trimmed, data);
        setHint(null);
      } catch (e) {
        // Offline LLM fallback via local rules
        await saveResult(trimmed, null);
        setHint(null);
        if (e instanceof Error) {
          setResultMsg((prev) => `${prev || ''}\n(Note: voice-api text call failed: ${e.message})`);
        }
      } finally {
        setPhase('idle');
      }
    },
    [saveResult],
  );

  const uploadBlob = useCallback(
    async (blob: Blob, filename: string) => {
      setPhase('processing');
      setHint('Whisper + local LLM…');
      setResultMsg(null);
      try {
        const res = await fetch(`${VOICE_API_URL}/voice`, {
          method: 'POST',
          headers: {
            'Content-Type': blob.type || 'application/octet-stream',
            'x-api-key': VOICE_API_KEY,
            'x-audio-filename': filename,
            'x-stt-lang': 'bn',
            'x-skip-firebase': '1',
            'x-bed-id': bedIdRef.current,
          },
          body: blob,
        });
        const data = (await res.json()) as PipelineResult;
        if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
        await saveResult((data.transcript || '').trim(), data);
        setHint(null);
      } catch (e) {
        setHint(null);
        setResultMsg(`Upload failed: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        setPhase('idle');
      }
    },
    [saveResult],
  );

  const onStartClick = () => {
    setResultMsg(null);
    setInterim('');
    finalTextRef.current = '';
    shouldProcessOnEndRef.current = false;

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setResultMsg(
        'Live speech needs Chrome/Edge.\nUse Upload audio file, or type your Bangla request and Send.',
      );
      return;
    }

    try {
      recognitionRef.current?.abort();
    } catch {
      /* ignore */
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'bn-BD'; // Bangla — change to en-US if you speak English

    recognition.onstart = () => {
      setPhase('listening');
      setHint('Listening (Bangla) — speak now, then press Stop recording');
      startedAtRef.current = Date.now();
      setSecs(0);
      clearTick();
      tickRef.current = window.setInterval(() => {
        setSecs(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 200);
    };

    recognition.onresult = (event: SpeechRecEvent) => {
      let finalChunk = finalTextRef.current;
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalChunk += `${piece} `;
        else interimChunk += piece;
      }
      finalTextRef.current = finalChunk;
      setInterim((finalChunk + interimChunk).trim());
      setText((finalChunk + interimChunk).trim());
    };

    recognition.onerror = (event) => {
      clearTick();
      setPhase('idle');
      setHint(null);
      const err = event.error || 'unknown';
      if (err === 'not-allowed') {
        setResultMsg('Speech mic blocked. Allow microphone for localhost:5173, then retry.');
      } else if (err === 'no-speech') {
        setResultMsg('No speech heard. Press Start, speak louder, then Stop.');
      } else if (err === 'network') {
        setResultMsg(
          'Browser speech needs internet (Google STT).\nUse Upload audio file (offline Whisper on your API), or type + Send.',
        );
      } else {
        setResultMsg(`Speech error: ${err}. Try Upload audio file or type + Send.`);
      }
    };

    recognition.onend = () => {
      clearTick();
      recognitionRef.current = null;
      const spoken = finalTextRef.current.trim();
      setInterim(spoken);
      setText(spoken);
      setPhase('idle');
      setHint(null);

      if (shouldProcessOnEndRef.current) {
        shouldProcessOnEndRef.current = false;
        if (spoken) void classifyText(spoken);
        else setResultMsg('No transcript captured. Speak again, or type / upload.');
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      // If onstart never fires, surface that quickly
      window.setTimeout(() => {
        if (recognitionRef.current === recognition && phase !== 'listening') {
          // still waiting — Chrome sometimes delays onstart
          setHint('Starting speech recognition… speak after the status becomes Listening');
        }
      }, 300);
    } catch (e) {
      setPhase('idle');
      setResultMsg(`Could not start speech: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const onStopClick = () => {
    const rec = recognitionRef.current;
    if (!rec) {
      setResultMsg('Not listening. Press Start recording first.');
      return;
    }
    shouldProcessOnEndRef.current = true;
    setHint('Stopping… classifying with local LLM');
    try {
      rec.stop();
    } catch {
      try {
        rec.abort();
      } catch {
        /* ignore */
      }
      setPhase('idle');
      const spoken = (finalTextRef.current || interim || text).trim();
      if (spoken) void classifyText(spoken);
    }
  };

  const listening = phase === 'listening';
  const processing = phase === 'processing';
  const speechOk = !!getSpeechRecognitionCtor();

  return (
    <div className="rounded-2xl border-2 border-indigo-400 bg-white p-5 shadow-lg">
      <h3 className="text-xl font-bold text-slate-900">Voice test</h3>
      <p className="mt-1 text-sm text-slate-600">
        Live mic uses <strong>browser Bangla speech</strong> → local LLM (works when Chrome getUserMedia hangs).
        Whisper file upload still available below.
      </p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onStartClick}
          disabled={!speechOk || listening || processing}
          className="min-h-[72px] flex-1 cursor-pointer rounded-2xl bg-emerald-600 px-4 py-5 text-xl font-extrabold text-white shadow-lg hover:bg-emerald-700 disabled:opacity-50"
        >
          {listening ? 'Listening…' : 'Start recording'}
        </button>
        <button
          type="button"
          onClick={onStopClick}
          disabled={processing || !listening}
          className={`min-h-[72px] flex-1 cursor-pointer rounded-2xl px-4 py-5 text-xl font-extrabold text-white shadow-lg disabled:opacity-50 ${
            listening ? 'bg-red-600 hover:bg-red-700 animate-pulse' : 'bg-slate-500'
          }`}
        >
          {listening ? `Stop recording (${secs}s)` : 'Stop recording'}
        </button>
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
        <div className="font-semibold">
          Status:{' '}
          {phase === 'idle' && 'Idle — press Start recording'}
          {phase === 'listening' && `Listening (${secs}s) — speak Bangla now`}
          {phase === 'processing' && 'Processing with local LLM…'}
        </div>
        {interim && (
          <p className="mt-1 text-base text-slate-900" lang="bn">
            Live: “{interim}”
          </p>
        )}
      </div>

      {hint && (
        <p className="mt-3 rounded-xl bg-indigo-50 px-3 py-2 text-center text-sm font-semibold text-indigo-800">
          {hint}
        </p>
      )}

      <button
        type="button"
        disabled={phase !== 'idle'}
        onClick={() => fileRef.current?.click()}
        className="mt-4 w-full min-h-[52px] rounded-2xl border-2 border-indigo-400 bg-indigo-50 px-4 py-3 text-base font-bold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40"
      >
        Upload audio file (Whisper path)
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.webm,.wav,.mp3,.m4a,.ogg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void uploadBlob(f, `patient.${f.name.split('.').pop() || 'wav'}`);
          e.target.value = '';
        }}
      />

      <div className="mt-4 flex gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={phase !== 'idle'}
          placeholder='Or type: "খাবার দিন"'
          className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={() => void classifyText(text.trim())}
          disabled={phase !== 'idle' || !text.trim()}
          className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
        >
          Send
        </button>
      </div>

      {!speechOk && (
        <p className="mt-2 text-xs text-amber-700">
          Browser speech unavailable — use Upload audio or type + Send.
        </p>
      )}

      {resultMsg && (
        <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          {resultMsg}
        </pre>
      )}
    </div>
  );
}
