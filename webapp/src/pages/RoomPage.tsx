import { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import SalineGauge from '../components/SalineGauge';
import EntityChip from '../components/EntityChip';
import VoiceWidget from '../components/VoiceWidget';
import BedCard from '../components/BedCard';
import { useBeds } from '../hooks/useBeds';
import { useTasks } from '../hooks/useTasks';
import { useDevices } from '../hooks/useDevices';
import { startTareCommand, startCalibrateCommand, startSetActiveCommand, addPatientAndBed, deletePatient } from '../lib/db';
import { DEMO_DEVICE_ID } from '../lib/firebase';
import type { EntityType } from '../types';

function statusBadge(status: string, percent: number) {
  if (status === 'inactive' || status === 'off')
    return { label: 'Inactive / Done', cls: 'bg-slate-100 text-slate-800' };
  if (status === 'measuring')
    return { label: 'Measuring Baseline (4s)...', cls: 'bg-teal-100 text-teal-800 animate-pulse' };
  if (status === 'empty' || percent <= 0)
    return { label: 'Empty', cls: 'bg-red-100 text-red-800' };
  if (status === 'low' || percent < 5)
    return { label: 'Critical', cls: 'bg-red-100 text-red-800 animate-pulse' };
  if (percent < 15) return { label: 'Low saline', cls: 'bg-amber-100 text-amber-800' };
  return { label: 'Normal', cls: 'bg-emerald-100 text-emerald-800' };
}

export default function RoomPage() {
  const { roomId, bedId } = useParams<{ roomId: string; bedId?: string }>();
  const navigate = useNavigate();
  const [showAddPatientModal, setShowAddPatientModal] = useState(false);
  const [newBedNumber, setNewBedNumber] = useState('');
  const [newPatientName, setNewPatientName] = useState('');
  const [newDiseaseType, setNewDiseaseType] = useState('');
  const [newPrescription, setNewPrescription] = useState('');
  const [isSubmittingPatient, setIsSubmittingPatient] = useState(false);

  const handleAddPatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId) return;
    if (!newBedNumber.trim() || !newPatientName.trim()) {
      alert('Bed/Seat Number and Patient Name are required.');
      return;
    }
    setIsSubmittingPatient(true);
    try {
      await addPatientAndBed(roomId, newBedNumber, {
        name: newPatientName,
        diseaseType: newDiseaseType,
        prescription: newPrescription,
      });
      setShowAddPatientModal(false);
      setNewBedNumber('');
      setNewPatientName('');
      setNewDiseaseType('');
      setNewPrescription('');
    } catch (err) {
      alert('Failed to admit patient: ' + String(err));
    } finally {
      setIsSubmittingPatient(false);
    }
  };

  const { rooms, loading, getBed } = useBeds();
  const { pendingCountForBedEntity } = useTasks();
  const { getDeviceForBed, devices } = useDevices();

  const [isTaring, setIsTaring] = useState(false);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [showCalModal, setShowCalModal] = useState(false);
  const [knownWeightInput, setKnownWeightInput] = useState('500');
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const room = rooms.find((r) => r.roomId === roomId);

  if (loading) {
    return <p className="text-slate-500">Loading room…</p>;
  }

  if (!room) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200">
        <p className="text-slate-600">Room not found</p>
        <Link to="/" className="mt-4 inline-block text-sm text-teal-700 hover:underline">
          ← Back to overview
        </Link>
      </div>
    );
  }

  if (bedId) {
    const bed = getBed(bedId);
    if (!bed || bed.roomId !== roomId) {
      return (
        <div className="rounded-2xl bg-white p-8 text-center ring-1 ring-slate-200">
          <p className="text-slate-600">Bed not found in this room</p>
          <Link to={`/room/${roomId}`} className="mt-4 inline-block text-sm text-teal-700 hover:underline">
            ← Back to room
          </Link>
        </div>
      );
    }

    const badge = statusBadge(bed.saline.status, bed.saline.percentRemaining);
    const device = getDeviceForBed(bed.id) ?? devices[0];
    const targetDeviceId = device?.id ?? DEMO_DEVICE_ID;
    const entities: EntityType[] = ['doctor', 'nurse', 'utility', 'food'];

    const handleTare = async () => {
      setIsTaring(true);
      setActionMessage({
        type: 'info',
        text: '⚖️ Zeroing scale... Tare command sent to ESP32 board.',
      });
      setTimeout(() => setIsTaring(false), 3000);

      try {
        await startTareCommand(targetDeviceId);
        setActionMessage({
          type: 'success',
          text: '✅ Scale tared successfully! Current weight reset to 0.0g.',
        });
      } catch (e) {
        setActionMessage({ type: 'error', text: `Failed to tare: ${String(e)}` });
        setIsTaring(false);
      }
    };

    const handleStartCalibration = async () => {
      const weight = parseFloat(knownWeightInput);
      if (isNaN(weight) || weight <= 0) {
        alert('Please enter a valid weight in grams (e.g. 500)');
        return;
      }

      setShowCalModal(false);
      setIsCalibrating(true);
      setActionMessage({
        type: 'info',
        text: `📐 ESP32 observing weight for 5 seconds... Keep ${weight}g weight steady on scale!`,
      });

      // 6-second timer to cover 5s observation + network update
      setTimeout(() => {
        setIsCalibrating(false);
        setActionMessage({
          type: 'success',
          text: `✅ Calibration complete! Scale calibrated for ${weight}g weight.`,
        });
      }, 6500);

      try {
        await startCalibrateCommand(targetDeviceId, weight);
      } catch (e) {
        setActionMessage({ type: 'error', text: `Failed calibration: ${String(e)}` });
        setIsCalibrating(false);
      }
    };

    const handleToggleActive = async () => {
      // Treat none/off/inactive as "not monitoring" so Activate actually turns it on
      const currentlyInactive =
        bed.saline.status === 'inactive' ||
        bed.saline.status === 'off' ||
        bed.saline.status === 'none';
      const nextActive = currentlyInactive;
      setActionMessage({
        type: 'info',
        text: nextActive
          ? '🟢 Activating saline monitoring sensor...'
          : '🔴 Stopping saline monitoring sensor...',
      });
      try {
        await startSetActiveCommand(targetDeviceId, nextActive);
        setActionMessage({
          type: 'success',
          text: nextActive
            ? '✅ Saline sensor activated! ESP32 will start measuring.'
            : '✅ Saline sensor deactivated. Saline marked as done/inactive.',
        });
      } catch (e) {
        setActionMessage({ type: 'error', text: `Failed to toggle active state: ${String(e)}` });
      }
    };

    const handleDeleteBed = async () => {
      if (confirm(`Are you sure you want to discharge patient ${bed.patient.name} and delete bed seat ${bed.bedNumber}?`)) {
        try {
          await deletePatient(bed.id);
          navigate(`/room/${roomId}`);
        } catch (err) {
          alert('Failed to delete bed seat: ' + String(err));
        }
      }
    };

    return (
      <div>
        <Link
          to={`/room/${roomId}`}
          className="mb-4 inline-flex items-center text-sm text-teal-700 hover:underline"
        >
          ← {roomId.replace('-', ' ')}
        </Link>

        {actionMessage && (
          <div
            className={`mb-4 flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium border shadow-sm ${
              actionMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : actionMessage.type === 'error'
                ? 'bg-red-50 text-red-900 border-red-200'
                : 'bg-teal-50 text-teal-900 border-teal-200'
            }`}
          >
            <span>{actionMessage.text}</span>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="ml-4 text-xs font-bold opacity-70 hover:opacity-100"
            >
              ✕ Dismiss
            </button>
          </div>
        )}

        <div className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-200/80">
          <div className="border-b border-slate-100 bg-gradient-to-r from-teal-700 to-teal-600 px-6 py-5 text-white">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-teal-100">
                  {roomId.replace('-', ' ')} · Bed {bed.bedNumber}
                </p>
                <h2 className="text-2xl font-semibold">{bed.patient.name}</h2>
                <p className="mt-1 text-sm text-teal-100/90">{bed.patient.diseaseType}</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-medium ${badge.cls}`}>
                {badge.label}
              </span>
            </div>
          </div>

          <div className="grid gap-8 p-6 lg:grid-cols-2">
            <div className="flex flex-col items-center">
              <SalineGauge
                percent={bed.saline.percentRemaining}
                grams={bed.saline.currentWeightGrams}
                status={bed.saline.status}
              />

              {/* Load Cell Online Action Buttons */}
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleActive()}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50 transition flex items-center gap-1.5 ${
                    bed.saline.status === 'inactive' || bed.saline.status === 'off' || bed.saline.status === 'none'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {bed.saline.status === 'inactive' || bed.saline.status === 'off' || bed.saline.status === 'none' ? '🟢 Activate Saline' : '🔴 Stop Saline (Deactivate)'}
                </button>

                <button
                  type="button"
                  disabled={isTaring || isCalibrating || bed.saline.status === 'inactive' || bed.saline.status === 'off' || bed.saline.status === 'none'}
                  onClick={() => void handleTare()}
                  className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-slate-900 disabled:opacity-50 transition flex items-center gap-1.5"
                >
                  {isTaring ? (
                    <>
                      <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Zeroing...
                    </>
                  ) : (
                    '⚖️ Set Weight to 0g (Tare)'
                  )}
                </button>

                <button
                  type="button"
                  disabled={isCalibrating || isTaring || bed.saline.status === 'inactive'}
                  onClick={() => setShowCalModal(true)}
                  className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50 transition flex items-center gap-1.5"
                >
                  {isCalibrating ? (
                    <>
                      <svg className="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Observing (5s)...
                    </>
                  ) : (
                    '📐 Calibrate Scale'
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleDeleteBed()}
                  className="rounded-xl border border-red-200 bg-red-50 text-red-700 px-4 py-2 text-xs font-semibold hover:bg-red-100 transition flex items-center gap-1.5"
                >
                  🗑️ Discharge & Delete Bed
                </button>
              </div>

              <dl className="mt-6 grid w-full grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-slate-500">Prescription</dt>
                  <dd className="mt-1 font-medium text-slate-800">{bed.patient.prescription}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-slate-500">Admitted</dt>
                  <dd className="mt-1 font-medium text-slate-800">
                    {bed.patient.admittedAt
                      ? new Date(bed.patient.admittedAt).toLocaleDateString()
                      : '—'}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-slate-500">Initial bag</dt>
                  <dd className="mt-1 font-medium text-slate-800">
                    {bed.saline.initialWeightGrams} g
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-slate-500">Last updated</dt>
                  <dd className="mt-1 font-medium text-slate-800">
                    {bed.saline.lastUpdated
                      ? new Date(bed.saline.lastUpdated).toLocaleTimeString()
                      : '—'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="space-y-6">
              <div>
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                  Entity status
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {entities.map((entity) => (
                    <EntityChip
                      key={entity}
                      entity={entity}
                      lit={bed.entityLEDs[entity]}
                      pendingCount={pendingCountForBedEntity(bed.id, entity)}
                    />
                  ))}
                </div>
              </div>

              {bed.lastVoice?.transcript && (
                <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-700">
                    Last bedside voice
                  </p>
                  <p className="mt-2 text-lg font-medium text-slate-900" lang="bn">
                    “{bed.lastVoice.transcript}”
                  </p>
                  <p className="mt-1 text-sm text-slate-600">{bed.lastVoice.description}</p>
                </div>
              )}

              <VoiceWidget bedId={bed.id} />
            </div>
          </div>

          {device && (
            <div className="border-t border-slate-100 bg-slate-50 px-6 py-3 text-xs text-slate-500 flex justify-between items-center">
              <span>
                Device {device.id} · Firmware {device.firmwareVersion} ·{' '}
                {device.online ? (
                  <span className="text-emerald-600 font-bold">🟢 Online</span>
                ) : (
                  <span className="text-amber-600 font-bold">🟡 Offline</span>
                )}
              </span>
              <span>HX711 DOUT: GPIO 4 · SCK: GPIO 2</span>
            </div>
          )}
        </div>

        {/* Known Weight Calibration Modal */}
        {showCalModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
              <h3 className="text-lg font-bold text-slate-900">📐 Calibrate Load Sensor</h3>
              <p className="mt-1 text-xs text-slate-500">
                Place a known reference weight (e.g., 500ml saline bottle = 500g) on the sensor platform. The ESP32 will observe and average readings for 5 seconds.
              </p>

              <div className="mt-4">
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Known Reference Weight (Grams):
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={knownWeightInput}
                  onChange={(e) => setKnownWeightInput(e.target.value)}
                  placeholder="e.g. 500"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-base font-bold text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCalModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartCalibration()}
                  className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 transition"
                >
                  🚀 Start 5-Sec Calibration
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <Link to="/" className="mb-4 inline-flex items-center text-sm text-teal-700 hover:underline">
        ← Hospital overview
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{room.roomId.replace('-', ' ')}</h2>
          <p className="text-sm text-slate-500">{room.beds.length} beds in this room</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddPatientModal(true)}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-teal-600/20 hover:from-teal-700 hover:to-teal-800 transition"
        >
          <span>➕</span> Add Patient
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {room.beds.map((bed) => (
          <div key={bed.id} className="relative group">
            <BedCard bed={bed} />
            <button
              type="button"
              onClick={async (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (confirm(`Are you sure you want to discharge patient ${bed.patient.name} and delete bed seat ${bed.bedNumber}?`)) {
                  try {
                    await deletePatient(bed.id);
                  } catch (err) {
                    alert('Failed to delete bed seat: ' + String(err));
                  }
                }
              }}
              className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-600 p-1.5 z-10"
              title="Delete Bed & Patient"
            >
              <span className="text-sm">🗑️</span>
            </button>
          </div>
        ))}
      </div>

      {showAddPatientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-lg font-bold text-slate-900">➕ Add Patient & Allocate Seat</h3>
            <p className="mt-1 text-xs text-slate-500">
              Create a new bedside saline stand / seat and assign patient details.
            </p>

            <form onSubmit={handleAddPatientSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Bed / Seat Number (e.g. Bed A103)
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Bed A103"
                  value={newBedNumber}
                  onChange={(e) => setNewBedNumber(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Patient Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Azmaeen Kabir"
                  value={newPatientName}
                  onChange={(e) => setNewPatientName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Disease / Condition
                </label>
                <input
                  type="text"
                  placeholder="e.g. Severe Dehydration"
                  value={newDiseaseType}
                  onChange={(e) => setNewDiseaseType(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Prescription Details
                </label>
                <textarea
                  placeholder="e.g. Normal Saline 1000ml, 80ml/hr"
                  value={newPrescription}
                  onChange={(e) => setNewPrescription(e.target.value)}
                  rows={2}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddPatientModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPatient}
                  className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 transition disabled:opacity-50"
                >
                  {isSubmittingPatient ? 'Adding...' : 'Admit Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
