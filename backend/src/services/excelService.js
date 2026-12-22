const XLSX = require('xlsx');
const { formatCheckInDate, formatCheckInTime } = require('../utils/formatters');

const NAME_HEADER_HINTS = [
  'name',
  'technician name',
  'technician',
  'full name',
  'fullname',
  'participant',
  'member name',
  'emp name',
  'employee name',
  'பெயர்',
  'தொழில்நுட்ப',
];

const PHONE_HEADER_HINTS = ['phone', 'mobile', 'contact', 'number', 'cell', 'whatsapp', 'தொலைபேசி'];
const AREA_HEADER_HINTS = ['area', 'city', 'location', 'place', 'town', 'village', 'branch', 'address', 'ஊர்', 'இடம்'];

function normalizeHeader(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function findColumnIndex(headers, hints) {
  for (let i = 0; i < headers.length; i += 1) {
    const h = normalizeHeader(headers[i]);
    if (!h) continue;
    if (hints.some((hint) => h === hint)) return i;
  }
  for (let i = 0; i < headers.length; i += 1) {
    const h = normalizeHeader(headers[i]);
    if (!h) continue;
    if (hints.some((hint) => h.includes(hint))) return i;
  }
  return -1;
}

function looksLikeHeaderRow(row) {
  if (!Array.isArray(row)) return false;
  const joined = row.map(normalizeHeader).join(' ');
  return (
    NAME_HEADER_HINTS.some((hint) => joined.includes(hint)) ||
    PHONE_HEADER_HINTS.some((hint) => joined.includes(hint)) ||
    joined.includes('s.no') ||
    joined.includes('sl no') ||
    joined.includes('serial')
  );
}

/**
 * Parses an uploaded .xlsx or .xls buffer and extracts technician rows
 * with automatic column detection and intra-file duplicate flags.
 */
function parseTechniciansExcel(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded Excel file does not contain any worksheets.');
  }

  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });

  // Filter completely blank rows while remembering original Excel row numbers.
  const nonEmptyRows = rawRows
    .map((cells, idx) => ({
      excelRow: idx + 1,
      cells: Array.isArray(cells) ? cells.map((c) => String(c ?? '').trim()) : [],
    }))
    .filter((row) => row.cells.some((c) => c !== ''));

  if (nonEmptyRows.length === 0) {
    throw new Error('The uploaded Excel file is empty.');
  }

  let headerRowIdx = -1;
  // Scan the first 5 non-empty rows for a likely header row.
  for (let i = 0; i < Math.min(5, nonEmptyRows.length); i += 1) {
    if (looksLikeHeaderRow(nonEmptyRows[i].cells)) {
      headerRowIdx = i;
      break;
    }
  }

  let nameCol = 0;
  let phoneCol = -1;
  let areaCol = -1;
  let headers = [];
  let dataStartIdx = 0;

  if (headerRowIdx >= 0) {
    headers = nonEmptyRows[headerRowIdx].cells;
    nameCol = findColumnIndex(headers, NAME_HEADER_HINTS);
    phoneCol = findColumnIndex(headers, PHONE_HEADER_HINTS);
    areaCol = findColumnIndex(headers, AREA_HEADER_HINTS);
    dataStartIdx = headerRowIdx + 1;
  } else {
    // No clear header row: guess the column with mostly alphabetic names.
    const colCount = Math.max(...nonEmptyRows.slice(0, 10).map((r) => r.cells.length));
    let bestCol = 0;
    let bestScore = -1;
    for (let c = 0; c < colCount; c += 1) {
      let score = 0;
      for (const r of nonEmptyRows.slice(0, 15)) {
        const val = r.cells[c] || '';
        if (val && !/^\d+$/.test(val) && val.length >= 2) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestCol = c;
      }
    }
    nameCol = bestCol;
  }

  if (nameCol < 0) {
    // Fallback to first non-serial column
    nameCol = headers.length > 1 && /^(s\.?no|sl\.?\s*no|#|id|no\.?)$/i.test(headers[0]) ? 1 : 0;
  }

  const rows = [];
  const seenNames = new Map();

  for (let i = dataStartIdx; i < nonEmptyRows.length; i += 1) {
    const { excelRow, cells } = nonEmptyRows[i];
    const name = String(cells[nameCol] || '').replace(/\s+/g, ' ').trim();
    if (!name) continue;
    // Skip accidental trailing numeric-only totals or repeated header text
    if (/^\d+(\.\d+)?$/.test(name)) continue;

    const normalizedName = name.toLowerCase();
    const isDuplicateInFile = seenNames.has(normalizedName);
    if (!isDuplicateInFile) {
      seenNames.set(normalizedName, excelRow);
    }

    rows.push({
      tempId: `row-${excelRow}-${i}`,
      excelRow,
      name,
      normalizedName,
      phone: phoneCol >= 0 ? String(cells[phoneCol] || '').trim() : '',
      area: areaCol >= 0 ? String(cells[areaCol] || '').trim() : '',
      duplicateInFile: isDuplicateInFile,
      duplicateOfRow: isDuplicateInFile ? seenNames.get(normalizedName) : null,
    });
  }

  return {
    sheetName,
    sheetNames: workbook.SheetNames,
    detectedColumns: {
      nameColumn: headers[nameCol] || `Column ${nameCol + 1}`,
      phoneColumn: phoneCol >= 0 ? headers[phoneCol] || `Column ${phoneCol + 1}` : null,
      areaColumn: areaCol >= 0 ? headers[areaCol] || `Column ${areaCol + 1}` : null,
    },
    rows,
  };
}

/**
 * Generates an Excel (.xlsx) buffer for attendance export.
 */
function buildAttendanceExcelBuffer(technicians, filterLabel = 'All Technicians') {
  const data = technicians.map((t, index) => ({
    'S.No': index + 1,
    'Registration ID': t.registrationId,
    'Technician Name': t.name,
    Phone: t.phone || '',
    Area: t.area || '',
    'Attendance Status': t.attendanceStatus,
    'Check-in Date': formatCheckInDate(t.checkInAt),
    'Check-in Time': formatCheckInTime(t.checkInAt),
  }));

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(data);

  worksheet['!cols'] = [
    { wch: 7 },
    { wch: 16 },
    { wch: 30 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 15 },
    { wch: 15 },
  ];

  const safeSheet = filterLabel.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Attendance';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheet);

  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  parseTechniciansExcel,
  buildAttendanceExcelBuffer,
};
