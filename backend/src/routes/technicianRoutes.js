const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const path = require('path');
const Technician = require('../models/Technician');
const ScanLog = require('../models/ScanLog');
const { reserveSequenceRange } = require('../models/Counter');
const { requireAuth } = require('../middleware/auth');
const { config } = require('../config');
const { parseTechniciansExcel } = require('../services/excelService');
const { clearInvitationCacheForId } = require('../services/invitationGenerator');
const { generateSecureQrToken, formatRegistrationId } = require('../utils/tokens');
const { serializeTechnician, formatCheckInDate, formatCheckInTime } = require('../utils/formatters');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext === '.xlsx' || ext === '.xls') {
      return cb(null, true);
    }
    return cb(new Error('Only Excel files (.xlsx or .xls) are supported.'));
  },
});

async function computeStats() {
  const [total, present] = await Promise.all([
    Technician.countDocuments(),
    Technician.countDocuments({ attendanceStatus: 'PRESENT' }),
  ]);
  const absent = Math.max(0, total - present);
  const percentage = total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0;
  return { total, present, absent, percentage };
}

router.get('/stats', requireAuth, async (req, res) => {
  try {
    const [stats, recentPresent] = await Promise.all([
      computeStats(),
      Technician.find({ attendanceStatus: 'PRESENT', checkInAt: { $ne: null } })
        .sort({ checkInAt: -1 })
        .limit(10)
        .lean(),
    ]);

    return res.json({
      stats,
      recentlyScanned: recentPresent.map((t) => ({
        id: String(t._id),
        registrationId: t.registrationId,
        name: t.name,
        checkInAt: t.checkInAt.toISOString(),
        checkInDate: formatCheckInDate(t.checkInAt),
        checkInTime: formatCheckInTime(t.checkInAt),
      })),
    });
  } catch (err) {
    console.error('Stats error:', err);
    return res.status(500).json({ error: 'Failed to load dashboard statistics.' });
  }
});

router.get('/', requireAuth, async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'ALL').toUpperCase();

    const filter = {};
    if (status === 'PRESENT' || status === 'ABSENT') {
      filter.attendanceStatus = status;
    }
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ name: regex }, { registrationId: regex }, { phone: regex }, { area: regex }];
    }

    const technicians = await Technician.find(filter).sort({ sequenceNumber: 1 }).lean();
    const stats = await computeStats();

    return res.json({
      technicians: technicians.map(serializeTechnician),
      stats,
    });
  } catch (err) {
    console.error('List technicians error:', err);
    return res.status(500).json({ error: 'Failed to fetch technicians.' });
  }
});

// Upload & preview Excel (.xlsx / .xls) before saving to DB
router.post('/import/preview', requireAuth, (req, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || 'Invalid file upload.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an Excel file (.xlsx or .xls).' });
    }

    try {
      const parsed = parseTechniciansExcel(req.file.buffer);
      const existing = await Technician.find({}, { normalizedName: 1, registrationId: 1 }).lean();
      const existingMap = new Map(existing.map((e) => [e.normalizedName, e.registrationId]));

      const previewRows = parsed.rows.map((row) => ({
        ...row,
        duplicateInDatabase: existingMap.has(row.normalizedName),
        existingRegistrationId: existingMap.get(row.normalizedName) || null,
      }));

      const duplicateInFileCount = previewRows.filter((r) => r.duplicateInFile).length;
      const duplicateInDatabaseCount = previewRows.filter((r) => r.duplicateInDatabase).length;

      return res.json({
        fileName: req.file.originalname,
        sheetName: parsed.sheetName,
        detectedColumns: parsed.detectedColumns,
        summary: {
          totalFound: previewRows.length,
          duplicateInFileCount,
          duplicateInDatabaseCount,
          uniqueNewCount: previewRows.filter((r) => !r.duplicateInFile && !r.duplicateInDatabase).length,
        },
        rows: previewRows,
      });
    } catch (err) {
      console.error('Excel preview error:', err);
      return res.status(400).json({ error: err.message || 'Could not read the Excel file.' });
    }
  });
});

// Confirm edited technician list & batch save with unique Reg IDs + QR tokens
router.post('/import/confirm', requireAuth, async (req, res) => {
  try {
    const rawRows = Array.isArray(req.body.rows) ? req.body.rows : [];
    const skipDuplicates = req.body.skipDuplicates !== false;

    if (rawRows.length === 0) {
      return res.status(400).json({ error: 'No technicians provided for import.' });
    }
    if (rawRows.length > 2000) {
      return res.status(400).json({ error: 'Maximum 2,000 rows per import batch.' });
    }

    const existing = await Technician.find({}, { normalizedName: 1 }).lean();
    const existingSet = new Set(existing.map((e) => e.normalizedName));
    const seenInBatch = new Set();

    const accepted = [];
    const skipped = [];

    for (const row of rawRows) {
      const name = String(row?.name || '').replace(/\s+/g, ' ').trim();
      if (!name) {
        skipped.push({ name: '', reason: 'Blank name' });
        continue;
      }
      if (name.length > 120) {
        skipped.push({ name: name.slice(0, 40), reason: 'Name exceeds 120 characters' });
        continue;
      }
      const normalizedName = name.toLowerCase();
      if (skipDuplicates && (seenInBatch.has(normalizedName) || existingSet.has(normalizedName))) {
        skipped.push({
          name,
          reason: existingSet.has(normalizedName) ? 'Already exists in database' : 'Duplicate in upload',
        });
        continue;
      }
      seenInBatch.add(normalizedName);
      accepted.push({
        name,
        normalizedName,
        phone: String(row?.phone || '').trim().slice(0, 30),
        area: String(row?.area || '').trim().slice(0, 100),
      });
    }

    if (accepted.length === 0) {
      return res.status(400).json({
        error: 'No new technicians remained after removing blanks/duplicates.',
        skipped,
      });
    }

    const range = await reserveSequenceRange('technician_seq', accepted.length);
    const importBatchId = `BATCH-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const usedTokens = new Set();
    const docs = accepted.map((item, idx) => {
      const sequenceNumber = range.start + idx;
      let qrToken = generateSecureQrToken();
      while (usedTokens.has(qrToken)) {
        qrToken = generateSecureQrToken();
      }
      usedTokens.add(qrToken);

      return {
        sequenceNumber,
        registrationId: formatRegistrationId(config.regIdPrefix, sequenceNumber),
        name: item.name,
        normalizedName: item.normalizedName,
        phone: item.phone,
        area: item.area,
        qrToken,
        attendanceStatus: 'ABSENT',
        checkInAt: null,
        importBatchId,
      };
    });

    const inserted = await Technician.insertMany(docs, { ordered: true });
    const stats = await computeStats();

    return res.status(201).json({
      importBatchId,
      importedCount: inserted.length,
      skippedCount: skipped.length,
      skipped,
      stats,
      technicians: inserted.map(serializeTechnician),
    });
  } catch (err) {
    console.error('Excel confirm error:', err);
    return res.status(500).json({ error: 'Failed to save imported technicians.' });
  }
});

// Add a single technician manually
router.post('/', requireAuth, async (req, res) => {
  try {
    const name = String(req.body.name || '').replace(/\s+/g, ' ').trim();
    const phone = String(req.body.phone || '').trim().slice(0, 30);
    const area = String(req.body.area || '').trim().slice(0, 100);

    if (!name) {
      return res.status(400).json({ error: 'Technician name is required.' });
    }
    if (name.length > 120) {
      return res.status(400).json({ error: 'Technician name must be 120 characters or fewer.' });
    }

    const range = await reserveSequenceRange('technician_seq', 1);
    const tech = await Technician.create({
      sequenceNumber: range.start,
      registrationId: formatRegistrationId(config.regIdPrefix, range.start),
      name,
      normalizedName: name.toLowerCase(),
      phone,
      area,
      qrToken: generateSecureQrToken(),
    });

    return res.status(201).json({ technician: serializeTechnician(tech) });
  } catch (err) {
    console.error('Create technician error:', err);
    return res.status(500).json({ error: 'Failed to create technician.' });
  }
});

// Edit technician name/phone/area (invalidates PNG cache so invitation regenerates immediately)
router.patch('/:id', requireAuth, async (req, res) => {
  try {
    const tech = await Technician.findById(req.params.id);
    if (!tech) {
      return res.status(404).json({ error: 'Technician not found.' });
    }

    if (req.body.name !== undefined) {
      const name = String(req.body.name || '').replace(/\s+/g, ' ').trim();
      if (!name) return res.status(400).json({ error: 'Technician name cannot be empty.' });
      if (name.length > 120) return res.status(400).json({ error: 'Name exceeds 120 characters.' });
      tech.name = name;
      tech.normalizedName = name.toLowerCase();
    }
    if (req.body.phone !== undefined) {
      tech.phone = String(req.body.phone || '').trim().slice(0, 30);
    }
    if (req.body.area !== undefined) {
      tech.area = String(req.body.area || '').trim().slice(0, 100);
    }

    await tech.save();
    clearInvitationCacheForId(String(tech._id));

    return res.json({ technician: serializeTechnician(tech) });
  } catch (err) {
    console.error('Update technician error:', err);
    return res.status(500).json({ error: 'Failed to update technician.' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const deleted = await Technician.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Technician not found.' });
    }
    clearInvitationCacheForId(String(deleted._id));
    await ScanLog.deleteMany({ technicianId: deleted._id });
    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete technician error:', err);
    return res.status(500).json({ error: 'Failed to delete technician.' });
  }
});

module.exports = router;
