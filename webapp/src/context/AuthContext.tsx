import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { ensureAuth } from '../lib/firebase';
import type { UserRole } from '../types';

const STORAGE_KEY = 'saline-stand-demo-user';

interface DemoUser {
  role: UserRole;
  displayName: string;
}

interface AuthContextValue {
  ready: boolean;
  authenticated: boolean;
  role: UserRole | null;
  displayName: string;
  login: (role: UserRole, displayName?: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ROLE_NAMES: Record<UserRole, string> = {
  nurse: 'Nurse',
  doctor: 'Dr. Patel',
  utility: 'Utility Staff',
  food: 'Food Services',
  admin: 'Administrator',
};

function loadStoredUser(): DemoUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DemoUser;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<DemoUser | null>(loadStoredUser);

  useEffect(() => {
    ensureAuth()
      .then(() => setReady(true))
      .catch(console.error);
  }, []);

  const login = useCallback(async (role: UserRole, displayName?: string) => {
    await ensureAuth();
    const demoUser: DemoUser = {
      role,
      displayName: displayName ?? ROLE_NAMES[role],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(demoUser));
    setUser(demoUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ready,
        authenticated: !!user,
        role: user?.role ?? null,
        displayName: user?.displayName ?? '',
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export { ROLE_NAMES };
