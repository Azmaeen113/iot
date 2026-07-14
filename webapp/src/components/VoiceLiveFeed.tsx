import { ENTITY_LABELS, ENTITY_COLORS, type EntityType } from '../types';
import { useVoiceMessages } from '../hooks/useVoiceMessages';
import { useMemo, useState } from 'react';

function entityBadge(entity: EntityType | 'none') {
  if (entity === 'none') {
    return (
      <span className="inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white bg-slate-500">
        None
      </span>
    );
  }
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white ${ENTITY_COLORS[entity]}`}
    >
      {ENTITY_LABELS[entity]}
    </span>
  );
}

/** Voice API origin for local dashboard playback (always reachable on this PC). */
function voiceApiOrigin(): string {
  const fromEnv = (import.meta.env.VITE_VOICE_API_URL as string | undefined)?.trim();
  if (fromEnv) {
    try {
      const u = new URL(fromEnv);
      return `${u.protocol}//${u.host}`;
    } catch {
      /* fall through */
    }
  }
  return 'http://localhost:8787';
}

/**
 * Rewrite Firebase audioUrl (may point at an old LAN IP) to this PC's voice-api.
 * Keeps the /recordings/... path so unique rec_*.wav files still play.
 */
function resolvePlayableUrl(stored?: string | null): string {
  const origin = voiceApiOrigin();
  if (!stored) return `${origin}/recordings/latest.wav?t=${Date.now()}`;
  try {
    const u = new URL(stored);
    if (u.pathname.includes('/recordings/')) {
      return `${origin}${u.pathname}${u.search || ''}`;
    }
  } catch {
    /* relative / broken */
  }
  if (stored.startsWith('/recordings/')) return `${origin}${stored}`;
  return stored;
}

function AudioPlayer({ src, label }: { src: string; label?: string }) {
  const [err, setErr] = useState<string | null>(null);
  const playUrl = useMemo(() => resolvePlayableUrl(src), [src]);

  return (
    <div className="rounded-xl bg-slate-900 p-3 shadow-inner">
      {label && (
        <p className="mb-1.5 text-xs font-semibold text-teal-300">{label}</p>
      )}
      <audio
        key={playUrl}
        controls
        preload="auto"
        className="w-full h-9"
        src={playUrl}
        onError={() =>
          setErr(
            `Cannot load audio. Is voice-api running at ${voiceApiOrigin()}?`,
          )
        }
        onLoadedData={() => setErr(null)}
      />
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <a
          href={playUrl}
          target="_blank"
          rel="noreferrer"
          className="text-[11px] text-teal-400 hover:underline"
        >
          Open WAV ↗
        </a>
        {err ? (
          <span className="text-[11px] text-amber-300">{err}</span>
        ) : (
          <span className="text-[10px] text-slate-400">Turn PC volume up if silent</span>
        )}
      </div>
    </div>
  );
}

export default function VoiceLiveFeed() {
  const { messages, loading, latest } = useVoiceMessages(15);
  const latestUrl =
    latest?.audioUrl ||
    (latest as unknown as { playbackUrl?: string } | undefined)?.playbackUrl ||
    `${voiceApiOrigin()}/recordings/latest.wav`;

  return (
    <section className="rounded-2xl border border-teal-100 bg-white shadow-sm ring-1 ring-slate-200/80">
      <div className="border-b border-slate-100 px-5 py-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">লাইভ ভয়েস / Live Bedside Voice</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Recorded audio playback & AI transcription from bedside mic
          </p>
        </div>

        <a
          href={`${voiceApiOrigin()}/debug`}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg bg-teal-50 border border-teal-200 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 transition"
        >
          🎙️ Audio Server Debugger →
        </a>
      </div>

      {latest && (
        <div className="border-b border-teal-50 bg-gradient-to-r from-teal-50/80 to-white px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-700">
              Latest Bedside Capture
            </p>
            {latest.rawPeak !== undefined && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  latest.rawPeak > 100
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                Peak Amplitude: {latest.rawPeak}{' '}
                {latest.rawPeak > 100 ? '✓' : '(Quiet/Silent)'}
              </span>
            )}
          </div>

          <div className="mt-3">
            <AudioPlayer
              src={latestUrl}
              label="🔊 Bedside Voice Audio Recording:"
            />
          </div>

          <p className="mt-4 text-xl font-medium leading-relaxed text-slate-900" lang="bn">
            “{latest.transcript || '—'}”
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            {entityBadge(latest.entity)}
            {latest.sentiment && (
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  latest.sentiment === 'Urgent' || latest.sentiment === 'Pain/Discomfort'
                    ? 'bg-rose-100 text-rose-800'
                    : latest.sentiment === 'Anxious' || latest.sentiment === 'Frustrated'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-100 text-slate-800'
                }`}
              >
                {latest.sentiment}
              </span>
            )}
            <span>→ {latest.description}</span>
            {latest.escalationSuggested === 'doctor' && (
              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-medium text-violet-800">
                Escalate to doctor
              </span>
            )}
          </div>

          <p className="mt-2.5 text-xs text-slate-400">
            Bed {latest.bedNumber || latest.bedId} ·{' '}
            {latest.createdAt ? new Date(latest.createdAt).toLocaleString() : ''}
          </p>
        </div>
      )}

      <div className="max-h-80 space-y-3 overflow-y-auto px-5 py-4">
        {loading && <p className="text-sm text-slate-400">Loading audio log…</p>}
        {!loading && messages.length === 0 && (
          <p className="text-sm text-slate-400">
            No voice recordings yet. Hold the tactical switch on ESP32 (GPIO 10), speak into the
            mic, and release.
          </p>
        )}
        {messages.map((m) => (
          <article
            key={m.id}
            className="rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"
          >
            {m.audioUrl && (
              <div className="mb-2">
                <AudioPlayer src={m.audioUrl} />
              </div>
            )}

            <div className="flex items-start justify-between gap-2">
              <p className="text-base font-medium text-slate-900" lang="bn">
                “{m.transcript || '(empty)'}”
              </p>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              {entityBadge(m.entity)}
              {m.sentiment && (
                <span
                  className={`inline-flex rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                    m.sentiment === 'Urgent' || m.sentiment === 'Pain/Discomfort'
                      ? 'bg-rose-100 text-rose-800'
                      : m.sentiment === 'Anxious' || m.sentiment === 'Frustrated'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {m.sentiment}
                </span>
              )}
              <span>→ {m.description}</span>
              <span className="text-slate-300">·</span>
              <span>{m.bedNumber || m.bedId}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
