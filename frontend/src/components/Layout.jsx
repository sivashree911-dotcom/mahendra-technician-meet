import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FileSpreadsheet,
  MailCheck,
  QrCode,
  FileBarChart2,
  LogOut,
  Menu,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/import', label: 'Excel Import', icon: FileSpreadsheet },
  { to: '/invitations', label: 'Invitations', icon: MailCheck },
  { to: '/scan', label: 'QR Scanner', icon: QrCode },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
];

export default function Layout({ admin, onLogout }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await onLogout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between bg-brand-700 text-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 shrink-0 rounded-xl bg-white/15 flex items-center justify-center font-extrabold text-sm">
            M&amp;C
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm truncate">Mahendra &amp; Co.</div>
            <div className="text-[11px] text-brand-100 truncate">Technician Meet 2026</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <NavLink
            to="/scan"
            className="inline-flex items-center gap-1.5 rounded-lg bg-white text-brand-800 px-3 py-1.5 text-xs font-bold shadow-sm"
          >
            <QrCode className="h-4 w-4" />
            Scan
          </NavLink>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="p-2 rounded-lg hover:bg-white/10"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-[1px]"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-10 h-screen w-64 shrink-0 bg-brand-800 text-white flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-white text-brand-800 flex items-center justify-center font-extrabold text-sm shadow">
              M&amp;C
            </div>
            <div className="min-w-0">
              <div className="font-bold text-base leading-tight truncate">Mahendra &amp; Co.</div>
              <div className="text-xs text-brand-200 truncate">மகேந்திரா &amp; கோ</div>
            </div>
          </div>
          <div className="mt-3 rounded-lg bg-white/10 px-3 py-2 text-[11px] text-brand-100">
            <div className="font-semibold text-white">Technician Meet 2026</div>
            <div>26.12.2026 • 11:00 AM</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-white text-brand-800 shadow-sm font-semibold'
                    : 'text-brand-100 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10">
          <div className="px-3 py-2 mb-2 rounded-lg bg-white/5">
            <div className="text-xs font-semibold text-white truncate">{admin?.name || 'Admin'}</div>
            <div className="text-[11px] text-brand-200 truncate">{admin?.email}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-brand-100 hover:bg-white/10 hover:text-white transition"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        <Outlet />
      </main>
    </div>
  );
}
