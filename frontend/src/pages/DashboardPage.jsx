import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  Percent,
  Search,
  RefreshCw,
  FileSpreadsheet,
  QrCode,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

export default function DashboardPage() {
  const [technicians, setTechnicians] = useState([]);
  const [stats, setStats] = useState({ total: 0, present: 0, absent: 0, percentage: 0 });
  const [recentlyScanned, setRecentlyScanned] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (statusFilter !== 'ALL') params.set('status', statusFilter);

        const [listRes, statsRes] = await Promise.all([
          apiRequest(`/api/technicians?${params.toString()}`),
          apiRequest('/api/technicians/stats'),
        ]);
        setTechnicians(listRes.technicians || []);
        setStats(statsRes.stats || listRes.stats || { total: 0, present: 0, absent: 0, percentage: 0 });
        setRecentlyScanned(statsRes.recentlyScanned || []);
      } catch (err) {
        setError(err.message || 'Failed to load dashboard data.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [search, statusFilter]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  // Auto-refresh live attendance every 15 seconds while dashboard is open
  useEffect(() => {
    const interval = setInterval(() => {
      loadData({ silent: true });
    }, 15000);
    return () => clearInterval(interval);
  }, [loadData]);

  const kpis = [
    {
      label: 'Total Registered',
      value: stats.total,
      icon: Users,
      accent: 'bg-slate-100 text-slate-700',
      valueColor: 'text-slate-900',
    },
    {
      label: 'Total Present',
      value: stats.present,
      icon: UserCheck,
      accent: 'bg-emerald-100 text-emerald-700',
      valueColor: 'text-emerald-700',
    },
    {
      label: 'Total Absent',
      value: stats.absent,
      icon: UserX,
      accent: 'bg-amber-100 text-amber-700',
      valueColor: 'text-amber-700',
    },
    {
      label: 'Attendance %',
      value: `${stats.percentage}%`,
      icon: Percent,
      accent: 'bg-brand-100 text-brand-700',
      valueColor: 'text-brand-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Admin Attendance Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Mahendra &amp; Co. Technician Meet 2026 • Live check-in overview
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadData({ silent: true })}
            disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 transition"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/import"
            className="inline-flex items-center gap-2 rounded-xl border border-brand-600 text-brand-700 bg-brand-50 hover:bg-brand-100 px-3.5 py-2 text-sm font-semibold transition"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Import Excel
          </Link>
          <Link
            to="/scan"
            className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold shadow-sm transition"
          >
            <QrCode className="h-4 w-4" />
            Open Scanner
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map(({ label, value, icon: Icon, accent, valueColor }) => (
          <div
            key={label}
            className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-sm hover:shadow-md transition"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {label}
              </span>
              <div className={`h-9 w-9 rounded-xl flex items-center justify-center ${accent}`}>
                <Icon className="h-4.5 w-4.5" />
              </div>
            </div>
            <div className={`mt-3 text-3xl font-extrabold tracking-tight ${valueColor}`}>
              {value}
            </div>
          </div>
        ))}
      </div>

      {/* Attendance Progress Bar */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 shadow-sm">
        <div className="flex items-center justify-between text-sm mb-2">
          <span className="font-semibold text-slate-700">Live Check-in Progress</span>
          <span className="font-bold text-brand-700">
            {stats.present} / {stats.total} checked in ({stats.percentage}%)
          </span>
        </div>
        <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700 transition-all duration-500"
            style={{ width: `${Math.min(100, stats.percentage)}%` }}
          />
        </div>
      </div>

      {/* Main Grid: Table + Recently Scanned */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Attendance Table */}
        <section className="xl:col-span-2 rounded-2xl bg-white border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <h2 id="attendance-table-caption" className="text-base font-bold text-slate-900">
              Attendance Directory
            </h2>
            <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, company, or Reg ID..."
                  aria-label="Search guests by name, company, or registration ID"
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by attendance status"
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
              >
                <option value="ALL">All Statuses</option>
                <option value="PRESENT">Present Only</option>
                <option value="ABSENT">Absent Only</option>
              </select>
            </div>
          </div>

          <div
            tabIndex="0"
            role="region"
            aria-labelledby="attendance-table-caption"
            className="responsive-table-wrapper"
          >
            <table className="responsive-table text-sm text-left">
              <thead>
                <tr className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 border-b border-slate-200">Technician Name</th>
                  <th className="px-4 py-3 border-b border-slate-200">Reg ID</th>
                  <th className="px-4 py-3 border-b border-slate-200">Status</th>
                  <th className="px-4 py-3 border-b border-slate-200">Check-in Date</th>
                  <th className="px-4 py-3 border-b border-slate-200">Check-in Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                      Loading attendance records...
                    </td>
                  </tr>
                ) : technicians.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                      {stats.total === 0 ? (
                        <div className="space-y-2">
                          <p className="font-medium text-slate-700">No technicians imported yet.</p>
                          <Link
                            to="/import"
                            className="inline-flex items-center gap-1.5 text-brand-700 font-semibold hover:underline"
                          >
                            <FileSpreadsheet className="h-4 w-4" />
                            Import your Excel file to get started
                          </Link>
                        </div>
                      ) : (
                        'No technicians match your current search or filter.'
                      )}
                    </td>
                  </tr>
                ) : (
                  technicians.map((tech) => {
                    const isPresent = tech.attendanceStatus === 'PRESENT';
                    return (
                      <tr key={tech.id} className="hover:bg-slate-50/80 transition">
                        <th className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                          <div>{tech.name}</div>
                          {tech.companyName && (
                            <div className="text-xs font-normal text-slate-500">{tech.companyName}</div>
                          )}
                        </th>
                        <td
                          data-label="Reg ID"
                          className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap"
                        >
                          {tech.registrationId}
                        </td>
                        <td data-label="Status" className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                              isPresent
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {isPresent ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <Clock className="h-3.5 w-3.5" />
                            )}
                            {tech.attendanceStatus}
                          </span>
                        </td>
                        <td
                          data-label="Check-in Date"
                          className="px-4 py-3 text-slate-600 whitespace-nowrap"
                        >
                          {isPresent ? tech.checkInDate : '—'}
                        </td>
                        <td
                          data-label="Check-in Time"
                          className="px-4 py-3 text-slate-600 whitespace-nowrap"
                        >
                          {isPresent ? tech.checkInTime : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recently Scanned Feed */}
        <section className="rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recently Scanned</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>
          <div className="p-4 space-y-3 overflow-y-auto max-h-[540px]">
            {recentlyScanned.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                <QrCode className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                No QR codes scanned yet.
              </div>
            ) : (
              recentlyScanned.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3"
                >
                  <div className="h-8 w-8 shrink-0 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 truncate">{item.name}</div>
                    <div className="text-xs font-mono text-slate-600">{item.registrationId}</div>
                    <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
                      {item.checkInDate} • {item.checkInTime}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
