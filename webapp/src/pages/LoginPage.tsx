import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth, ROLE_NAMES } from '../context/AuthContext';
import type { UserRole } from '../types';

const ROLES: { role: UserRole; description: string; icon: string }[] = [
  { role: 'nurse', description: 'Monitor beds, respond to patient requests', icon: '🩺' },
  { role: 'doctor', description: 'Review escalated cases and prescriptions', icon: '👨‍⚕️' },
  { role: 'utility', description: 'Housekeeping and room maintenance tasks', icon: '🧹' },
  { role: 'food', description: 'Meal and beverage service requests', icon: '🍽️' },
  { role: 'admin', description: 'Full overview and staff accountability', icon: '📊' },
];

export default function LoginPage() {
  const { authenticated, ready, login } = useAuth();
  const [loading, setLoading] = useState<UserRole | null>(null);

  if (authenticated) return <Navigate to="/" replace />;

  const handleLogin = async (role: UserRole) => {
    setLoading(role);
    try {
      await login(role);
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 px-4">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-teal-600 text-2xl font-bold text-white shadow-xl shadow-teal-500/30">
            SS
          </div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Smart Saline Stand</h1>
          <p className="mt-2 text-teal-200/80">Hospital monitoring & staff accountability</p>
        </div>

        <div className="rounded-2xl bg-white/95 p-6 shadow-2xl backdrop-blur sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">Continue as</h2>
          <p className="mt-1 text-sm text-slate-500">
            Demo mode — select a role to enter the dashboard
          </p>

          {!ready ? (
            <p className="mt-8 text-center text-sm text-slate-400">Connecting to Firebase…</p>
          ) : (
            <div className="mt-6 space-y-2">
              {ROLES.map(({ role, description, icon }) => (
                <button
                  key={role}
                  type="button"
                  disabled={!!loading}
                  onClick={() => handleLogin(role)}
                  className="flex w-full items-center gap-4 rounded-xl border border-slate-200 px-4 py-3 text-left transition hover:border-teal-300 hover:bg-teal-50/50 disabled:opacity-50"
                >
                  <span className="text-2xl">{icon}</span>
                  <div className="flex-1">
                    <p className="font-medium text-slate-900">{ROLE_NAMES[role]}</p>
                    <p className="text-xs text-slate-500">{description}</p>
                  </div>
                  {loading === role && (
                    <span className="text-xs text-teal-600">Signing in…</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-teal-300/60">
          iot-project-f9851 · Realtime monitoring demo
        </p>
      </div>
    </div>
  );
}
