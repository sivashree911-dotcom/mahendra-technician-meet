import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  UploadCloud,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Plus,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

export default function ImportPage() {
  const fileInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewMeta, setPreviewMeta] = useState(null);
  const [rows, setRows] = useState([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [result, setResult] = useState(null);

  // Recompute live duplicate flags whenever the admin edits names in the preview table
  const analyzedRows = useMemo(() => {
    const counts = new Map();
    for (const r of rows) {
      const key = String(r.name || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const seen = new Set();
    return rows.map((r) => {
      const key = String(r.name || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const isBlank = !key;
      const isRepeat = !isBlank && seen.has(key);
      if (!isBlank) seen.add(key);
      const isDbDup = Boolean(r.duplicateInDatabase && r.originalNormalized === key);
      return {
        ...r,
        isBlank,
        liveDuplicateInFile: isRepeat,
        liveDuplicateInDb: isDbDup,
      };
    });
  }, [rows]);

  const summary = useMemo(() => {
    const blank = analyzedRows.filter((r) => r.isBlank).length;
    const dupFile = analyzedRows.filter((r) => r.liveDuplicateInFile).length;
    const dupDb = analyzedRows.filter((r) => !r.liveDuplicateInFile && r.liveDuplicateInDb).length;
    const willImport = analyzedRows.filter((r) => {
      if (r.isBlank) return false;
      if (skipDuplicates && (r.liveDuplicateInFile || r.liveDuplicateInDb)) return false;
      return true;
    }).length;
    return { total: analyzedRows.length, blank, dupFile, dupDb, willImport };
  }, [analyzedRows, skipDuplicates]);

  const uploadFile = async (file) => {
    if (!file) return;
    setError('');
    setResult(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await apiRequest('/api/technicians/import/preview', {
        method: 'POST',
        body: formData,
      });
      setPreviewMeta({
        fileName: data.fileName,
        sheetName: data.sheetName,
        detectedColumns: data.detectedColumns,
      });
      setRows(
        (data.rows || []).map((r) => ({
          ...r,
          originalNormalized: r.normalizedName,
        }))
      );
    } catch (err) {
      setError(err.message || 'Could not process the Excel file.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmImport = async () => {
    setError('');
    setSaving(true);
    try {
      const payloadRows = analyzedRows.map((r) => ({
        name: r.name,
        phone: r.phone || '',
        area: r.area || '',
      }));
      const data = await apiRequest('/api/technicians/import/confirm', {
        method: 'POST',
        body: JSON.stringify({ rows: payloadRows, skipDuplicates }),
      });
      setResult(data);
      setRows([]);
      setPreviewMeta(null);
    } catch (err) {
      setError(err.message || 'Failed to save imported technicians.');
    } finally {
      setSaving(false);
    }
  };

  const updateRowField = (tempId, field, value) => {
    setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, [field]: value } : r)));
  };

  const removeRow = (tempId) => {
    setRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const addBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        tempId: `manual-${Date.now()}-${Math.random()}`,
        excelRow: 'New',
        name: '',
        phone: '',
        area: '',
        duplicateInDatabase: false,
        originalNormalized: '',
      },
    ]);
  };

  const resetAll = () => {
    setRows([]);
    setPreviewMeta(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Import Technicians from Excel
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Upload your <code>.xlsx</code> or <code>.xls</code> file (~130 names). Preview, edit, check duplicates, and generate unique QR invitations in one step.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700"
        >
          <AlertTriangle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-emerald-800 font-bold text-lg">
            <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            <span>Import Complete — {result.importedCount} Unique Invitations Ready!</span>
          </div>
          <p className="text-sm text-emerald-800">
            Assigned sequential registration IDs and unique cryptographically secure QR tokens to{' '}
            <strong>{result.importedCount}</strong> technicians.
            {result.skippedCount > 0 && ` (${result.skippedCount} duplicate/blank rows skipped.)`}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              to="/invitations"
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2.5 text-sm font-semibold shadow-sm transition"
            >
              View &amp; Download Invitations
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 px-4 py-2.5 text-sm font-semibold transition"
            >
              Go to Dashboard
            </Link>
          </div>
        </div>
      )}

      {/* Dropzone */}
      {rows.length === 0 && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            uploadFile(file);
          }}
          className={`rounded-3xl border-2 border-dashed p-10 sm:p-14 text-center transition ${
            dragging
              ? 'border-brand-600 bg-brand-50'
              : 'border-slate-300 bg-white hover:border-brand-400 hover:bg-slate-50/70'
          }`}
        >
          <div className="mx-auto h-16 w-16 rounded-2xl bg-brand-100 text-brand-700 flex items-center justify-center mb-4">
            {uploading ? (
              <FileSpreadsheet className="h-8 w-8 animate-pulse" />
            ) : (
              <UploadCloud className="h-8 w-8" />
            )}
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            {uploading ? 'Reading Excel file...' : 'Drop your Excel file here'}
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Supports <strong>.xlsx</strong> and <strong>.xls</strong> files. Automatically detects Name, Phone, and Area columns and flags duplicates before saving.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="sr-only"
            onChange={(e) => uploadFile(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white px-6 py-3 text-sm font-semibold shadow-sm transition"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Choose Excel File
          </button>
        </div>
      )}

      {/* Editable Preview Table */}
      {rows.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Preview &amp; Edit Imported Names ({previewMeta?.fileName})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sheet: <strong>{previewMeta?.sheetName}</strong> • Name column:{' '}
                  <strong>{previewMeta?.detectedColumns?.nameColumn}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={addBlankRow}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Row
                </button>
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Upload Another File
                </button>
              </div>
            </div>

            {/* Summary badges */}
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-slate-100 text-slate-700 px-3 py-1">
                Total rows: {summary.total}
              </span>
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-3 py-1">
                Ready to import: {summary.willImport}
              </span>
              {summary.dupFile > 0 && (
                <span className="rounded-full bg-amber-100 text-amber-800 px-3 py-1">
                  Duplicate in file: {summary.dupFile}
                </span>
              )}
              {summary.dupDb > 0 && (
                <span className="rounded-full bg-orange-100 text-orange-800 px-3 py-1">
                  Already in database: {summary.dupDb}
                </span>
              )}
              {summary.blank > 0 && (
                <span className="rounded-full bg-red-100 text-red-700 px-3 py-1">
                  Blank: {summary.blank}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>Automatically skip duplicate records when saving</span>
              </label>
              <button
                type="button"
                disabled={saving || summary.willImport === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white px-5 py-2.5 text-sm font-bold shadow-sm transition"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving
                  ? 'Saving & Generating QR Tokens...'
                  : `Confirm & Import ${summary.willImport} Technicians`}
              </button>
            </div>
          </div>

          <div className="overflow-auto max-h-[520px]">
            <table className="w-full text-sm text-left">
              <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 z-10">
                <tr>
                  <th className="px-4 py-3 border-b border-slate-200 w-14">#</th>
                  <th className="px-4 py-3 border-b border-slate-200">Technician Name</th>
                  <th className="px-4 py-3 border-b border-slate-200 w-40">Phone (optional)</th>
                  <th className="px-4 py-3 border-b border-slate-200 w-40">Area (optional)</th>
                  <th className="px-4 py-3 border-b border-slate-200 w-44">Status</th>
                  <th className="px-4 py-3 border-b border-slate-200 w-14 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analyzedRows.map((row, idx) => {
                  const hasDup = row.liveDuplicateInFile || row.liveDuplicateInDb;
                  return (
                    <tr
                      key={row.tempId}
                      className={hasDup ? 'bg-amber-50/70' : row.isBlank ? 'bg-red-50/50' : ''}
                    >
                      <td className="px-4 py-2 text-xs text-slate-500 font-mono">{idx + 1}</td>
                      <td className="px-4 py-2">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateRowField(row.tempId, 'name', e.target.value)}
                          placeholder="Technician name"
                          aria-label={`Technician name for row ${idx + 1}`}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text"
                          value={row.phone || ''}
                          onChange={(e) => updateRowField(row.tempId, 'phone', e.target.value)}
                          placeholder="Optional"
                          aria-label={`Phone for row ${idx + 1}`}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="text"
                          value={row.area || ''}
                          onChange={(e) => updateRowField(row.tempId, 'area', e.target.value)}
                          placeholder="Optional"
                          aria-label={`Area for row ${idx + 1}`}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
                        />
                      </td>
                      <td className="px-4 py-2">
                        {row.isBlank ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-xs font-semibold">
                            Blank name
                          </span>
                        ) : row.liveDuplicateInFile ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold">
                            <AlertTriangle className="h-3 w-3" />
                            Duplicate in file
                          </span>
                        ) : row.liveDuplicateInDb ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 text-orange-800 px-2 py-0.5 text-xs font-semibold">
                            <AlertTriangle className="h-3 w-3" />
                            Exists ({row.existingRegistrationId})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-semibold">
                            <CheckCircle2 className="h-3 w-3" />
                            Ready
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeRow(row.tempId)}
                          aria-label={`Remove row ${idx + 1}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
