import React, { useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Users,
  UserCheck,
  UserX,
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { downloadFile } from '../lib/api';

const REPORT_CARDS = [
  {
    id: 'excel-all',
    title: 'All Registered Technicians',
    subtitle: 'Complete list with registration IDs, phone, area, attendance status, and check-in timestamps.',
    format: 'XLSX',
    icon: Users,
    accent: 'bg-slate-100 text-slate-700',
    btnClass: 'bg-slate-900 hover:bg-slate-800 text-white',
    endpoint: '/api/reports/excel?type=all',
    filename: 'Mahendra_All_Registered_Technicians.xlsx',
  },
  {
    id: 'excel-present',
    title: 'Present Technicians',
    subtitle: 'All technicians who scanned their QR code and were marked PRESENT with exact check-in date and time.',
    format: 'XLSX',
    icon: UserCheck,
    accent: 'bg-emerald-100 text-emerald-700',
    btnClass: 'bg-brand-600 hover:bg-brand-700 text-white',
    endpoint: '/api/reports/excel?type=present',
    filename: 'Mahendra_Present_Technicians.xlsx',
  },
  {
    id: 'excel-absent',
    title: 'Absent Technicians',
    subtitle: 'Registered technicians who have not yet checked in, ready for follow-up calls.',
    format: 'XLSX',
    icon: UserX,
    accent: 'bg-amber-100 text-amber-700',
    btnClass: 'bg-amber-600 hover:bg-amber-700 text-white',
    endpoint: '/api/reports/excel?type=absent',
    filename: 'Mahendra_Absent_Technicians.xlsx',
  },
  {
    id: 'pdf-full',
    title: 'Complete Attendance Report',
    subtitle: 'Print-ready Mahendra & Co. PDF summary featuring KPI cards and the complete attendance table.',
    format: 'PDF',
    icon: FileText,
    accent: 'bg-brand-100 text-brand-700',
    btnClass: 'bg-brand-700 hover:bg-brand-800 text-white',
    endpoint: '/api/reports/pdf',
    filename: 'Mahendra_Technician_Meet_Attendance_Report.pdf',
  },
];

export default function ReportsPage() {
  const [busyId, setBusyId] = useState('');
  const [status, setStatus] = useState(null);

  const handleDownload = async (card) => {
    setStatus(null);
    setBusyId(card.id);
    try {
      await downloadFile(card.endpoint, card.filename);
      setStatus({ type: 'success', text: `Downloaded ${card.title} (${card.format}).` });
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Could not generate report.' });
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Attendance Reports &amp; Exports
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Download up-to-date Excel spreadsheets and print-ready PDF attendance summaries directly from MongoDB.
        </p>
      </div>

      {status && (
        <div
          role="alert"
          className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium border ${
            status.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {status.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{status.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {REPORT_CARDS.map((card) => {
          const Icon = card.icon;
          const isBusy = busyId === card.id;
          return (
            <div
              key={card.id}
              className="rounded-2xl bg-white border border-slate-200/80 p-6 shadow-sm flex flex-col justify-between gap-5"
            >
              <div className="flex items-start gap-4">
                <div className={`h-12 w-12 shrink-0 rounded-2xl flex items-center justify-center ${card.accent}`}>
                  <Icon className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900">{card.title}</h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                      {card.format === 'XLSX' ? (
                        <FileSpreadsheet className="h-3 w-3" />
                      ) : (
                        <FileText className="h-3 w-3" />
                      )}
                      {card.format}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">{card.subtitle}</p>
                </div>
              </div>

              <button
                type="button"
                disabled={!!busyId}
                onClick={() => handleDownload(card)}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm disabled:opacity-60 transition ${card.btnClass}`}
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {isBusy ? 'Preparing Report...' : `Download ${card.format}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
