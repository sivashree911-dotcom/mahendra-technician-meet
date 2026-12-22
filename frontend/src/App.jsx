import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { apiRequest, setStoredToken } from './lib/api';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ImportPage from './pages/ImportPage';
import InvitationsPage from './pages/InvitationsPage';
import ScannerPage from './pages/ScannerPage';
import ReportsPage from './pages/ReportsPage';

function AppRoutes() {
  const [admin, setAdmin] = useState(null);
  const [checking, setChecking] = useState(true);
  const location = useLocation();

  useEffect(() => {
    let active = true;
    apiRequest('/api/auth/me')
      .then((data) => {
        if (active) setAdmin(data.admin);
      })
      .catch(() => {
        if (active) setAdmin(null);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during sign-out
    }
    setStoredToken('');
    setAdmin(null);
  };

  if (checking) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-slate-50 text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
        <span className="text-sm font-medium">Loading Mahendra &amp; Co. portal...</span>
      </div>
    );
  }

  // Preserve deep link (e.g. /scan?t=TOKEN) across sign-in so native QR camera scans flow straight in!
  const returnTo = `${location.pathname}${location.search}`;

  return (
    <Routes>
      <Route
        path="/login"
        element={
          admin ? (
            <Navigate to={location.state?.from || '/'} replace />
          ) : (
            <LoginPage onAuthenticated={(a) => setAdmin(a)} />
          )
        }
      />

      <Route
        element={
          admin ? (
            <Layout admin={admin} onLogout={handleLogout} />
          ) : (
            <Navigate to="/login" state={{ from: returnTo }} replace />
          )
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/invitations" element={<InvitationsPage />} />
        <Route path="/scan" element={<ScannerPage />} />
        <Route path="/reports" element={<ReportsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
