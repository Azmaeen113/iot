import { useEffect, useState } from 'react';
import ConnectionStatus from './components/ConnectionStatus';
import SalineGauge from './components/SalineGauge';
import { useSaline, useBed } from './hooks/useSaline';
import { useDevice } from './hooks/useDevice';
import { DEMO_BED_ID, DEMO_DEVICE_ID, ensureAuth } from './lib/firebase';

function statusBadge(status: string) {
  const map: Record<string, { label: string; cls: string }> = {
    active: { label: 'Normal', cls: 'bg-emerald-100 text-emerald-800' },
    low: { label: 'Low saline', cls: 'bg-red-100 text-red-800 animate-pulse' },
    empty: { label: 'Empty', cls: 'bg-red-100 text-red-800 animate-pulse' },
    none: { label: 'No data', cls: 'bg-slate-100 text-slate-600' },
  };
  const s = map[status] ?? map.none;
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-medium ${s.cls}`}>{s.label}</span>
  );
}

export default function App() {
  const { saline, loading, error } = useSaline();
  const bed = useBed();
  const { device, online } = useDevice();
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    ensureAuth().then(() => setAuthReady(true)).catch(console.error);
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-teal-700">
              Saline Stand Monitor
            </p>
            <h1 className="text-xl font-semibold text-slate-900">Live Weight Demo</h1>
          </div>
          <ConnectionStatus online={online} deviceId={DEMO_DEVICE_ID} />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        {!authReady || loading ? (
          <div className="rounded-2xl bg-white p-12 text-center shadow-sm ring-1 ring-slate-200">
            <p className="text-slate-500">Connecting to Firebase…</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
            <p className="font-medium">Waiting for data</p>
            <p className="mt-1 text-sm">{error}</p>
            <p className="mt-3 text-sm text-amber-800">
              Make sure the ESP32 is powered, on WiFi, and writing to{' '}
              <code className="rounded bg-amber-100 px-1">beds/{DEMO_BED_ID}/saline</code>
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-200/80">
            <div className="border-b border-slate-100 bg-gradient-to-r from-teal-700 to-teal-600 px-6 py-5 text-white">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-teal-100">
                    {bed?.roomId?.replace('-', ' ').toUpperCase() ?? 'ROOM'} · Bed{' '}
                    {bed?.bedNumber ?? 'A-101'}
                  </p>
                  <h2 className="text-2xl font-semibold">
                    {bed?.patient?.name ?? 'Patient'}
                  </h2>
                  <p className="mt-1 text-sm text-teal-100/90">
                    {bed?.patient?.prescription ?? 'Saline monitoring active'}
                  </p>
                </div>
                {statusBadge(saline.status)}
              </div>
            </div>

            <div className="flex flex-col items-center px-6 py-10">
              <SalineGauge
                percent={saline.percentRemaining}
                grams={saline.currentWeightGrams}
                status={saline.status}
              />

              <dl className="mt-8 grid w-full max-w-sm grid-cols-2 gap-4 text-sm">
                <div className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-slate-500">Initial bag</dt>
                  <dd className="text-lg font-semibold text-slate-800">
                    {saline.initialWeightGrams} g
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-slate-500">Last updated</dt>
                  <dd className="text-lg font-semibold text-slate-800">
                    {saline.lastUpdated ? new Date(saline.lastUpdated).toLocaleTimeString() : '—'}
                  </dd>
                </div>
              </dl>
            </div>

            {device && (
              <div className="border-t border-slate-100 bg-slate-50 px-6 py-3 text-xs text-slate-500">
                Firmware {device.firmwareVersion} · WiFi{' '}
                {device.wifiConnected ? 'connected' : 'disconnected'} · Heartbeat every ~10s
              </div>
            )}
          </div>
        )}

        <p className="mt-6 text-center text-xs text-slate-400">
          Place weight on the load cell — the gauge updates every ~2 seconds via Firebase Realtime
          Database.
        </p>
      </main>
    </div>
  );
}
