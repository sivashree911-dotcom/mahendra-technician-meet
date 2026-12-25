const XLSX = require('xlsx');
const { formatCheckInDate, formatCheckInTime } = require('../utils/formatters');

const FIELD_DEFINITIONS = [
  {
    key: 'name',
    label: 'Guest Name',
    required: true,
    hints: [
      'guest name',
      'full name',
      'fullname',
      'technician name',
      'customer name',
      'participant name',
      'member name',
      'employee name',
      'emp name',
      'invitee name',
      'contact name',
      'attendee name',
      'name',
      'technician',
      'guest',
      'participant',
      'invitee',
      'பெயர்',
      'தொழில்நுட்ப',
    ],
  },
  {
    key: 'companyName',
    label: 'Company Name',
    required: false,
    hints: [
      'company name',
      'organisation name',
      'organization name',
      'organisation',
      'organization',
      'company',
      'firm name',
      'firm',
      'business name',
      'business',
      'shop name',
      'enterprise',
      'store name',
      'dealer name',
      'org',
      'நிறுவனம்',
    ],
  },
  {
    key: 'phone',
    label: 'Mobile / Phone',
    required: false,
    hints: [
      'mobile number',
      'phone number',
      'contact number',
      'mobile no',
      'phone no',
      'contact no',
      'whatsapp number',
      'whatsapp no',
      'whatsapp',
      'cell number',
      'mobile',
      'phone',
      'cell',
      'tel',
      'telephone',
      'mob',
      'தொலைபேசி',
      'கைபேசி',
    ],
  },
  {
    key: 'email',
    label: 'Email Address',
    required: false,
    hints: ['email address', 'e-mail address', 'email id', 'mail id', 'e-mail', 'email', 'mail', 'மின்னஞ்சல்'],
  },
  {
    key: 'designation',
    label: 'Designation',
    required: false,
    hints: ['designation', 'job title', 'position', 'role', 'title', 'occupation', 'profession', 'பதவி'],
  },
  {
    key: 'externalGuestId',
    label: 'Guest / Reg ID',
    required: false,
    hints: [
      'guest id',
      'registration id',
      'reg id',
      'reg no',
      'membership id',
      'member id',
      'emp id',
      'employee id',
      'invitee id',
      'badge id',
      'pass id',
      'ref id',
      'customer id',
      'code',
    ],
  },
  {
    key: 'eventName',
    label: 'Event Name',
    required: false,
    hints: ['event name', 'program name', 'programme', 'event title', 'event', 'program', 'meet'],
  },
  {
    key: 'eventDate',
    label: 'Event Date',
    required: false,
    hints: ['event date', 'function date', 'meet date', 'date', 'தேதி'],
  },
  {
    key: 'eventTime',
    label: 'Event Time',
    required: false,
    hints: ['event time', 'function time', 'meet time', 'timing', 'time', 'நேரம்'],
  },
  {
    key: 'venue',
    label: 'Venue',
    required: false,
    hints: ['event venue', 'venue name', 'venue', 'hall', 'mahal', 'address', 'full address', 'இடம்'],
  },
  {
    key: 'area',
    label: 'Area / City',
    required: false,
    hints: ['area', 'city', 'town', 'village', 'district', 'branch', 'region', 'place', 'location', 'ஊர்'],
  },
];

const SERIAL_HEADERS = new Set(['s.no', 's no', 'sno', 'sl.no', 'sl no', 'slno', 'sr no', 'sr.no', 'serial', 'serial no', '#', 'no', 'no.', 'index']);

function cleanText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\uFEFF\u200B-\u200D]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeHeader(value) {
  return cleanText(value)
    .toLowerCase()
    .replace(/[()[\]{}]/g, ' ')
    .replace(/[_./\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePhoneDigits(value) {
  const digits = String(value || '').replace(/\D+/g, '');
  if (!digits) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizeEmail(value) {
  return cleanText(value).toLowerCase();
}

function isValidEmail(email) {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function formatDateValue(date) {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}.${m}.${y}`;
}

function formatTimeValue(date) {
  let h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
}

function isExcelDateFormat(cell) {
  if (!cell || typeof cell !== 'object' || cell.t !== 'n') return false;
  const fmt = cell.z || '';
  if (!fmt || fmt === 'General' || fmt === '@') return false;
  try {
    return XLSX.SSF.is_date(fmt);
  } catch {
    return false;
  }
}

function formatExcelDateSerial(serial, fieldHint = '') {
  const parsed = XLSX.SSF.parse_date_code(serial);
  if (!parsed) return '';
  const hasDatePart = serial >= 1;
  const hasTimePart = parsed.H !== 0 || parsed.M !== 0 || parsed.S !== 0;

  if (fieldHint === 'eventTime' || (!hasDatePart && hasTimePart)) {
    const suffix = parsed.H >= 12 ? 'PM' : 'AM';
    const h12 = parsed.H % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(parsed.M).padStart(2, '0')} ${suffix}`;
  }
  const dateStr = `${String(parsed.d).padStart(2, '0')}.${String(parsed.m).padStart(2, '0')}.${parsed.y}`;
  if (fieldHint === 'eventDate' || !hasTimePart) {
    return dateStr;
  }
  const suffix = parsed.H >= 12 ? 'PM' : 'AM';
  const h12 = parsed.H % 12 || 12;
  return `${dateStr} ${String(h12).padStart(2, '0')}:${String(parsed.M).padStart(2, '0')} ${suffix}`;
}

/**
 * Safely converts any Excel cell (string, number, Date, boolean, formula result)
 * to a clean Unicode-safe string without scientific notation or timezone-shifted dates.
 */
function formatCellValue(cell, fieldHint = '') {
  if (cell === null || cell === undefined) return '';

  // Direct JS Date object (fallback if ever passed directly)
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    if (fieldHint === 'eventTime' || (cell.getFullYear() <= 1900 && (cell.getHours() || cell.getMinutes()))) {
      return formatTimeValue(cell);
    }
    if (cell.getHours() === 0 && cell.getMinutes() === 0 && cell.getSeconds() === 0) {
      return formatDateValue(cell);
    }
    return fieldHint === 'eventDate' ? formatDateValue(cell) : `${formatDateValue(cell)} ${formatTimeValue(cell)}`;
  }

  // Raw SheetJS cell object
  if (typeof cell === 'object' && ('v' in cell || 'w' in cell)) {
    if (cell.t === 'd' && cell.v instanceof Date && !Number.isNaN(cell.v.getTime())) {
      return formatCellValue(cell.v, fieldHint);
    }
    if (cell.t === 'n') {
      // Timezone-safe Excel date/time serial parsing (fixes IST/UTC 1-day shift!)
      if (isExcelDateFormat(cell)) {
        const formatted = formatExcelDateSerial(cell.v, fieldHint);
        if (formatted) return formatted;
      }
      // Excel numeric time fraction (0 < n < 1)
      if (fieldHint === 'eventTime' && cell.v >= 0 && cell.v < 1) {
        return formatExcelDateSerial(cell.v, 'eventTime');
      }
      // Large integers (phone numbers) — avoid scientific notation like 9.87654E+09
      if (Number.isFinite(cell.v) && Math.abs(cell.v - Math.round(cell.v)) < 1e-9) {
        return String(Math.round(cell.v));
      }
      return cleanText(cell.w ?? cell.v);
    }
    if (cell.t === 'b') return cell.v ? 'Yes' : 'No';
    if (cell.t === 'e') return '';
    return cleanText(cell.v ?? cell.w ?? '');
  }

  if (typeof cell === 'number') {
    if (!Number.isFinite(cell)) return '';
    if (Math.abs(cell - Math.round(cell)) < 1e-9) {
      return String(Math.round(cell));
    }
    return cleanText(cell);
  }

  return cleanText(cell);
}

/**
 * Extracts a 2D grid of cell objects from a worksheet while expanding safe merged cells.
 * Title banners merged across almost the whole sheet width are NOT expanded into guest rows.
 */
function extractSheetGrid(sheet) {
  const ref = sheet['!ref'];
  if (!ref) return [];

  const range = XLSX.utils.decode_range(ref);
  const maxRows = Math.min(range.e.r, range.s.r + 5000); // Safety cap against corrupt 1M-row sheets
  const maxCols = Math.min(range.e.c, range.s.c + 80);
  const totalCols = maxCols - range.s.c + 1;

  // Build merge lookup: top-left value copied to merged cells (unless huge horizontal banner)
  const mergeMap = new Map();
  const merges = Array.isArray(sheet['!merges']) ? sheet['!merges'] : [];
  for (const m of merges) {
    const spanCols = m.e.c - m.s.c + 1;
    const spanRows = m.e.r - m.s.r + 1;
    // Skip wide banner merges (e.g., sheet title spanning >= 3 cols in a single row)
    if (spanCols >= 3 && spanRows === 1 && totalCols >= 3) continue;
    const topLeftAddr = XLSX.utils.encode_cell({ r: m.s.r, c: m.s.c });
    const topLeftCell = sheet[topLeftAddr];
    if (!topLeftCell) continue;
    for (let r = m.s.r; r <= Math.min(m.e.r, maxRows); r += 1) {
      for (let c = m.s.c; c <= Math.min(m.e.c, maxCols); c += 1) {
        if (r === m.s.r && c === m.s.c) continue;
        // Fill missing OR blank cells inside merge range so merged values inherit cleanly
        const targetAddr = XLSX.utils.encode_cell({ r, c });
        const existingTarget = sheet[targetAddr];
        if (!existingTarget || cleanText(formatCellValue(existingTarget)) === '') {
          mergeMap.set(`${r}:${c}`, topLeftCell);
        }
      }
    }
  }

  const grid = [];
  for (let r = range.s.r; r <= maxRows; r += 1) {
    const rowCells = [];
    let hasValue = false;
    for (let c = range.s.c; c <= maxCols; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const rawCell = sheet[addr];
      const cell = mergeMap.get(`${r}:${c}`) || rawCell || null;
      rowCells.push(cell);
      if (cell && cleanText(formatCellValue(cell)) !== '') {
        hasValue = true;
      }
    }
    grid.push({ excelRow: r + 1, cells: rowCells, hasValue });
  }

  // Trim trailing empty rows so we don't report empty formatted Excel rows as errors
  while (grid.length > 0 && !grid[grid.length - 1].hasValue) {
    grid.pop();
  }

  return grid;
}

/**
 * Scores a row to determine if it is a column header row.
 */
function scoreHeaderRow(cells) {
  let score = 0;
  let nonEmpty = 0;
  let matchedFields = 0;
  const normalizedCells = cells.map((c) => normalizeHeader(formatCellValue(c)));

  for (const h of normalizedCells) {
    if (!h) continue;
    nonEmpty += 1;
    if (h.length > 60) continue; // Sentences/banners are rarely headers
    if (SERIAL_HEADERS.has(h)) {
      score += 3;
      matchedFields += 1;
      continue;
    }
    let matched = false;
    for (const def of FIELD_DEFINITIONS) {
      if (def.hints.some((hint) => h === hint)) {
        score += def.key === 'name' ? 8 : 5;
        matched = true;
        break;
      }
      if (def.hints.some((hint) => hint.length >= 4 && h.includes(hint))) {
        score += def.key === 'name' ? 5 : 3;
        matched = true;
        break;
      }
    }
    if (matched) matchedFields += 1;
  }

  // Penalize single-cell title banners
  if (nonEmpty <= 1 && matchedFields <= 1) score -= 4;
  return { score, matchedFields, nonEmpty };
}

function detectHeaderRowIndex(grid) {
  const nonEmptyEntries = grid
    .map((row, idx) => ({ row, idx }))
    .filter((x) => x.row.hasValue)
    .slice(0, 20);

  let best = { idx: -1, score: 0, matchedFields: 0 };
  for (const entry of nonEmptyEntries) {
    const res = scoreHeaderRow(entry.row.cells);
    if (res.score > best.score || (res.score === best.score && res.matchedFields > best.matchedFields)) {
      best = { idx: entry.idx, score: res.score, matchedFields: res.matchedFields };
    }
  }

  // Only treat as header row if it strongly resembles known headers.
  if (best.score >= 5) return best.idx;

  // Secondary heuristic for completely unfamiliar header names (e.g., ColAlpha, Firm, Cell):
  // If the first non-empty row has >=2 short non-numeric text cells and the following row
  // contains at least one phone/number/email value, treat the first row as headers.
  if (nonEmptyEntries.length >= 2) {
    const first = nonEmptyEntries[0].row.cells.map((c) => cleanText(formatCellValue(c))).filter(Boolean);
    const second = nonEmptyEntries[1].row.cells.map((c) => cleanText(formatCellValue(c))).filter(Boolean);
    const firstAllShortText = first.length >= 2 && first.every((v) => v.length <= 30 && !/^\d{6,}$/.test(v) && !v.includes('@'));
    const secondHasDataLike = second.some((v) => /\d{5,}/.test(v) || v.includes('@'));
    if (firstAllShortText && secondHasDataLike) {
      return nonEmptyEntries[0].idx;
    }
  }

  return -1;
}

function autoDetectColumnMapping(headers) {
  const mapping = {};
  const usedCols = new Set();

  // Pass 1: exact matches (highest priority)
  for (const def of FIELD_DEFINITIONS) {
    for (let c = 0; c < headers.length; c += 1) {
      if (usedCols.has(c)) continue;
      const h = normalizeHeader(headers[c]);
      if (!h) continue;
      if (def.hints.some((hint) => h === hint)) {
        mapping[def.key] = c;
        usedCols.add(c);
        break;
      }
    }
  }

  // Pass 2: substring matches (skip very short hints like 'org' matching 'original')
  for (const def of FIELD_DEFINITIONS) {
    if (mapping[def.key] !== undefined) continue;
    for (let c = 0; c < headers.length; c += 1) {
      if (usedCols.has(c)) continue;
      const h = normalizeHeader(headers[c]);
      if (!h) continue;
      if (def.hints.some((hint) => hint.length >= 4 && h.includes(hint))) {
        mapping[def.key] = c;
        usedCols.add(c);
        break;
      }
    }
  }

  // Pass 3: avoid assigning serial number column to `name`
  if (mapping.name === undefined) {
    for (let c = 0; c < headers.length; c += 1) {
      if (usedCols.has(c)) continue;
      const h = normalizeHeader(headers[c]);
      if (h && SERIAL_HEADERS.has(h)) continue;
      mapping.name = c;
      break;
    }
  }

  return mapping;
}

function sanitizeManualMapping(manualMapping, maxColCount) {
  if (!manualMapping || typeof manualMapping !== 'object') return null;
  const clean = {};
  for (const def of FIELD_DEFINITIONS) {
    const val = manualMapping[def.key];
    if (val === '' || val === null || val === undefined || Number(val) < 0) continue;
    const idx = Number(val);
    if (Number.isInteger(idx) && idx >= 0 && idx < maxColCount) {
      clean[def.key] = idx;
    }
  }
  return clean;
}

function buildHeadersList(grid, headerRowIdx) {
  const maxCols = Math.max(
    1,
    ...grid.slice(0, 50).map((r) => r.cells.length)
  );
  const rawHeaders = [];
  for (let c = 0; c < maxCols; c += 1) {
    const label =
      headerRowIdx >= 0
        ? cleanText(formatCellValue(grid[headerRowIdx].cells[c]))
        : '';
    rawHeaders.push(label || `Column ${XLSX.utils.encode_col(c)}`);
  }
  return rawHeaders;
}

function parseSingleSheet(sheetName, sheet, manualMapping = null, options = {}) {
  const grid = extractSheetGrid(sheet);
  if (grid.length === 0) {
    return {
      sheetName,
      hasHeaderRow: false,
      headerRowExcelNumber: null,
      headers: [],
      columnMapping: {},
      rawSampleRows: [],
      rows: [],
    };
  }

  const headerRowIdx = options.hasHeader === false ? -1 : detectHeaderRowIndex(grid);
  const headers = buildHeadersList(grid, headerRowIdx);
  const autoMapping = autoDetectColumnMapping(headers);
  const sanitizedManual = sanitizeManualMapping(manualMapping, headers.length);
  const columnMapping = sanitizedManual || autoMapping;

  const dataStartIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  const dataRows = grid.slice(dataStartIdx).filter((r) => r.hasValue);

  const rawSampleRows = dataRows.slice(0, 3).map((r) =>
    headers.map((_, c) => formatCellValue(r.cells[c]))
  );

  const rows = [];
  for (const r of dataRows) {
    const getField = (fieldKey) => {
      const colIdx = columnMapping[fieldKey];
      if (colIdx === undefined || colIdx < 0) return '';
      return formatCellValue(r.cells[colIdx], fieldKey);
    };

    const rawName = getField('name');
    const companyName = getField('companyName');
    const phone = getField('phone');
    const email = normalizeEmail(getField('email'));
    const designation = getField('designation');
    const externalGuestId = getField('externalGuestId');
    const eventName = getField('eventName');
    const eventDate = getField('eventDate');
    const eventTime = getField('eventTime');
    const venue = getField('venue');
    const area = getField('area');

    // Skip an exact repeated header row inside multi-page Excel exports
    if (
      headerRowIdx >= 0 &&
      rawName &&
      normalizeHeader(rawName) === normalizeHeader(headers[columnMapping.name] || '')
    ) {
      continue;
    }

    const errors = [];
    if (!rawName) {
      errors.push('Missing guest name');
    } else if (rawName.length > 120) {
      errors.push('Guest name exceeds 120 characters');
    }
    if (email && !isValidEmail(email)) {
      errors.push(`Invalid email format (${email})`);
    }

    const normalizedName = rawName.toLowerCase();
    const normalizedPhone = normalizePhoneDigits(phone);

    rows.push({
      tempId: `${sheetName}-r${r.excelRow}`,
      sheetName,
      excelRow: r.excelRow,
      name: rawName,
      normalizedName,
      companyName,
      externalGuestId,
      email,
      phone,
      normalizedPhone,
      designation,
      eventName,
      eventDate,
      eventTime,
      venue,
      area,
      errors,
      isValid: errors.length === 0,
    });
  }

  return {
    sheetName,
    hasHeaderRow: headerRowIdx >= 0,
    headerRowExcelNumber: headerRowIdx >= 0 ? grid[headerRowIdx].excelRow : null,
    headers,
    autoDetectedMapping: autoMapping,
    columnMapping,
    rawSampleRows,
    rows,
  };
}

/**
 * Computes deterministic intra-file duplicate flags using:
 *   1. External Guest ID (strongest)
 *   2. Email address
 *   3. Mobile number (last 10 digits)
 *   4. Normalized Name + Company Name
 */
function annotateIntraFileDuplicates(rows) {
  const seenExternalIds = new Map();
  const seenEmails = new Map();
  const seenPhones = new Map();
  const seenNameCompany = new Map();

  return rows.map((row) => {
    let duplicateInFile = false;
    let duplicateReason = '';
    let duplicateOfRow = null;

    if (row.isValid) {
      const extKey = row.externalGuestId ? row.externalGuestId.toLowerCase() : '';
      const emailKey = row.email || '';
      const phoneKey = row.normalizedPhone.length >= 7 ? row.normalizedPhone : '';
      const nameCompKey = `${row.normalizedName}|${cleanText(row.companyName).toLowerCase()}`;

      if (extKey && seenExternalIds.has(extKey)) {
        duplicateInFile = true;
        duplicateReason = `Duplicate Guest ID (${row.externalGuestId})`;
        duplicateOfRow = seenExternalIds.get(extKey);
      } else if (emailKey && seenEmails.has(emailKey)) {
        duplicateInFile = true;
        duplicateReason = `Duplicate Email (${row.email})`;
        duplicateOfRow = seenEmails.get(emailKey);
      } else if (phoneKey && seenPhones.has(phoneKey)) {
        duplicateInFile = true;
        duplicateReason = `Duplicate Mobile (${row.phone})`;
        duplicateOfRow = seenPhones.get(phoneKey);
      } else if (seenNameCompany.has(nameCompKey)) {
        duplicateInFile = true;
        duplicateReason = row.companyName
          ? `Duplicate Name + Company`
          : `Duplicate Name`;
        duplicateOfRow = seenNameCompany.get(nameCompKey);
      }

      if (extKey && !seenExternalIds.has(extKey)) seenExternalIds.set(extKey, row.excelRow);
      if (emailKey && !seenEmails.has(emailKey)) seenEmails.set(emailKey, row.excelRow);
      if (phoneKey && !seenPhones.has(phoneKey)) seenPhones.set(phoneKey, row.excelRow);
      if (!seenNameCompany.has(nameCompKey)) seenNameCompany.set(nameCompKey, row.excelRow);
    }

    return {
      ...row,
      duplicateInFile,
      duplicateReason,
      duplicateOfRow,
    };
  });
}

/**
 * Parses an uploaded .xlsx or .xls buffer with multi-sheet support,
 * merged-cell handling, Unicode (Tamil/English) preservation, date/phone
 * safety, auto-detection, and optional manual column mapping.
 */
function parseTechniciansExcel(buffer, options = {}) {
  const workbook = XLSX.read(buffer, {
    type: 'buffer',
    cellDates: false,
    cellNF: true,
    raw: true,
  });

  if (!Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    throw new Error('The uploaded Excel file does not contain any worksheets.');
  }

  const sheetSummaries = workbook.SheetNames.map((name) => {
    const s = workbook.Sheets[name];
    const ref = s['!ref'];
    const rowCount = ref ? XLSX.utils.decode_range(ref).e.r + 1 : 0;
    return { name, estimatedRows: rowCount };
  });

  const requestedSheet = options.sheetName || '';
  const readAllSheets = requestedSheet === '__ALL__';
  const targetSheetNames = readAllSheets
    ? workbook.SheetNames
    : requestedSheet && workbook.SheetNames.includes(requestedSheet)
    ? [requestedSheet]
    : [workbook.SheetNames[0]];

  let allRows = [];
  let primarySheetInfo = null;

  for (const sName of targetSheetNames) {
    const parsed = parseSingleSheet(
      sName,
      workbook.Sheets[sName],
      options.columnMapping || null,
      { hasHeader: options.hasHeader }
    );
    if (!primarySheetInfo) {
      primarySheetInfo = parsed;
    }
    allRows = allRows.concat(parsed.rows);
  }

  const annotatedRows = annotateIntraFileDuplicates(allRows);

  const detectedColumns = {};
  if (primarySheetInfo) {
    for (const def of FIELD_DEFINITIONS) {
      const idx = primarySheetInfo.columnMapping[def.key];
      detectedColumns[def.key] = idx !== undefined && idx >= 0 ? primarySheetInfo.headers[idx] || null : null;
    }
  }

  return {
    sheetName: readAllSheets ? '__ALL__' : targetSheetNames[0],
    sheetNames: workbook.SheetNames,
    sheetSummaries,
    hasHeaderRow: primarySheetInfo?.hasHeaderRow ?? false,
    headerRowExcelNumber: primarySheetInfo?.headerRowExcelNumber ?? null,
    headers: primarySheetInfo?.headers || [],
    rawSampleRows: primarySheetInfo?.rawSampleRows || [],
    autoDetectedMapping: primarySheetInfo?.autoDetectedMapping || {},
    columnMapping: primarySheetInfo?.columnMapping || {},
    detectedColumns,
    fieldDefinitions: FIELD_DEFINITIONS.map(({ key, label, required }) => ({ key, label, required })),
    rows: annotatedRows,
  };
}

/**
 * Generates an Excel (.xlsx) buffer for attendance export.
 */
function buildAttendanceExcelBuffer(technicians, filterLabel = 'All Technicians') {
  const data = technicians.map((t, index) => ({
    'S.No': index + 1,
    'Registration ID': t.registrationId,
    'Guest ID': t.externalGuestId || '',
    'Guest Name': t.name,
    'Company Name': t.companyName || '',
    Designation: t.designation || '',
    Mobile: t.phone || '',
    Email: t.email || '',
    Area: t.area || '',
    'Event Name': t.eventName || '',
    'Event Date': t.eventDate || '',
    'Event Time': t.eventTime || '',
    Venue: t.venue || '',
    'Attendance Status': t.attendanceStatus,
    'Check-in Date': formatCheckInDate(t.checkInAt),
    'Check-in Time': formatCheckInTime(t.checkInAt),
  }));

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(data);
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 15 },
    { wch: 14 },
    { wch: 28 },
    { wch: 26 },
    { wch: 18 },
    { wch: 15 },
    { wch: 26 },
    { wch: 18 },
    { wch: 22 },
    { wch: 14 },
    { wch: 13 },
    { wch: 26 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
  ];

  const safeSheet = filterLabel.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Attendance';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);

  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * Generates a downloadable Excel report for failed, skipped, or duplicate rows.
 */
function buildFailedRowsExcelBuffer(failedRows) {
  const data = (failedRows || []).map((row, index) => ({
    'S.No': index + 1,
    Sheet: row.sheetName || '',
    'Excel Row': row.excelRow || '',
    'Guest Name': row.name || '',
    'Company Name': row.companyName || '',
    Mobile: row.phone || '',
    Email: row.email || '',
    'Guest ID': row.externalGuestId || '',
    Status: row.status || 'ERROR',
    Reason: row.reason || '',
  }));

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(data);
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 10 },
    { wch: 28 },
    { wch: 24 },
    { wch: 15 },
    { wch: 26 },
    { wch: 14 },
    { wch: 14 },
    { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Failed Records');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  FIELD_DEFINITIONS,
  cleanText,
  normalizePhoneDigits,
  normalizeEmail,
  isValidEmail,
  parseTechniciansExcel,
  buildAttendanceExcelBuffer,
  buildFailedRowsExcelBuffer,
};
