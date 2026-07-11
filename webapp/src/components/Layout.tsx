import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import ConnectionStatus from './ConnectionStatus';
import { useAuth } from '../context/AuthContext';
import { useDevices } from '../hooks/useDevices';
import { DEMO_DEVICE_ID } from '../lib/firebase';

const navItems = [
  { to: '/', label: 'Overview', end: true },
  { to: '/entity/nurse', label: 'Live Tasks' },
  { to: '/fingerprints', label: 'Fingerprint Actions' },
  { to: '/staff', label: 'Management' },
];

export default function Layout() {
  const { authenticated, displayName, role, logout } = useAuth();
  const { anyOnline, devices } = useDevices();
  const primaryDevice = devices.find((d) => d.id === DEMO_DEVICE_ID) ?? devices[0];
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-teal-50/30 to-slate-100">
      <header className="sticky top-0 z-40 border-b border-teal-900/10 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-teal-700 text-sm font-bold text-white shadow-md shadow-teal-600/20">
              SS
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-teal-700">
                Smart Saline Stand
              </p>
              <h1 className="text-sm font-semibold text-slate-900 sm:text-base">
                Hospital Monitor
              </h1>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-teal-50 text-teal-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <ConnectionStatus
              online={anyOnline}
              deviceId={primaryDevice?.id ?? DEMO_DEVICE_ID}
            />
            {authenticated && (
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium text-slate-800">{displayName}</p>
                <p className="text-xs capitalize text-slate-500">{role}</p>
              </div>
            )}

            {/* The 3-Dot Dropdown Menu in the corner */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen(!menuOpen)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 transition shadow-sm focus:outline-none"
                title="Navigation Menu"
              >
                <span className="text-xl font-bold leading-none select-none">⋮</span>
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-48 rounded-2xl bg-white p-2 shadow-xl border border-slate-100 ring-1 ring-black/5 z-50 animate-in fade-in slide-in-from-top-3 duration-150">
                    <nav className="flex flex-col gap-0.5">
                      {navItems.map((item) => (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          onClick={() => setMenuOpen(false)}
                          className={({ isActive }) =>
                            `rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                              isActive
                                ? 'bg-teal-50 text-teal-800'
                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`
                          }
                        >
                          {item.label}
                        </NavLink>
                      ))}
                      {authenticated ? (
                        <>
                          <hr className="my-1.5 border-slate-100" />
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              logout();
                            }}
                            className="w-full text-left rounded-xl px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                          >
                            Sign out
                          </button>
                        </>
                      ) : (
                        <>
                          <hr className="my-1.5 border-slate-100" />
                          <div className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-teal-600">
                            Monitor Mode
                          </div>
                        </>
                      )}
                    </nav>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
