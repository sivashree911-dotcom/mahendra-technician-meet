const express = require('express');
const rateLimit = require('express-rate-limit');
const Technician = require('../models/Technician');
const ScanLog = require('../models/ScanLog');
const { requireAuth } = require('../middleware/auth');
const { extractTokenFromScanPayload, hashToken } = require('../utils/tokens');
const { formatCheckInDate, formatCheckInTime } = require('../utils/formatters');

const router = express.Router();

const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'ERROR', message: 'Too many scan requests. Please pause briefly.' },
});

/**
 * Marks attendance atomically using the unique QR token.
 * Duplicate prevention is enforced atomically at the MongoDB document level:
 * only a record whose attendanceStatus is currently 'ABSENT' can transition to 'PRESENT'.
 */
router.post('/', requireAuth, scanLimiter, async (req, res) => {
  try {
    const rawPayload = req.body.token || req.body.qrData || req.body.code || '';
    const token = extractTokenFromScanPayload(rawPayload);
    const tokenHash = hashToken(token);
    const ipAddress = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 250);

    if (!token || token.length < 10 || token.length > 160) {
      await ScanLog.create({
        qrTokenHash: tokenHash,
        result: 'INVALID',
        scannedBy: req.admin._id,
        ipAddress,
        userAgent,
      });
      return res.status(404).json({
        status: 'INVALID',
        message: 'INVALID QR CODE',
      });
    }

    const now = new Date();

    // Atomic conditional transition: ABSENT -> PRESENT
    const checkedIn = await Technician.findOneAndUpdate(
      { qrToken: token, attendanceStatus: 'ABSENT' },
      {
        $set: {
          attendanceStatus: 'PRESENT',
          checkInAt: now,
          checkInBy: req.admin._id,
        },
      },
      { new: true }
    ).lean();

    if (checkedIn) {
      await ScanLog.create({
        qrTokenHash: tokenHash,
        technicianId: checkedIn._id,
        registrationId: checkedIn.registrationId,
        technicianName: checkedIn.name,
        result: 'CHECKED_IN',
        scannedBy: req.admin._id,
        ipAddress,
        userAgent,
        scannedAt: now,
      });

      return res.json({
        status: 'CHECKED_IN',
        message: 'CHECK-IN SUCCESSFUL',
        technician: {
          id: String(checkedIn._id),
          name: checkedIn.name,
          companyName: checkedIn.companyName || '',
          registrationId: checkedIn.registrationId,
          area: checkedIn.area || '',
          attendanceStatus: checkedIn.attendanceStatus,
          checkInAt: checkedIn.checkInAt.toISOString(),
          checkInDate: formatCheckInDate(checkedIn.checkInAt),
          checkInTime: formatCheckInTime(checkedIn.checkInAt),
        },
      });
    }

    // Either token does not exist OR technician is already PRESENT
    const existing = await Technician.findOne({ qrToken: token }).lean();
    if (!existing) {
      await ScanLog.create({
        qrTokenHash: tokenHash,
        result: 'INVALID',
        scannedBy: req.admin._id,
        ipAddress,
        userAgent,
        scannedAt: now,
      });
      return res.status(404).json({
        status: 'INVALID',
        message: 'INVALID QR CODE',
      });
    }

    await ScanLog.create({
      qrTokenHash: tokenHash,
      technicianId: existing._id,
      registrationId: existing.registrationId,
      technicianName: existing.name,
      result: 'ALREADY_CHECKED_IN',
      scannedBy: req.admin._id,
      ipAddress,
      userAgent,
      scannedAt: now,
    });

    return res.status(409).json({
      status: 'ALREADY_CHECKED_IN',
      message: 'ALREADY CHECKED IN',
      technician: {
        id: String(existing._id),
        name: existing.name,
        companyName: existing.companyName || '',
        registrationId: existing.registrationId,
        area: existing.area || '',
        attendanceStatus: existing.attendanceStatus,
        checkInAt: existing.checkInAt ? existing.checkInAt.toISOString() : null,
        checkInDate: formatCheckInDate(existing.checkInAt),
        checkInTime: formatCheckInTime(existing.checkInAt),
      },
    });
  } catch (err) {
    console.error('QR scan error:', err);
    return res.status(500).json({
      status: 'ERROR',
      message: 'Unable to process QR scan right now. Please try again.',
    });
  }
});

router.get('/logs', requireAuth, async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const logs = await ScanLog.find().sort({ scannedAt: -1 }).limit(limit).lean();
    return res.json({
      logs: logs.map((l) => ({
        id: String(l._id),
        registrationId: l.registrationId,
        technicianName: l.technicianName,
        result: l.result,
        scannedAt: l.scannedAt.toISOString(),
        scannedDate: formatCheckInDate(l.scannedAt),
        scannedTime: formatCheckInTime(l.scannedAt),
      })),
    });
  } catch (err) {
    console.error('Scan logs error:', err);
    return res.status(500).json({ error: 'Failed to load scan logs.' });
  }
});

module.exports = router;
