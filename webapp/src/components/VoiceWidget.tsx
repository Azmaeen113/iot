import { useCallback, useEffect, useRef, useState } from 'react';
import { classifyVoiceRequest, patientConfirmationEntity } from '../lib/voiceClassifier';
import { createTask, publishVoiceMessage } from '../lib/db';

interface VoiceWidgetProps {
  bedId: string;
}

// Web Speech API — best in Chrome; Safari/Firefox support is limited.
// Text fallback is provided for those browsers.
interface SpeechRecognitionEvent {
  results: { [index: number]: { [index: number]: { transcript: string } } };
}

interface SpeechRecognitionInstance extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  }
}

export default function VoiceWidget({ bedId }: VoiceWidgetProps) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    !!(window.SpeechRecognition || window.webkitSpeechRecognition);

  const submitRequest = useCallback(
    async (input: string) => {
      const trimmed = input.trim();
      if (!trimmed) return;
      setBusy(true);
      setMessage(null);
      try {
        const classification = classifyVoiceRequest(trimmed);
        if (classification.entity === 'none') {
          await publishVoiceMessage({
            bedId,
            transcript: trimmed,
            entity: 'none',
            description: classification.description,
            sentiment: classification.sentiment,
          });
          setMessage(`শুনেছি: “${trimmed}” (কোন কাজ বরাদ্দ করা হয়নি)`);
        } else {
          await createTask({
            bedId,
            entity: classification.entity,
            description: classification.description,
            source: 'voice',
            escalationSuggested: classification.escalationSuggested,
            transcript: trimmed,
            sentiment: classification.sentiment,
          });
          setMessage(
            `শুনেছি: “${trimmed}” — ${patientConfirmationEntity(classification.entity)} টিমকে জানানো হয়েছে।`,
          );
        }
        setText('');
      } catch {
        setMessage('Something went wrong. Please try again or call the nurse station.');
      } finally {
        setBusy(false);
      }
    },
    [bedId],
  );

  const startListening = () => {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const transcript = event.results[0][0].transcript;
      setText(transcript);
      void submitRequest(transcript);
    };

    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setListening(false);
  };

  useEffect(() => {
    return () => recognitionRef.current?.stop();
  }, []);

  return (
    <div className="rounded-2xl border border-teal-100 bg-gradient-to-br from-white to-teal-50/50 p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-100 text-teal-700">
          <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z"
              clipRule="evenodd"
            />
          </svg>
        </div>
        <div>
          <h3 className="font-semibold text-slate-900">Request assistance</h3>
          <p className="text-xs text-slate-500">
            Primary: bedside mic on ESP32. This is a browser fallback for demos.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        {speechSupported && (
          <button
            type="button"
            onClick={listening ? stopListening : startListening}
            disabled={busy}
            className={`flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-medium transition ${
              listening
                ? 'bg-red-500 text-white shadow-lg shadow-red-500/30 animate-pulse'
                : 'bg-teal-600 text-white shadow-md shadow-teal-600/20 hover:bg-teal-700'
            } disabled:opacity-50`}
          >
            {listening ? 'Listening…' : 'Tap to speak'}
          </button>
        )}

        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submitRequest(text);
          }}
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Or type your request here…"
            className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-900 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      </div>

      {!speechSupported && (
        <p className="mt-2 text-xs text-amber-700">
          Voice input works best in Chrome. Use the text field on this browser.
        </p>
      )}

      {message && (
        <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {message}
        </p>
      )}
    </div>
  );
}
