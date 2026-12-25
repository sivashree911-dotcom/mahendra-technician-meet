const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const path = require('path');
const Technician = require('../models/Technician');
const ScanLog = require('../models/ScanLog');
const { reserveSequenceRange } = require('../models/Counter');
const { requireAuth } = require('../middleware/auth');
const { config } = require('../config');
const {
  parseTechniciansExcel,
  buildFailedRowsExcelBuffer,
  cleanText,
  normalizePhoneDigits,
  normalizeEmail,
  isValidEmail,
} = require('../services/excelService');
const { clearInvitationCacheForId } = require('../services/invitationGenerator');
const { generateSecureQrToken, formatRegistrationId } = require('../utils/tokens');
const { serializeTechnician, formatCheckInDate, formatCheckInTime } = require('../utils/formatters');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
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

/**
 * Builds fast lookup maps for existing database records so duplicate detection
 * matches by Guest ID, Email, Mobile Number (last 10 digits), or Name+Company.
 */
function buildExistingLookupMaps(existingDocs) {
  const byExternalId = new Map();
  const byEmail = new Map();
  const byPhone = new Map();
  const byNameCompany = new Map();
  const byNameOnly = new Map();

  for (const doc of existingDocs) {
    if (doc.externalGuestId) {
      byExternalId.set(doc.externalGuestId.toLowerCase(), doc);
    }
    if (doc.email) {
      byEmail.set(doc.email.toLowerCase(), doc);
    }
    const phoneKey = normalizePhoneDigits(doc.normalizedPhone || doc.phone);
    if (phoneKey.length >= 7) {
      byPhone.set(phoneKey, doc);
    }
    const nameComp = `${doc.normalizedName}|${cleanText(doc.companyName).toLowerCase()}`;
    byNameCompany.set(nameComp, doc);
    if (!byNameOnly.has(doc.normalizedName)) {
      byNameOnly.set(doc.normalizedName, doc);
    }
  }

  return { byExternalId, byEmail, byPhone, byNameCompany, byNameOnly };
}

function findMatchingExisting(row, maps) {
  if (row.externalGuestId) {
    const m = maps.byExternalId.get(row.externalGuestId.toLowerCase());
    if (m) return { doc: m, matchReason: `Guest ID (${row.externalGuestId})` };
  }
  if (row.email) {
    const m = maps.byEmail.get(row.email.toLowerCase());
    if (m) return { doc: m, matchReason: `Email (${row.email})` };
  }
  const phoneKey = normalizePhoneDigits(row.phone);
  if (phoneKey.length >= 7) {
    const m = maps.byPhone.get(phoneKey);
    if (m) return { doc: m, matchReason: `Mobile (${row.phone})` };
  }
  if (row.normalizedName) {
    const nameComp = `${row.normalizedName}|${cleanText(row.companyName).toLowerCase()}`;
    const mc = maps.byNameCompany.get(nameComp);
    if (mc) {
      return {
        doc: mc,
        matchReason: row.companyName ? 'Name & Company' : 'Existing Name',
      };
    }
    if (!row.companyName) {
      const mn = maps.byNameOnly.get(row.normalizedName);
      if (mn) return { doc: mn, matchReason: 'Existing Name' };
    }
  }
  return null;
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
        companyName: t.companyName || '',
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
      filter.$or = [
        { name: regex },
        { companyName: regex },
        { registrationId: regex },
        { externalGuestId: regex },
        { phone: regex },
        { email: regex },
        { designation: regex },
        { area: regex },
      ];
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

// Upload & preview Excel (.xlsx / .xls) with multi-sheet & manual column mapping support
router.post('/import/preview', requireAuth, (req, res) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || 'Invalid file upload.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an Excel file (.xlsx or .xls).' });
    }

    try {
      const sheetName = req.body.sheetName ? String(req.body.sheetName) : '';
      const hasHeader = req.body.hasHeader === 'false' ? false : undefined;
      let columnMapping = null;
      if (req.body.columnMapping) {
        try {
          columnMapping = JSON.parse(String(req.body.columnMapping));
        } catch {
          return res.status(400).json({ error: 'Invalid column mapping JSON.' });
        }
      }

      const parsed = parseTechniciansExcel(req.file.buffer, {
        sheetName,
        columnMapping,
        hasHeader,
      });

      const existing = await Technician.find(
        {},
        {
          _id: 1,
          registrationId: 1,
          externalGuestId: 1,
          name: 1,
          normalizedName: 1,
          companyName: 1,
          email: 1,
          phone: 1,
          normalizedPhone: 1,
        }
      ).lean();

      const lookupMaps = buildExistingLookupMaps(existing);

      const previewRows = parsed.rows.map((row) => {
        const match = row.isValid ? findMatchingExisting(row, lookupMaps) : null;
        return {
          ...row,
          duplicateInDatabase: Boolean(match),
          existingId: match ? String(match.doc._id) : null,
          existingRegistrationId: match ? match.doc.registrationId : null,
          existingName: match ? match.doc.name : null,
          dbDuplicateReason: match ? match.matchReason : '',
          // Default safe action: never silently overwrite existing guest data
          defaultAction: !row.isValid
            ? 'skip'
            : match
            ? 'skip'
            : row.duplicateInFile
            ? 'skip'
            : 'import',
        };
      });

      const invalidCount = previewRows.filter((r) => !r.isValid).length;
      const duplicateInFileCount = previewRows.filter((r) => r.isValid && r.duplicateInFile).length;
      const duplicateInDatabaseCount = previewRows.filter(
        (r) => r.isValid && !r.duplicateInFile && r.duplicateInDatabase
      ).length;
      const validNewCount = previewRows.filter(
        (r) => r.isValid && !r.duplicateInFile && !r.duplicateInDatabase
      ).length;

      return res.json({
        fileName: req.file.originalname,
        sheetName: parsed.sheetName,
        sheetNames: parsed.sheetNames,
        sheetSummaries: parsed.sheetSummaries,
        hasHeaderRow: parsed.hasHeaderRow,
        headerRowExcelNumber: parsed.headerRowExcelNumber,
        headers: parsed.headers,
        rawSampleRows: parsed.rawSampleRows,
        autoDetectedMapping: parsed.autoDetectedMapping,
        columnMapping: parsed.columnMapping,
        detectedColumns: parsed.detectedColumns,
        fieldDefinitions: parsed.fieldDefinitions,
        summary: {
          totalFound: previewRows.length,
          validRecords: previewRows.filter((r) => r.isValid).length,
          validNewCount,
          invalidCount,
          missingRequiredCount: previewRows.filter((r) =>
            (r.errors || []).some((e) => e.toLowerCase().includes('missing guest name'))
          ).length,
          duplicateInFileCount,
          duplicateInDatabaseCount,
          totalDuplicates: duplicateInFileCount + duplicateInDatabaseCount,
        },
        rows: previewRows,
      });
    } catch (err) {
      console.error('Excel preview error:', err);
      return res.status(400).json({ error: err.message || 'Could not read the Excel file.' });
    }
  });
});

// Download failed/skipped/duplicate records report as Excel (.xlsx)
router.post('/import/failed-report', requireAuth, (req, res) => {
  try {
    const failedRows = Array.isArray(req.body.failedRows) ? req.body.failedRows : [];
    const buffer = buildFailedRowsExcelBuffer(failedRows);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Mahendra_Import_Failed_Records.xlsx"'
    );
    return res.send(buffer);
  } catch (err) {
    console.error('Failed report error:', err);
    return res.status(500).json({ error: 'Could not generate failed-record report.' });
  }
});

// Confirm edited technician list: supports skip OR explicit update for duplicates,
// preserving existing QR tokens, registration IDs, and attendance history.
router.post('/import/confirm', requireAuth, async (req, res) => {
  try {
    const rawRows = Array.isArray(req.body.rows) ? req.body.rows : [];
    // duplicateAction: 'skip' (default safe mode) | 'update'
    const fallbackDuplicateAction =
      req.body.duplicateAction === 'update'
        ? 'update'
        : req.body.skipDuplicates === false
        ? 'import'
        : 'skip';

    if (rawRows.length === 0) {
      return res.status(400).json({ error: 'No records provided for import.' });
    }
    if (rawRows.length > 5000) {
      return res.status(400).json({ error: 'Maximum 5,000 rows per import batch.' });
    }

    const existingDocs = await Technician.find({}).lean();
    const lookupMaps = buildExistingLookupMaps(existingDocs);
    const seenBatchExternalIds = new Set();
    const seenBatchEmails = new Set();
    const seenBatchPhones = new Set();
    const seenBatchNameCompany = new Set();

    const toInsert = [];
    const toUpdate = [];
    const failedRows = [];
    let skippedCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;

    for (const row of rawRows) {
      const name = cleanText(row?.name);
      const companyName = cleanText(row?.companyName).slice(0, 160);
      const externalGuestId = cleanText(row?.externalGuestId).slice(0, 80);
      const email = normalizeEmail(row?.email).slice(0, 160);
      const phone = cleanText(row?.phone).slice(0, 30);
      const normalizedPhone = normalizePhoneDigits(phone);
      const designation = cleanText(row?.designation).slice(0, 120);
      const area = cleanText(row?.area).slice(0, 100);
      const eventName = cleanText(row?.eventName).slice(0, 160);
      const eventDate = cleanText(row?.eventDate).slice(0, 60);
      const eventTime = cleanText(row?.eventTime).slice(0, 60);
      const venue = cleanText(row?.venue).slice(0, 200);
      const sheetName = cleanText(row?.sheetName);
      const excelRow = row?.excelRow ?? '';
      const rowAction =
        row?.action === 'skip' || row?.action === 'update' || row?.action === 'import'
          ? row.action
          : null;

      // Validation
      if (!name) {
        errorCount += 1;
        failedRows.push({ sheetName, excelRow, name, companyName, phone, email, externalGuestId, status: 'ERROR', reason: 'Missing guest name' });
        continue;
      }
      if (name.length > 120) {
        errorCount += 1;
        failedRows.push({ sheetName, excelRow, name: name.slice(0, 60), companyName, phone, email, externalGuestId, status: 'ERROR', reason: 'Guest name exceeds 120 characters' });
        continue;
      }
      if (email && !isValidEmail(email)) {
        errorCount += 1;
        failedRows.push({ sheetName, excelRow, name, companyName, phone, email, externalGuestId, status: 'ERROR', reason: `Invalid email format (${email})` });
        continue;
      }

      const normalizedName = name.toLowerCase();
      const nameCompKey = `${normalizedName}|${companyName.toLowerCase()}`;

      // Check existing DB match first
      const candidate = {
        name,
        normalizedName,
        companyName,
        externalGuestId,
        email,
        phone,
        normalizedPhone,
      };
      const existingMatch = findMatchingExisting(candidate, lookupMaps);

      if (existingMatch) {
        duplicateCount += 1;
        const effectiveAction = rowAction || fallbackDuplicateAction;
        if (effectiveAction === 'update') {
          toUpdate.push({
            targetId: existingMatch.doc._id,
            registrationId: existingMatch.doc.registrationId,
            updates: {
              name,
              normalizedName,
              companyName: companyName || existingMatch.doc.companyName || '',
              externalGuestId: externalGuestId || existingMatch.doc.externalGuestId || '',
              email: email || existingMatch.doc.email || '',
              phone: phone || existingMatch.doc.phone || '',
              normalizedPhone: normalizedPhone || existingMatch.doc.normalizedPhone || '',
              designation: designation || existingMatch.doc.designation || '',
              area: area || existingMatch.doc.area || '',
              eventName: eventName || existingMatch.doc.eventName || '',
              eventDate: eventDate || existingMatch.doc.eventDate || '',
              eventTime: eventTime || existingMatch.doc.eventTime || '',
              venue: venue || existingMatch.doc.venue || '',
            },
          });
          continue;
        }
        if (effectiveAction === 'skip') {
          skippedCount += 1;
          failedRows.push({
            sheetName,
            excelRow,
            name,
            companyName,
            phone,
            email,
            externalGuestId,
            status: 'DUPLICATE',
            reason: `Skipped — already exists (${existingMatch.doc.registrationId}, matched by ${existingMatch.matchReason})`,
          });
          continue;
        }
      }

      // Check intra-batch duplicate
      const extKey = externalGuestId.toLowerCase();
      const phoneKey = normalizedPhone.length >= 7 ? normalizedPhone : '';
      const batchDupReason =
        (extKey && seenBatchExternalIds.has(extKey) && `Duplicate Guest ID (${externalGuestId}) in upload`) ||
        (email && seenBatchEmails.has(email) && `Duplicate Email (${email}) in upload`) ||
        (phoneKey && seenBatchPhones.has(phoneKey) && `Duplicate Mobile (${phone}) in upload`) ||
        (seenBatchNameCompany.has(nameCompKey) && `Duplicate Name${companyName ? ' & Company' : ''} in upload`) ||
        '';

      if (batchDupReason && (rowAction === 'skip' || (!rowAction && fallbackDuplicateAction !== 'import'))) {
        duplicateCount += 1;
        skippedCount += 1;
        failedRows.push({
          sheetName,
          excelRow,
          name,
          companyName,
          phone,
          email,
          externalGuestId,
          status: 'DUPLICATE',
          reason: batchDupReason,
        });
        continue;
      }

      if (extKey) seenBatchExternalIds.add(extKey);
      if (email) seenBatchEmails.add(email);
      if (phoneKey) seenBatchPhones.add(phoneKey);
      seenBatchNameCompany.add(nameCompKey);

      toInsert.push({
        name,
        normalizedName,
        companyName,
        externalGuestId,
        email,
        phone,
        normalizedPhone,
        designation,
        area,
        eventName,
        eventDate,
        eventTime,
        venue,
      });
    }

    if (toInsert.length === 0 && toUpdate.length === 0) {
      return res.status(400).json({
        error: 'No valid new or updatable records remained after validation/duplicate checks.',
        report: {
          totalInExcel: rawRows.length,
          importedCount: 0,
          updatedCount: 0,
          skippedCount,
          duplicateCount,
          errorCount,
          failedRows,
        },
      });
    }

    // Apply explicit updates WITHOUT touching qrToken, registrationId, attendanceStatus, or checkInAt
    let updatedCount = 0;
    for (const u of toUpdate) {
      await Technician.findByIdAndUpdate(u.targetId, { $set: u.updates });
      clearInvitationCacheForId(String(u.targetId));
      updatedCount += 1;
    }

    // Batch insert new records with atomic sequential Registration IDs + unique QR tokens
    let inserted = [];
    const importBatchId = `BATCH-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    if (toInsert.length > 0) {
      const range = await reserveSequenceRange('technician_seq', toInsert.length);
      const usedTokens = new Set();
      const docs = toInsert.map((item, idx) => {
        const sequenceNumber = range.start + idx;
        let qrToken = generateSecureQrToken();
        while (usedTokens.has(qrToken)) {
          qrToken = generateSecureQrToken();
        }
        usedTokens.add(qrToken);
        return {
          ...item,
          sequenceNumber,
          registrationId: formatRegistrationId(config.regIdPrefix, sequenceNumber),
          qrToken,
          attendanceStatus: 'ABSENT',
          checkInAt: null,
          importBatchId,
        };
      });
      inserted = await Technician.insertMany(docs, { ordered: true });
    }

    const stats = await computeStats();

    return res.status(201).json({
      importBatchId,
      importedCount: inserted.length,
      updatedCount,
      skippedCount,
      duplicateCount,
      errorCount,
      report: {
        totalInExcel: rawRows.length,
        importedCount: inserted.length,
        updatedCount,
        skippedCount,
        duplicateCount,
        errorCount,
        failedRows,
      },
      skipped: failedRows,
      stats,
      technicians: inserted.map(serializeTechnician),
    });
  } catch (err) {
    console.error('Excel confirm error:', err);
    return res.status(500).json({ error: 'Failed to save imported technicians.' });
  }
});

// Add a single technician/guest manually
router.post('/', requireAuth, async (req, res) => {
  try {
    const name = cleanText(req.body.name);
    const companyName = cleanText(req.body.companyName).slice(0, 160);
    const externalGuestId = cleanText(req.body.externalGuestId).slice(0, 80);
    const email = normalizeEmail(req.body.email).slice(0, 160);
    const phone = cleanText(req.body.phone).slice(0, 30);
    const designation = cleanText(req.body.designation).slice(0, 120);
    const area = cleanText(req.body.area).slice(0, 100);
    const eventName = cleanText(req.body.eventName).slice(0, 160);
    const eventDate = cleanText(req.body.eventDate).slice(0, 60);
    const eventTime = cleanText(req.body.eventTime).slice(0, 60);
    const venue = cleanText(req.body.venue).slice(0, 200);

    if (!name) {
      return res.status(400).json({ error: 'Guest name is required.' });
    }
    if (name.length > 120) {
      return res.status(400).json({ error: 'Guest name must be 120 characters or fewer.' });
    }
    if (email && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const range = await reserveSequenceRange('technician_seq', 1);
    const tech = await Technician.create({
      sequenceNumber: range.start,
      registrationId: formatRegistrationId(config.regIdPrefix, range.start),
      name,
      normalizedName: name.toLowerCase(),
      companyName,
      externalGuestId,
      email,
      phone,
      normalizedPhone: normalizePhoneDigits(phone),
      designation,
      area,
      eventName,
      eventDate,
      eventTime,
      venue,
      qrToken: generateSecureQrToken(),
    });

    return res.status(201).json({ technician: serializeTechnician(tech) });
  } catch (err) {
    console.error('Create technician error:', err);
    return res.status(500).json({ error: 'Failed to create guest record.' });
  }
});

// Edit guest details (never modifies QR token or attendance; regenerates invitation automatically)
router.patch('/:id', requireAuth, async (req, res) => {
  try {
    const tech = await Technician.findById(req.params.id);
    if (!tech) {
      return res.status(404).json({ error: 'Guest record not found.' });
    }

    if (req.body.name !== undefined) {
      const name = cleanText(req.body.name);
      if (!name) return res.status(400).json({ error: 'Guest name cannot be empty.' });
      if (name.length > 120) return res.status(400).json({ error: 'Name exceeds 120 characters.' });
      tech.name = name;
      tech.normalizedName = name.toLowerCase();
    }
    if (req.body.email !== undefined) {
      const email = normalizeEmail(req.body.email).slice(0, 160);
      if (email && !isValidEmail(email)) return res.status(400).json({ error: 'Invalid email address.' });
      tech.email = email;
    }
    if (req.body.phone !== undefined) {
      tech.phone = cleanText(req.body.phone).slice(0, 30);
      tech.normalizedPhone = normalizePhoneDigits(tech.phone);
    }

    const optionalFields = [
      ['companyName', 160],
      ['externalGuestId', 80],
      ['designation', 120],
      ['area', 100],
      ['eventName', 160],
      ['eventDate', 60],
      ['eventTime', 60],
      ['venue', 200],
    ];
    for (const [field, maxLen] of optionalFields) {
      if (req.body[field] !== undefined) {
        tech[field] = cleanText(req.body[field]).slice(0, maxLen);
      }
    }

    await tech.save();
    clearInvitationCacheForId(String(tech._id));

    return res.json({ technician: serializeTechnician(tech) });
  } catch (err) {
    console.error('Update technician error:', err);
    return res.status(500).json({ error: 'Failed to update guest record.' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const deleted = await Technician.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Guest record not found.' });
    }
    clearInvitationCacheForId(String(deleted._id));
    await ScanLog.deleteMany({ technicianId: deleted._id });
    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete technician error:', err);
    return res.status(500).json({ error: 'Failed to delete guest record.' });
  }
});

module.exports = router;
