import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useStaff } from '../hooks/useStaff';
import { ENTITY_LABELS, type StaffRole } from '../types';
import { addStaff, deleteStaff } from '../lib/db';

export default function StaffPage() {
  const { staff, loading, error } = useStaff();

  // Add Staff form states
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('nurse');
  const [specialty, setSpecialty] = useState('');
  const [fingerprintId, setFingerprintId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleAddStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormMsg(null);

    const fId = parseInt(fingerprintId);
    if (!name.trim()) {
      setFormMsg({ type: 'error', text: 'Name is required.' });
      return;
    }
    if (isNaN(fId) || fId <= 0 || fId > 127) {
      setFormMsg({ type: 'error', text: 'Fingerprint ID must be a valid number between 1 and 127.' });
      return;
    }

    setIsSubmitting(true);
    try {
      await addStaff({
        name: name.trim(),
        role,
        specialty: specialty.trim() || undefined,
        fingerprintId: fId,
      });
      setFormMsg({ type: 'success', text: `Successfully registered profile for ${name}!` });
      setName('');
      setSpecialty('');
      setFingerprintId('');
    } catch (err) {
      setFormMsg({ type: 'error', text: 'Failed to create profile: ' + String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const chartData = useMemo(() => {
    const roles: StaffRole[] = ['doctor', 'nurse', 'utility', 'food'];
    return roles.flatMap((r) =>
      staff
        .filter((s) => s.role === r)
        .map((s) => ({
          name: s.name.split(' ')[0],
          fullName: s.name,
          role: ENTITY_LABELS[r],
          tasksCompleted: s.stats.tasksCompleted,
          avgResponse: s.stats.avgResponseTimeSeconds,
        })),
    );
  }, [staff]);

  const doctors = useMemo(() => staff.filter((s) => s.role === 'doctor'), [staff]);
  const nurses = useMemo(() => staff.filter((s) => s.role === 'nurse'), [staff]);
  const foods = useMemo(() => staff.filter((s) => s.role === 'food'), [staff]);
  const utilities = useMemo(() => staff.filter((s) => s.role === 'utility'), [staff]);

  if (loading) {
    return (
      <div className="rounded-2xl bg-white p-12 text-center shadow-sm ring-1 ring-slate-200">
        <p className="text-slate-500">Loading staff data…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <p className="font-medium">Could not load staff</p>
        <p className="mt-1 text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-slate-900">Hospital Staff & Management</h2>
        <p className="mt-1 text-sm text-slate-500">
          Admit new staff entities, assign fingerprint sensor IDs, and track performance.
        </p>
      </div>

      {/* Top section: Performance Chart */}
      <div className="mb-8 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Tasks completed by staff members
        </h3>
        {chartData.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No staff data yet</p>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip
                contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }}
                formatter={(value, name) => [
                  value,
                  name === 'tasksCompleted' ? 'Tasks completed' : 'Avg response (s)',
                ]}
                labelFormatter={(_, payload) => {
                  const item = payload?.[0]?.payload;
                  return item ? `${item.fullName} (${item.role})` : '';
                }}
              />
              <Bar dataKey="tasksCompleted" fill="#0d9488" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Column 1: Add New Entity Form */}
        <div className="lg:col-span-1">
          <div className="sticky top-20 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <span>👤</span> Add Staff Profile
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Create a profile for Doctors, Nurses, Food, or Utility staff.
            </p>

            <form onSubmit={handleAddStaffSubmit} className="mt-6 space-y-4">
              {formMsg && (
                <div
                  className={`rounded-xl px-4 py-2.5 text-xs font-medium ${
                    formMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
                >
                  {formMsg.text}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dr. Tasnim Ara"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Role / Entity
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as StaffRole)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 bg-white shadow-sm focus:border-teal-500 focus:outline-none"
                >
                  <option value="doctor">🩺 Doctor</option>
                  <option value="nurse">🏥 Nurse</option>
                  <option value="food">🍏 Food Service</option>
                  <option value="utility">🔧 Utility & Support</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Specialty / Department (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cardiology, Pediatrics"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Fingerprint ID (1 - 127)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  max="127"
                  placeholder="e.g. 12"
                  value={fingerprintId}
                  onChange={(e) => setFingerprintId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2 text-sm text-slate-900 shadow-sm focus:border-teal-500 focus:outline-none"
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  Must match the index saved in the hardware sensor.
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-4 w-full rounded-xl bg-teal-600 py-2.5 text-xs font-semibold text-white shadow-md shadow-teal-600/10 hover:bg-teal-700 transition disabled:opacity-50"
              >
                {isSubmitting ? 'Registering...' : 'Register Profile'}
              </button>
            </form>
          </div>
        </div>

        {/* Column 2 & 3: Categorized Staff Views */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Doctors Section */}
          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h3 className="mb-4 text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="text-violet-600">🩺</span> Doctors
            </h3>
            {doctors.length === 0 ? (
              <p className="text-center text-xs py-4 text-slate-400">No doctors registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-slate-600 uppercase font-semibold">
                      <th className="px-4 py-2">Name</th>
                      <th className="px-4 py-2">Specialty</th>
                      <th className="px-4 py-2">Fingerprint ID</th>
                      <th className="px-4 py-2 text-right">Tasks Done</th>
                      <th className="px-4 py-2 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doctors.map((d) => (
                      <tr key={d.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 font-medium text-slate-900">{d.name}</td>
                        <td className="px-4 py-2.5 text-slate-500">{d.specialty || 'General'}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-600">{d.fingerprintId}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{d.stats.tasksCompleted}</td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={async () => {
                              if (confirm(`Delete doctor profile for ${d.name}?`)) {
                                try {
                                  await deleteStaff(d.id);
                                } catch (err) {
                                  alert('Failed to delete staff: ' + String(err));
                                }
                              }
                            }}
                            className="rounded-lg hover:bg-red-50 text-red-600 p-1 text-sm transition"
                            title="Delete Profile"
                          >
                            🗑️
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Nurses Section */}
          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h3 className="mb-4 text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="text-sky-600">🏥</span> Nurses
            </h3>
            {nurses.length === 0 ? (
              <p className="text-center text-xs py-4 text-slate-400">No nurses registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-slate-600 uppercase font-semibold">
                      <th className="px-4 py-2">Name</th>
                      <th className="px-4 py-2">Department</th>
                      <th className="px-4 py-2">Fingerprint ID</th>
                      <th className="px-4 py-2 text-right">Tasks Done</th>
                      <th className="px-4 py-2 text-right">Avg Response</th>
                      <th className="px-4 py-2 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nurses.map((n) => (
                      <tr key={n.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 font-medium text-slate-900">{n.name}</td>
                        <td className="px-4 py-2.5 text-slate-500">{n.specialty || 'General Duty'}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-600">{n.fingerprintId}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{n.stats.tasksCompleted}</td>
                        <td className="px-4 py-2.5 text-right text-slate-600">{n.stats.avgResponseTimeSeconds > 0 ? `${n.stats.avgResponseTimeSeconds}s` : '—'}</td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={async () => {
                              if (confirm(`Delete nurse profile for ${n.name}?`)) {
                                try {
                                  await deleteStaff(n.id);
                                } catch (err) {
                                  alert('Failed to delete staff: ' + String(err));
                                }
                              }
                            }}
                            className="rounded-lg hover:bg-red-50 text-red-600 p-1 text-sm transition"
                            title="Delete Profile"
                          >
                            🗑️
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Food Service Section */}
          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h3 className="mb-4 text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="text-emerald-600">🍏</span> Food Service
            </h3>
            {foods.length === 0 ? (
              <p className="text-center text-xs py-4 text-slate-400">No food service staff registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-slate-600 uppercase font-semibold">
                      <th className="px-4 py-2">Name</th>
                      <th className="px-4 py-2">Fingerprint ID</th>
                      <th className="px-4 py-2 text-right">Tasks Done</th>
                      <th className="px-4 py-2 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {foods.map((f) => (
                      <tr key={f.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 font-medium text-slate-900">{f.name}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-600">{f.fingerprintId}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{f.stats.tasksCompleted}</td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={async () => {
                              if (confirm(`Delete food service staff profile for ${f.name}?`)) {
                                try {
                                  await deleteStaff(f.id);
                                } catch (err) {
                                  alert('Failed to delete staff: ' + String(err));
                                }
                              }
                            }}
                            className="rounded-lg hover:bg-red-50 text-red-600 p-1 text-sm transition"
                            title="Delete Profile"
                          >
                            🗑️
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Utility Section */}
          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <h3 className="mb-4 text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="text-amber-600">🔧</span> Utility & Support
            </h3>
            {utilities.length === 0 ? (
              <p className="text-center text-xs py-4 text-slate-400">No utility staff registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50 text-slate-600 uppercase font-semibold">
                      <th className="px-4 py-2">Name</th>
                      <th className="px-4 py-2">Fingerprint ID</th>
                      <th className="px-4 py-2 text-right">Tasks Done</th>
                      <th className="px-4 py-2 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {utilities.map((u) => (
                      <tr key={u.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 font-medium text-slate-900">{u.name}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-600">{u.fingerprintId}</td>
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{u.stats.tasksCompleted}</td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={async () => {
                              if (confirm(`Delete utility staff profile for ${u.name}?`)) {
                                try {
                                  await deleteStaff(u.id);
                                } catch (err) {
                                  alert('Failed to delete staff: ' + String(err));
                                }
                              }
                            }}
                            className="rounded-lg hover:bg-red-50 text-red-600 p-1 text-sm transition"
                            title="Delete Profile"
                          >
                            🗑️
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
