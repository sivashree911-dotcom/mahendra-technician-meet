import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Keyboard,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

function playFeedbackTone(kind) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === 'success') {
      osc.frequency.value = 880;
      osc.type = 'sine';
      gain.gain.value = 0.08;
    } else if (kind === 'warning') {
      osc.frequency.value = 420;
      osc.type = 'triangle';
      gain.gain.value = 0.1;
    } else {
      osc.frequency.value = 220;
      osc.type = 'sawtooth';
      gain.gain.value = 0.08;
    }
    osc.start();
    osc.stop(ctx.currentTime + (kind === 'success' ? 0.16 : 0.3));
    if (navigator.vibrate) {
      navigator.vibrate(kind === 'success' ? 120 : [120, 60, 120]);
    }
  } catch {
    // Ignore audio errors when autoplay is blocked
  }
}

export default function ScannerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const scannerRef = useRef(null);
  const processingRef = useRef(false);
  const lastScannedRef = useRef({ value: '', at: 0 });

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [manualInput, setManualInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [recentLogs, setRecentLogs] = useState([]);

  const loadRecentLogs = useCallback(async () => {
    try {
      const data = await apiRequest('/api/scan/logs?limit=8');
      setRecentLogs(data.logs || []);
    } catch {
      // Ignore silent log refresh failure
    }
  }, []);

  const verifyQrCode = useCallback(
    async (rawCode) => {
      const trimmed = String(rawCode || '').trim();
      if (!trimmed) return;
      if (processingRef.current) return;

      const now = Date.now();
      if (lastScannedRef.current.value === trimmed && now - lastScannedRef.current.at < 2500) {
        return;
      }
      lastScannedRef.current = { value: trimmed, at: now };
      processingRef.current = true;
      setSubmitting(true);

      try {
        const res = await apiRequest('/api/scan', {
          method: 'POST',
          body: JSON.stringify({ qrData: trimmed }),
        });
        setScanResult({
          kind: 'CHECKED_IN',
          message: res.message || 'CHECK-IN SUCCESSFUL',
          technician: res.technician,
        });
        playFeedbackTone('success');
      } catch (err) {
        if (err.status === 409 && err.data?.status === 'ALREADY_CHECKED_IN') {
          setScanResult({
            kind: 'ALREADY_CHECKED_IN',
            message: 'ALREADY CHECKED IN',
            technician: err.data.technician,
          });
          playFeedbackTone('warning');
        } else if (err.status === 404 || err.data?.status === 'INVALID') {
          setScanResult({
            kind: 'INVALID',
            message: 'INVALID QR CODE',
            technician: null,
          });
          playFeedbackTone('error');
        } else {
          setScanResult({
            kind: 'ERROR',
            message: err.message || 'Unable to verify QR code.',
            technician: null,
          });
          playFeedbackTone('error');
        }
      } finally {
        setSubmitting(false);
        await loadRecentLogs();
        setTimeout(() => {
          processingRef.current = false;
        }, 1200);
      }
    },
    [loadRecentLogs]
  );

  // Automatically process `?t=<token>` when scanned using the native phone camera
  useEffect(() => {
    loadRecentLogs();
    const tokenParam = searchParams.get('t') || searchParams.get('token');
    if (tokenParam) {
      verifyQrCode(tokenParam);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('t');
      nextParams.delete('token');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams, verifyQrCode, loadRecentLogs]);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        await instance.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = async () => {
    setCameraError('');
    try {
      await stopCamera();
      const html5QrCode = new Html5Qrcode('qr-reader');
      scannerRef.current = html5QrCode;
      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const size = Math.max(180, Math.min(280, Math.floor(minEdge * 0.72)));
            return { width: size, height: size };
          },
        },
        (decodedText) => {
          verifyQrCode(decodedText);
        },
        () => {
          // Ignore normal per-frame decode misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err?.message ||
          'Could not access the camera. Please allow camera permission in your browser settings (HTTPS is required on mobile).'
      );
    }
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    await verifyQrCode(manualInput.trim());
    setManualInput('');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
          Mobile QR Attendance Scanner
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Point your phone camera at any technician&apos;s invitation QR code to verify and mark them PRESENT automatically.
        </p>
      </div>

      {/* Prominent Status Banner */}
      {scanResult && (
        <div
          role="status"
          aria-live="assertive"
          className={`rounded-3xl p-6 shadow-lg border-2 text-center space-y-2 ${
            scanResult.kind === 'CHECKED_IN'
              ? 'bg-emerald-600 border-emerald-700 text-white'
              : scanResult.kind === 'ALREADY_CHECKED_IN'
              ? 'bg-orange-500 border-orange-600 text-white'
              : 'bg-red-600 border-red-700 text-white'
          }`}
        >
          <div className="flex justify-center">
            {scanResult.kind === 'CHECKED_IN' && <CheckCircle2 className="h-14 w-14" />}
            {scanResult.kind === 'ALREADY_CHECKED_IN' && <AlertTriangle className="h-14 w-14" />}
            {(scanResult.kind === 'INVALID' || scanResult.kind === 'ERROR') && (
              <XCircle className="h-14 w-14" />
            )}
          </div>

          <div className="text-2xl font-black tracking-wide uppercase">
            {scanResult.message}
          </div>

          {scanResult.technician && (
            <div className="pt-2 space-y-1">
              <div className="text-2xl font-bold">{scanResult.technician.name}</div>
              <div className="inline-block rounded-full bg-white/20 px-4 py-1 font-mono text-sm font-bold">
                {scanResult.technician.registrationId}
              </div>
              <div className="text-sm font-medium text-white/95 pt-1">
                {scanResult.kind === 'CHECKED_IN' ? 'Checked in at: ' : 'Original check-in time: '}
                <strong>
                  {scanResult.technician.checkInDate} • {scanResult.technician.checkInTime}
                </strong>
              </div>
              <div className="text-xs font-bold uppercase tracking-wider text-white/90 pt-1">
                {scanResult.kind === 'CHECKED_IN'
                  ? 'Status marked as PRESENT'
                  : 'Attendance was NOT recorded again'}
              </div>
            </div>
          )}

          <div className="pt-3">
            <button
              type="button"
              onClick={() => setScanResult(null)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/20 hover:bg-white/30 px-4 py-2 text-xs font-bold uppercase tracking-wide text-white transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Ready for Next Scan
            </button>
          </div>
        </div>
      )}

      {/* Camera Scanner Card */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <Camera className="h-4.5 w-4.5 text-brand-700" />
            <span>Camera Scanner</span>
          </div>
          {cameraActive ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-sm font-semibold transition"
            >
              <CameraOff className="h-4 w-4" />
              Stop Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-4 py-2 text-sm font-semibold shadow-sm transition"
            >
              <Camera className="h-4 w-4" />
              Start Camera Scan
            </button>
          )}
        </div>

        {cameraError && (
          <div
            role="alert"
            className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800"
          >
            {cameraError}
          </div>
        )}

        <div className="relative rounded-2xl overflow-hidden bg-slate-900 min-h-[260px] flex items-center justify-center">
          <div id="qr-reader" className="w-full" />
          {!cameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 p-6 text-center gap-2">
              <Camera className="h-10 w-10 text-slate-500" />
              <p className="text-sm font-medium">Tap &ldquo;Start Camera Scan&rdquo; to enable your rear camera</p>
              <p className="text-xs text-slate-400">Works on Android Chrome &amp; iPhone Safari</p>
            </div>
          )}
        </div>

        {/* Manual / Token Fallback */}
        <form onSubmit={handleManualSubmit} className="pt-2 border-t border-slate-100 space-y-2">
          <label
            htmlFor="manual-qr"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            <Keyboard className="h-3.5 w-3.5" />
            Manual QR URL or Token Fallback
          </label>
          <div className="flex gap-2">
            <input
              id="manual-qr"
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Paste QR link or token..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-200"
            />
            <button
              type="submit"
              disabled={submitting || !manualInput.trim()}
              className="rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white px-5 py-2.5 text-sm font-semibold transition"
            >
              {submitting ? 'Checking...' : 'Verify'}
            </button>
          </div>
        </form>
      </div>

      {/* Recent Scan Activity */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600">
          Recent Scan Activity
        </h2>
        {recentLogs.length === 0 ? (
          <p className="text-sm text-slate-500 py-3">No scans recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recentLogs.map((log) => (
              <li key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">
                    {log.technicianName || 'Unknown QR'}
                  </div>
                  <div className="text-xs text-slate-500 font-mono">
                    {log.registrationId || '—'} • {log.scannedTime}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    log.result === 'CHECKED_IN'
                      ? 'bg-emerald-100 text-emerald-800'
                      : log.result === 'ALREADY_CHECKED_IN'
                      ? 'bg-orange-100 text-orange-800'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  {log.result === 'CHECKED_IN'
                    ? 'PRESENT'
                    : log.result === 'ALREADY_CHECKED_IN'
                    ? 'DUPLICATE'
                    : 'INVALID'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
