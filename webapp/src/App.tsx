import { BrowserRouter, Navigate, Route, Routes, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import RoomPage from './pages/RoomPage';
import EntityDashboardPage from './pages/EntityDashboardPage';
import StaffPage from './pages/StaffPage';
import FingerprintPage from './pages/FingerprintPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { authenticated, ready } = useAuth();

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-slate-500">Connecting…</p>
      </div>
    );
  }

  if (!authenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {/* Unprotected Route — has Nav Bar! */}
        <Route path="/login" element={<LoginPage />} />

        {/* Protected Routes */}
        <Route
          element={
            <ProtectedRoute>
              <Outlet />
            </ProtectedRoute>
          }
        >
          <Route index element={<OverviewPage />} />
          <Route path="room/:roomId" element={<RoomPage />} />
          <Route path="room/:roomId/bed/:bedId" element={<RoomPage />} />
          <Route path="entity/:entity" element={<EntityDashboardPage />} />
          <Route path="fingerprints" element={<FingerprintPage />} />
          <Route path="staff" element={<StaffPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
