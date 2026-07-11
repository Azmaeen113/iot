import { useEffect, useMemo, useState } from 'react';
import { useStaff } from '../hooks/useStaff';
import { useDevices } from '../hooks/useDevices';
import { useBeds } from '../hooks/useBeds';
import {
  clearFingerprintEnroll,
  clearFingerprintTest,
  clearClearAllFingerprints,
  startFingerprintEnroll,
  startFingerprintTest,
  startClearAllFingerprints,
  updateStaffFingerprintId,
  setAllLEDs,
  triggerBuzzerTest,
} from '../lib/db';
import { DEMO_DEVICE_ID } from '../lib/firebase';
import { ENTITY_LABELS, ENTITY_COLORS, type StaffWithId } from '../types';

export default function FingerprintPage() {
  const { staff, loading, error } = useStaff();
  const { devices, anyOnline } = useDevices();
  const { beds } = useBeds();

  const device = devices.find((d) => d.id === DEMO_DEVICE_ID) ?? devices[0];
  const deviceId = device?.id ?? DEMO_DEVICE_ID;
  const targetBedId = device?.bedId ?? beds[0]?.id ?? 'bed-a101';

  const enroll = device?.enrollCommand;
  const testCmd = device?.testCommand;
  const clearCmd = device?.clearCommand;

  const [busyId, setBusyId] = useState<string | null>(null);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [isTestingBuzzer, setIsTestingBuzzer] = useState(false);
  const [localIds, setLocalIds] = useState<Record<string, number>>({});
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Automatically reset clear button loading state when command finishes or clears
  useEffect(() => {
    if (!clearCmd?.active) {
      setIsClearingAll(false);
    }
  }, [clearCmd?.active]);

  const rows = useMemo(() => {
    return [...staff].sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  }, [staff]);

  const getId = (s: StaffWithId) => localIds[s.id] ?? s.fingerprintId ?? 1;

  const saveId = async (s: StaffWithId) => {
    const fid = getId(s);
    setBusyId(s.id);
    setStatusMessage(null);
    try {
      await updateStaffFingerprintId(s.id, fid);
      setStatusMessage({
        type: 'success',
        text: `Saved Fingerprint Slot ID #${fid} for ${s.name}`,
      });
    } catch (e) {
      setStatusMessage({ type: 'error', text: `Failed to save ID: ${String(e)}` });
    } finally {
      setBusyId(null);
    }
  };

  const handleStartEnroll = async (s: StaffWithId) => {
    const fid = getId(s);
    setBusyId(s.id);
    setStatusMessage(null);
    try {
      await updateStaffFingerprintId(s.id, fid);
      await startFingerprintEnroll({
        deviceId,
        staffId: s.id,
        staffName: s.name,
        fingerprintId: fid,
      });
      setStatusMessage({
        type: 'info',
        text: `⏳ Enrollment started for ${s.name} (Slot #${fid}). Watch ESP32 sensor light up: place finger, remove, and place again. Single beep will sound on success.`,
      });
    } catch (e) {
      setStatusMessage({ type: 'error', text: `Error starting enroll: ${String(e)}` });
    } finally {
      setBusyId(null);
    }
  };

  const handleStartTest = async (s: StaffWithId) => {
    const fid = getId(s);
    setBusyId(s.id);
    setStatusMessage(null);
    try {
      await updateStaffFingerprintId(s.id, fid);
      await startFingerprintTest({
        deviceId,
        staffId: s.id,
        staffName: s.name,
        fingerprintId: fid,
      });
      setStatusMessage({
        type: 'info',
        text: `🔍 Testing fingerprint for ${s.name} (Slot #${fid}). Scan finger on physical sensor now...`,
      });
    } catch (e) {
      setStatusMessage({ type: 'error', text: `Error starting test: ${String(e)}` });
    } finally {
      setBusyId(null);
    }
  };

  const handleClearAllFingerprints = async () => {
    if (
      !window.confirm(
        '⚠️ Are you sure you want to WIPE & CLEAR ALL stored fingerprints from sensor memory?\nThe hardware buzzer will sound for 4 seconds upon completion.',
      )
    ) {
      return;
    }
    setIsClearingAll(true);
    setStatusMessage({
      type: 'info',
      text: '⌛ Sending Clear command to ESP32... All sensor slots are being erased. (Buzzer will beep for 4 seconds)',
    });

    // Auto-reset clear button state after 4.5 seconds
    setTimeout(() => setIsClearingAll(false), 4500);

    try {
      await startClearAllFingerprints(deviceId);
    } catch (e) {
      setStatusMessage({ type: 'error', text: `Error clearing fingerprints: ${String(e)}` });
      setIsClearingAll(false);
    }
  };

  const handleTestBuzzer = async () => {
    setIsTestingBuzzer(true);
    setStatusMessage({
      type: 'info',
      text: '🔊 Sent 1-second buzzer beep command to ESP32 board!',
    });
    setTimeout(() => setIsTestingBuzzer(false), 1200);

    try {
      await triggerBuzzerTest(deviceId);
    } catch (e) {
      setStatusMessage({ type: 'error', text: `Error testing buzzer: ${String(e)}` });
      setIsTestingBuzzer(false);
    }
  };

  const handleToggleAllLEDs = async (turnOn: boolean) => {
    try {
      await setAllLEDs(targetBedId, turnOn);
      setStatusMessage({
        type: 'success',
        text: turnOn ? '💡 All 4 LEDs (Doctor, Nurse, Utility, Food) turned ON' : '🔌 All 4 LEDs turned OFF',
      });
    } catch (e) {
      setStatusMessage({ type: 'error', text: `Error toggling LEDs: ${String(e)}` });
    }
  };

  if (loading) return <p className="text-slate-500">Loading staff records…</p>;
  if (error) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header & Top Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Fingerprint & Hardware Testing</h2>
          <p className="mt-1 text-sm text-slate-500">
            Manage staff fingerprint slots, enroll fingers live, test verification scans, and test hardware LEDs & buzzer.
          </p>
        </div>

        {/* Quick Hardware Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* 1-Second Buzzer Test Button */}
          <button
            type="button"
            disabled={isTestingBuzzer}
            onClick={() => void handleTestBuzzer()}
            className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-purple-700 disabled:opacity-50 transition flex items-center gap-1.5"
          >
            {isTestingBuzzer ? (
              <>
                <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                Beeping...
              </>
            ) : (
              '🔊 Test Buzzer (1 Sec)'
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleAllLEDs(true)}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-600 transition"
          >
            💡 Turn ON All 4 LEDs
          </button>

          <button
            type="button"
            onClick={() => void handleToggleAllLEDs(false)}
            className="rounded-xl bg-slate-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 transition"
          >
            🔌 Turn OFF LEDs
          </button>

          <button
            type="button"
            disabled={isClearingAll}
            onClick={() => void handleClearAllFingerprints()}
            className="rounded-xl border border-red-300 bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-50 transition flex items-center gap-1.5"
          >
            {isClearingAll ? (
              <>
                <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                Clearing Sensor...
              </>
            ) : (
              '🗑️ Clear All Stored Fingerprints'
            )}
          </button>
        </div>
      </div>

      {/* Real-time Status Alert Banner */}
      {statusMessage && (
        <div
          className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium shadow-sm border ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : statusMessage.type === 'error'
              ? 'bg-red-50 text-red-900 border-red-200'
              : 'bg-teal-50 text-teal-900 border-teal-200'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="ml-4 text-xs font-bold opacity-70 hover:opacity-100"
          >
            ✕ Dismiss
          </button>
        </div>
      )}

      {/* Device Connection & Command Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        {/* Hardware Status */}
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hardware Status</p>
          <p className="mt-1 font-semibold text-slate-900">{deviceId}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className={`inline-block h-3 w-3 rounded-full animate-pulse ${anyOnline ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            <span className={`text-xs font-bold ${anyOnline ? 'text-emerald-700' : 'text-amber-700'}`}>
              {anyOnline ? '🟢 ESP32 Online & Connected' : '🟡 ESP32 Offline (Check Board Power)'}
            </span>
          </div>
        </div>

        {/* Enroll Command Card */}
        <div className={`rounded-2xl p-4 shadow-sm ring-1 transition ${
          enroll?.status === 'success'
            ? 'bg-emerald-50 ring-emerald-300'
            : enroll?.status === 'failed'
            ? 'bg-red-50 ring-red-300'
            : enroll?.active
            ? 'bg-teal-50 ring-teal-300'
            : 'bg-white ring-slate-200'
        }`}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Enroll Status</p>
            {enroll?.active && (
              <button
                type="button"
                onClick={() => void clearFingerprintEnroll(deviceId)}
                className="text-xs text-red-600 hover:underline font-bold"
              >
                Cancel
              </button>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            {enroll?.active && (
              <svg className="animate-spin h-4 w-4 text-teal-600" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
            <p className="font-bold capitalize text-slate-900">{enroll?.status ?? 'Idle'}</p>
          </div>
          <p className="mt-1 text-xs text-slate-700">{enroll?.message || 'Ready to enroll staff fingerprint'}</p>
        </div>

        {/* Verification / Test Command Card */}
        <div className={`rounded-2xl p-4 shadow-sm ring-1 transition ${
          testCmd?.status === 'verified'
            ? 'bg-emerald-50 ring-emerald-300'
            : testCmd?.status === 'failed'
            ? 'bg-red-50 ring-red-300'
            : testCmd?.status === 'waiting_finger'
            ? 'bg-amber-50 ring-amber-300'
            : 'bg-white ring-slate-200'
        }`}>
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Scan Test Result</p>
            {testCmd?.active && (
              <button
                type="button"
                onClick={() => void clearFingerprintTest(deviceId)}
                className="text-xs text-red-600 hover:underline font-bold"
              >
                Clear
              </button>
            )}
          </div>
          <div className="mt-1 flex items-center gap-2">
            {testCmd?.active && testCmd?.status === 'waiting_finger' && (
              <svg className="animate-spin h-4 w-4 text-amber-600" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
            <p className={`font-bold capitalize ${
              testCmd?.status === 'verified'
                ? 'text-emerald-800'
                : testCmd?.status === 'failed'
                ? 'text-red-800'
                : 'text-slate-900'
            }`}>
              {testCmd?.status === 'verified' ? '✅ VERIFIED MATCH!' : testCmd?.status === 'failed' ? '❌ FAILED' : testCmd?.status ?? 'Idle'}
            </p>
          </div>
          <p className="mt-1 text-xs text-slate-700">{testCmd?.message || 'Click Test Fingerprint on any staff member'}</p>
        </div>
      </div>

      {/* Clear Command Status Banner if active */}
      {clearCmd?.active && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-center justify-between shadow-sm">
          <div>
            <p className="font-bold flex items-center gap-2">
              <svg className="animate-spin h-4 w-4 text-amber-700" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              Clearing All Fingerprints from Sensor...
            </p>
            <p className="mt-1 text-xs text-amber-800">{clearCmd.message}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void clearClearAllFingerprints(deviceId);
              setIsClearingAll(false);
            }}
            className="rounded-lg bg-amber-200 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-300 transition"
          >
            Dismiss Status
          </button>
        </div>
      )}

      {/* Staff Table across all entities */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="border-b border-slate-100 bg-slate-50/80 px-5 py-4 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Hospital Staff (All Entities)</h3>
            <p className="text-xs text-slate-500">Doctor, Nurse, Utility, Food staff fingerprint assignment</p>
          </div>
          <span className="text-xs font-semibold text-slate-500">{rows.length} Staff Enrolled</span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
              <tr>
                <th className="px-5 py-3">Staff Name</th>
                <th className="px-5 py-3">Entity / Role</th>
                <th className="px-5 py-3">Fingerprint Slot ID</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s) => {
                const isBusy = busyId === s.id;
                const fid = getId(s);
                return (
                  <tr key={s.id} className="hover:bg-slate-50/60 transition">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{s.name}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-white ${
                          ENTITY_COLORS[s.role] || 'bg-slate-500'
                        }`}
                      >
                        {ENTITY_LABELS[s.role] || s.role}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={127}
                          value={fid}
                          onChange={(e) =>
                            setLocalIds((prev) => ({
                              ...prev,
                              [s.id]: Math.max(1, Math.min(127, Number(e.target.value) || 1)),
                            }))
                          }
                          className="w-20 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-800 shadow-sm focus:border-teal-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void saveId(s)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition"
                        >
                          Save ID
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {/* Enable / Enroll Fingerprint button */}
                        <button
                          type="button"
                          disabled={isBusy || !anyOnline}
                          onClick={() => void handleStartEnroll(s)}
                          className="rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50 transition flex items-center gap-1"
                        >
                          ☝️ Enroll Fingerprint
                        </button>

                        {/* Test / Verify Fingerprint button beside Enroll */}
                        <button
                          type="button"
                          disabled={isBusy || !anyOnline}
                          onClick={() => void handleStartTest(s)}
                          className="rounded-lg border border-teal-600 bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50 transition flex items-center gap-1"
                        >
                          🔍 Test Fingerprint
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Guide / Instructions */}
      <div className="rounded-2xl bg-slate-900 p-6 text-slate-100 shadow-lg">
        <h4 className="font-bold text-teal-400 text-lg">🔊 Hardware Testing & Buzzer Guide</h4>
        <ol className="mt-3 list-decimal space-y-2.5 pl-5 text-sm text-slate-300">
          <li>
            <strong className="text-white">Test Buzzer (1 Sec):</strong> Click <em className="text-purple-300">🔊 Test Buzzer (1 Sec)</em> at the top to test your physical buzzer on <strong className="text-teal-300">GPIO 21</strong>. It will sound a crisp 1-second test beep.
          </li>
          <li>
            <strong className="text-white">Clear All Stored Fingerprints:</strong> Click <em className="text-red-300">Clear All Stored Fingerprints</em>. The sensor database will be emptied and the <strong className="text-amber-300">Buzzer will beep continuously for 4 seconds</strong>.
          </li>
          <li>
            <strong className="text-white">Enroll Fingerprint:</strong> Click <em className="text-teal-300">Enroll Fingerprint</em> beside any staff member. Place finger on sensor when prompted, remove, and place again. A <strong className="text-emerald-300">single short beep</strong> will sound on success.
          </li>
          <li>
            <strong className="text-white">Test Fingerprint (Verify):</strong> Click <em className="text-teal-300">Test Fingerprint</em> and scan finger on sensor. The web app will display whether it matches, and a <strong className="text-emerald-300">single short beep</strong> will sound.
          </li>
        </ol>
      </div>
    </div>
  );
}
