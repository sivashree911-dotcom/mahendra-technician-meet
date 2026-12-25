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
  SlidersHorizontal,
  Download,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, downloadPostFile } from '../lib/api';

const MAPPING_FIELDS_FALLBACK = [
  { key: 'name', label: 'Guest Name', required: true },
  { key: 'companyName', label: 'Company Name', required: false },
  { key: 'phone', label: 'Mobile / Phone', required: false },
  { key: 'email', label: 'Email Address', required: false },
  { key: 'designation', label: 'Designation', required: false },
  { key: 'externalGuestId', label: 'Guest / Reg ID', required: false },
  { key: 'eventName', label: 'Event Name', required: false },
  { key: 'eventDate', label: 'Event Date', required: false },
  { key: 'eventTime', label: 'Event Time', required: false },
  { key: 'venue', label: 'Venue', required: false },
  { key: 'area', label: 'Area / City', required: false },
];

export default function ImportPage() {
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [error, setError] = useState('');

  const [previewMeta, setPreviewMeta] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [showMapping, setShowMapping] = useState(false);
  const [columnMapping, setColumnMapping] = useState({});
  const [rows, setRows] = useState([]);
  const [duplicatePolicy, setDuplicatePolicy] = useState('skip'); // 'skip' | 'update'
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'VALID' | 'DUPLICATE' | 'INVALID'
  const [importReport, setImportReport] = useState(null);

  const requestPreview = async (file, { sheetName = '', mapping = null } = {}) => {
    if (!file) return;
    setError('');
    setImportReport(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (sheetName) formData.append('sheetName', sheetName);
      if (mapping) formData.append('columnMapping', JSON.stringify(mapping));

      const data = await apiRequest('/api/technicians/import/preview', {
        method: 'POST',
        body: formData,
      });

      setSelectedFile(file);
      setSelectedSheet(data.sheetName || '');
      setColumnMapping(data.columnMapping || {});
      setPreviewMeta({
        fileName: data.fileName,
        sheetName: data.sheetName,
        sheetNames: data.sheetNames || [],
        sheetSummaries: data.sheetSummaries || [],
        hasHeaderRow: data.hasHeaderRow,
        headerRowExcelNumber: data.headerRowExcelNumber,
        headers: data.headers || [],
        rawSampleRows: data.rawSampleRows || [],
        fieldDefinitions: data.fieldDefinitions || MAPPING_FIELDS_FALLBACK,
        detectedColumns: data.detectedColumns || {},
      });

      setRows(
        (data.rows || []).map((r) => ({
          ...r,
          action: r.defaultAction || (r.isValid && !r.duplicateInFile && !r.duplicateInDatabase ? 'import' : 'skip'),
        }))
      );

      // Automatically reveal mapping panel if Guest Name wasn't cleanly detected or there are invalid rows
      if (data.summary?.missingRequiredCount > 0 || !data.hasHeaderRow) {
        setShowMapping(true);
      }
    } catch (err) {
      setError(err.message || 'Could not process the Excel file.');
    } finally {
      setUploading(false);
    }
  };

  // Recompute live validation & summary stats when rows are edited inline
  const analyzedRows = useMemo(() => {
    const seenExt = new Set();
    const seenEmail = new Set();
    const seenPhone = new Set();
    const seenNameComp = new Set();

    return rows.map((r) => {
      const name = String(r.name || '').replace(/\s+/g, ' ').trim();
      const email = String(r.email || '').trim().toLowerCase();
      const phoneDigits = String(r.phone || '').replace(/\D+/g, '');
      const phoneKey = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;
      const extKey = String(r.externalGuestId || '').trim().toLowerCase();
      const compKey = String(r.companyName || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const nameCompKey = `${name.toLowerCase()}|${compKey}`;

      const errors = [];
      if (!name) errors.push('Missing guest name');
      else if (name.length > 120) errors.push('Name exceeds 120 characters');
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        errors.push(`Invalid email (${email})`);
      }

      const isValid = errors.length === 0;
      let liveDupFile = false;
      let liveDupReason = '';

      if (isValid) {
        if (extKey && seenExt.has(extKey)) {
          liveDupFile = true;
          liveDupReason = `Duplicate Guest ID (${r.externalGuestId})`;
        } else if (email && seenEmail.has(email)) {
          liveDupFile = true;
          liveDupReason = `Duplicate Email (${email})`;
        } else if (phoneKey.length >= 7 && seenPhone.has(phoneKey)) {
          liveDupFile = true;
          liveDupReason = `Duplicate Mobile (${r.phone})`;
        } else if (seenNameComp.has(nameCompKey)) {
          liveDupFile = true;
          liveDupReason = compKey ? 'Duplicate Name + Company' : 'Duplicate Name';
        }

        if (extKey) seenExt.add(extKey);
        if (email) seenEmail.add(email);
        if (phoneKey.length >= 7) seenPhone.add(phoneKey);
        seenNameComp.add(nameCompKey);
      }

      const liveDupDb = isValid && Boolean(r.duplicateInDatabase);
      const isDuplicate = liveDupFile || liveDupDb;

      let category = 'VALID';
      if (!isValid) category = 'INVALID';
      else if (isDuplicate) category = 'DUPLICATE';

      return {
        ...r,
        isValid,
        errors,
        liveDupFile,
        liveDupDb,
        isDuplicate,
        liveDupReason: liveDupFile ? liveDupReason : r.dbDuplicateReason || '',
        category,
      };
    });
  }, [rows]);

  const summary = useMemo(() => {
    const total = analyzedRows.length;
    const validRecords = analyzedRows.filter((r) => r.isValid).length;
    const invalidRecords = analyzedRows.filter((r) => !r.isValid).length;
    const missingRequired = analyzedRows.filter((r) =>
      r.errors.some((e) => e.toLowerCase().includes('missing guest name'))
    ).length;
    const duplicates = analyzedRows.filter((r) => r.isDuplicate).length;
    const willImport = analyzedRows.filter(
      (r) => r.isValid && !r.isDuplicate && r.action !== 'skip'
    ).length;
    const willUpdate = analyzedRows.filter(
      (r) => r.liveDupDb && r.action === 'update'
    ).length;
    return {
      total,
      validRecords,
      invalidRecords,
      missingRequired,
      duplicates,
      willImport,
      willUpdate,
    };
  }, [analyzedRows]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return analyzedRows;
    return analyzedRows.filter((r) => r.category === statusFilter);
  }, [analyzedRows, statusFilter]);

  const applyDuplicatePolicy = (policy) => {
    setDuplicatePolicy(policy);
    setRows((prev) =>
      prev.map((r) => {
        if (!r.isValid) return { ...r, action: 'skip' };
        if (r.duplicateInDatabase) return { ...r, action: policy === 'update' ? 'update' : 'skip' };
        if (r.duplicateInFile) return { ...r, action: 'skip' };
        return r;
      })
    );
  };

  const handleConfirmImport = async () => {
    setError('');
    setSaving(true);
    try {
      const payloadRows = analyzedRows.map((r) => ({
        sheetName: r.sheetName || '',
        excelRow: r.excelRow ?? '',
        name: r.name,
        companyName: r.companyName || '',
        externalGuestId: r.externalGuestId || '',
        email: r.email || '',
        phone: r.phone || '',
        designation: r.designation || '',
        area: r.area || '',
        eventName: r.eventName || '',
        eventDate: r.eventDate || '',
        eventTime: r.eventTime || '',
        venue: r.venue || '',
        action: r.action,
      }));
      const data = await apiRequest('/api/technicians/import/confirm', {
        method: 'POST',
        body: JSON.stringify({
          rows: payloadRows,
          duplicateAction: duplicatePolicy,
        }),
      });
      setImportReport(data.report || data);
      setRows([]);
      setPreviewMeta(null);
      setSelectedFile(null);
      setShowMapping(false);
    } catch (err) {
      if (err.data?.report) {
        setImportReport(err.data.report);
      }
      setError(err.message || 'Failed to save imported guests.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadFailedReport = async () => {
    if (!importReport?.failedRows?.length) return;
    setDownloadingReport(true);
    try {
      await downloadPostFile(
        '/api/technicians/import/failed-report',
        { failedRows: importReport.failedRows },
        'Mahendra_Import_Failed_Records.xlsx'
      );
    } catch (err) {
      setError(err.message || 'Failed to download report.');
    } finally {
      setDownloadingReport(false);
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
        sheetName: 'Manual',
        excelRow: 'New',
        name: '',
        companyName: '',
        phone: '',
        email: '',
        designation: '',
        externalGuestId: '',
        area: '',
        duplicateInDatabase: false,
        duplicateInFile: false,
        isValid: false,
        errors: ['Missing guest name'],
        action: 'import',
      },
    ]);
  };

  const resetAll = () => {
    setRows([]);
    setPreviewMeta(null);
    setSelectedFile(null);
    setColumnMapping({});
    setShowMapping(false);
    setStatusFilter('ALL');
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const fieldDefs = previewMeta?.fieldDefinitions || MAPPING_FIELDS_FALLBACK;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Import Guests from Excel
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Reads all worksheets, detects columns automatically (with manual mapping), handles merged cells &amp; Tamil/English text, prevents duplicates, and generates invitations using the new master template.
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

      {/* Detailed Import Report */}
      {importReport && (
        <div className="rounded-2xl bg-white border border-emerald-200 shadow-sm p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-emerald-800 font-bold text-lg">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0" />
              <span>Import Report</span>
            </div>
            {importReport.failedRows?.length > 0 && (
              <button
                type="button"
                disabled={downloadingReport}
                onClick={handleDownloadFailedReport}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-4 py-2 text-xs font-bold text-amber-900 transition"
              >
                <Download className="h-4 w-4" />
                {downloadingReport
                  ? 'Preparing Report...'
                  : `Download Failed-Record Report (${importReport.failedRows.length})`}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total in Excel', val: importReport.totalInExcel ?? 0, cls: 'bg-slate-100 text-slate-900' },
              { label: 'Imported', val: importReport.importedCount ?? 0, cls: 'bg-emerald-100 text-emerald-800' },
              { label: 'Updated', val: importReport.updatedCount ?? 0, cls: 'bg-sky-100 text-sky-800' },
              { label: 'Skipped', val: importReport.skippedCount ?? 0, cls: 'bg-slate-100 text-slate-700' },
              { label: 'Duplicates', val: importReport.duplicateCount ?? 0, cls: 'bg-amber-100 text-amber-800' },
              { label: 'Errors', val: importReport.errorCount ?? 0, cls: 'bg-red-100 text-red-700' },
            ].map((item) => (
              <div key={item.label} className={`rounded-xl p-3 text-center ${item.cls}`}>
                <div className="text-2xl font-extrabold">{item.val}</div>
                <div className="text-[11px] font-semibold uppercase tracking-wide mt-0.5">
                  {item.label}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/invitations"
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2.5 text-sm font-semibold shadow-sm transition"
            >
              View &amp; Download Invitations
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 px-4 py-2.5 text-sm font-semibold transition"
            >
              Go to Dashboard
            </Link>
          </div>
        </div>
      )}

      {/* Upload Dropzone */}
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
            requestPreview(file);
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
            {uploading ? 'Reading Excel workbook...' : 'Drop your Excel file here'}
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-lg mx-auto">
            Supports <strong>.xlsx</strong> and <strong>.xls</strong>. Automatically reads headers in any order (Guest Name, Company, Mobile, Email, Designation, Event Date/Time, Venue, etc.), supports multiple worksheets &amp; manual column mapping.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="sr-only"
            onChange={(e) => requestPreview(e.target.files?.[0])}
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

      {/* Preview + Manual Column Mapping */}
      {rows.length > 0 && previewMeta && (
        <div className="space-y-4">
          {/* Toolbar: Sheet Selector + Mapping Toggle */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Excel Import Preview — {previewMeta.fileName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {previewMeta.hasHeaderRow
                    ? `Detected headers on row ${previewMeta.headerRowExcelNumber}`
                    : 'No clear header row detected — please verify column mapping below.'}
                  {' • '}
                  Guest Name → <strong>{previewMeta.detectedColumns?.name || 'Not mapped'}</strong>
                  {previewMeta.detectedColumns?.companyName && (
                    <>
                      {' • '}Company → <strong>{previewMeta.detectedColumns.companyName}</strong>
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {previewMeta.sheetNames.length > 1 && (
                  <select
                    value={selectedSheet}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSelectedSheet(next);
                      requestPreview(selectedFile, { sheetName: next });
                    }}
                    aria-label="Select worksheet"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-brand-600"
                  >
                    <option value="__ALL__">All Worksheets ({previewMeta.sheetNames.length})</option>
                    {previewMeta.sheetNames.map((name) => (
                      <option key={name} value={name}>
                        Sheet: {name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => setShowMapping((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    showMapping
                      ? 'border-brand-600 bg-brand-50 text-brand-800'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {showMapping ? 'Hide Column Mapping' : 'Map Columns'}
                </button>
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
                  Upload Different File
                </button>
              </div>
            </div>

            {/* Manual Column Mapping Panel */}
            {showMapping && (
              <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Manual Column Mapping</h3>
                    <p className="text-xs text-slate-600">
                      Match your Excel columns to application fields, then click Apply Mapping.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() =>
                      requestPreview(selectedFile, {
                        sheetName: selectedSheet,
                        mapping: columnMapping,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white px-3.5 py-2 text-xs font-bold shadow-sm transition"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${uploading ? 'animate-spin' : ''}`} />
                    Apply Mapping
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {fieldDefs.map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        {field.label}
                        {field.required && <span className="text-red-600 ml-0.5">*</span>}
                      </label>
                      <select
                        value={
                          columnMapping[field.key] !== undefined ? String(columnMapping[field.key]) : '-1'
                        }
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setColumnMapping((prev) => ({
                            ...prev,
                            [field.key]: val >= 0 ? val : undefined,
                          }));
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand-600"
                      >
                        <option value="-1">— Not mapped —</option>
                        {previewMeta.headers.map((h, colIdx) => (
                          <option key={`${field.key}-${colIdx}`} value={String(colIdx)}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {[
                { key: 'ALL', label: 'Total Rows', val: summary.total, cls: 'bg-slate-100 text-slate-900' },
                { key: 'VALID', label: 'Valid Records', val: summary.validRecords, cls: 'bg-emerald-100 text-emerald-800' },
                { key: 'INVALID', label: 'Invalid Records', val: summary.invalidRecords, cls: 'bg-red-100 text-red-700' },
                { key: 'DUPLICATE', label: 'Duplicates', val: summary.duplicates, cls: 'bg-amber-100 text-amber-800' },
                { key: 'MISSING', label: 'Missing Name', val: summary.missingRequired, cls: 'bg-orange-100 text-orange-800' },
              ].map((stat) => (
                <button
                  key={stat.key}
                  type="button"
                  onClick={() =>
                    setStatusFilter(
                      stat.key === 'MISSING' ? 'INVALID' : stat.key === statusFilter ? 'ALL' : stat.key
                    )
                  }
                  className={`rounded-xl px-3 py-2.5 text-left transition border-2 ${stat.cls} ${
                    statusFilter === stat.key ? 'border-slate-900/30 shadow-sm' : 'border-transparent'
                  }`}
                >
                  <div className="text-xl font-extrabold">{stat.val}</div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide">{stat.label}</div>
                </button>
              ))}
            </div>

            {/* Duplicate Handling Policy + Confirm Button */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">For existing DB duplicates:</span>
                <button
                  type="button"
                  onClick={() => applyDuplicatePolicy('skip')}
                  className={`rounded-lg px-3 py-1.5 font-semibold border transition ${
                    duplicatePolicy === 'skip'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Skip (safe default)
                </button>
                <button
                  type="button"
                  onClick={() => applyDuplicatePolicy('update')}
                  className={`rounded-lg px-3 py-1.5 font-semibold border transition ${
                    duplicatePolicy === 'update'
                      ? 'bg-sky-700 text-white border-sky-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Update Details (keeps QR &amp; Attendance)
                </button>
              </div>

              <button
                type="button"
                disabled={saving || summary.willImport + summary.willUpdate === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white px-5 py-2.5 text-sm font-bold shadow-sm transition"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving
                  ? 'Saving & Generating Invitations...'
                  : `Confirm (${summary.willImport} New${summary.willUpdate > 0 ? `, ${summary.willUpdate} Update` : ''})`}
              </button>
            </div>
          </div>

          {/* Preview Data Table */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-auto max-h-[540px]">
              <table className="w-full text-sm text-left">
                <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 z-10">
                  <tr>
                    <th className="px-3 py-3 border-b border-slate-200 w-16">Row</th>
                    <th className="px-3 py-3 border-b border-slate-200 min-w-[200px]">Guest Name *</th>
                    <th className="px-3 py-3 border-b border-slate-200 min-w-[160px]">Company</th>
                    <th className="px-3 py-3 border-b border-slate-200 min-w-[130px]">Mobile</th>
                    <th className="px-3 py-3 border-b border-slate-200 min-w-[180px]">Email</th>
                    <th className="px-3 py-3 border-b border-slate-200 min-w-[180px]">Check Status</th>
                    <th className="px-3 py-3 border-b border-slate-200 w-32">Action</th>
                    <th className="px-3 py-3 border-b border-slate-200 w-12 text-right">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.tempId}
                      className={
                        !row.isValid
                          ? 'bg-red-50/50'
                          : row.isDuplicate
                          ? 'bg-amber-50/60'
                          : ''
                      }
                    >
                      <td className="px-3 py-2 text-xs text-slate-500 font-mono whitespace-nowrap">
                        {row.excelRow}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={row.name || ''}
                          onChange={(e) => updateRowField(row.tempId, 'name', e.target.value)}
                          placeholder="Required guest name"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium outline-none focus:border-brand-600"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={row.companyName || ''}
                          onChange={(e) => updateRowField(row.tempId, 'companyName', e.target.value)}
                          placeholder="Company"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-600"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={row.phone || ''}
                          onChange={(e) => updateRowField(row.tempId, 'phone', e.target.value)}
                          placeholder="Mobile"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-600"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="email"
                          value={row.email || ''}
                          onChange={(e) => updateRowField(row.tempId, 'email', e.target.value)}
                          placeholder="Email"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-600"
                        />
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {!row.isValid ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-2.5 py-0.5 font-semibold">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {row.errors.join(', ')}
                          </span>
                        ) : row.liveDupDb ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 text-orange-800 px-2.5 py-0.5 font-semibold">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            Exists ({row.existingRegistrationId})
                          </span>
                        ) : row.liveDupFile ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 font-semibold">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            {row.liveDupReason || 'Duplicate in file'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-semibold">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            Ready
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          value={row.action || 'import'}
                          disabled={!row.isValid}
                          onChange={(e) => updateRowField(row.tempId, 'action', e.target.value)}
                          aria-label={`Action for row ${row.excelRow}`}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold outline-none focus:border-brand-600 disabled:opacity-50"
                        >
                          <option value="import">Import New</option>
                          {row.liveDupDb && <option value="update">Update</option>}
                          <option value="skip">Skip</option>
                        </select>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeRow(row.tempId)}
                          aria-label={`Remove row ${row.excelRow}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
