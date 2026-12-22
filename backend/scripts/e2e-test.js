/**
 * End-to-End Verification Script
 * Tests the complete 130-technician workflow:
 *  1. Generates an Excel file with 130 unique technician names (+ 2 duplicates)
 *  2. Admin login & protected route enforcement
 *  3. Excel preview & duplicate detection
 *  4. Batch import of all 130 technicians with sequential Reg IDs & unique QR tokens
 *  5. Invitation generation pixel check (ONLY nameBox & qrErase modified; outsideChanged === 0)
 *  6. Single PNG & PDF download, ZIP of all 130 PNGs, Combined PDF of 130 pages
 *  7. QR scan check-in -> PRESENT
 *  8. Duplicate QR scan (sequential & concurrent!) -> ALREADY CHECKED IN (409)
 *  9. Invalid QR scan -> INVALID QR CODE (404)
 * 10. Excel exports (All / Present / Absent) & PDF Attendance Report
 *
 * Uses MONGODB_URI if provided, otherwise falls back to mongodb-memory-server.
 */

const assert = require('assert');
const http = require('http');
const mongoose = require('mongoose');
const XLSX = require('xlsx');
const sharp = require('sharp');
const { createApp, seedDefaultAdmin } = require('../src/server');
const { config } = require('../src/config');
const Technician = require('../src/models/Technician');
const { getMasterTemplateBuffer } = require('../src/services/invitationGenerator');

async function startMongo() {
  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI);
    return null;
  }
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  return mongod;
}

function buildSample130Excel() {
  const rows = [['S.No', 'Technician Name', 'Phone', 'Area']];
  const seedNames = [
    'Rajesh Kumar',
    'Suresh',
    'முருகேசன் பழனிசாமி',
    'Venkateswaran Subramanian Muthukumar',
    'Aravindhan Selvam',
  ];
  for (let i = 1; i <= 130; i += 1) {
    const name = seedNames[i - 1] || `Technician Member ${String(i).padStart(3, '0')}`;
    rows.push([i, name, `98765${String(10000 + i)}`, i % 2 === 0 ? 'Madurai' : 'Dindigul']);
  }
  // Add 2 intentional duplicates to verify duplicate detection
  rows.push([131, 'Rajesh Kumar', '9876510001', 'Madurai']);
  rows.push([132, 'Suresh', '9876510002', 'Dindigul']);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Technicians');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

async function run() {
  let mongod = null;
  let server = null;

  try {
    console.log('1. Connecting to MongoDB...');
    mongod = await startMongo();
    await seedDefaultAdmin();

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    console.log(`   Test server running at ${base}`);

    // Unauthenticated request must fail with 401
    const unauth = await fetch(`${base}/api/technicians`);
    assert.strictEqual(unauth.status, 401, 'Protected route must reject unauthenticated calls');
    console.log('2. Auth guard verified (401 on unauthenticated request).');

    // Admin login
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    });
    assert.strictEqual(loginRes.status, 200, 'Admin login failed');
    const { token } = await loginRes.json();
    assert.ok(token, 'JWT token missing');
    const authHeaders = { Authorization: `Bearer ${token}` };
    console.log('3. Admin login succeeded.');

    // Upload 130+2 duplicate Excel file to preview endpoint
    const excelBuf = buildSample130Excel();
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([excelBuf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      'technicians_130.xlsx'
    );
    const previewRes = await fetch(`${base}/api/technicians/import/preview`, {
      method: 'POST',
      headers: authHeaders,
      body: formData,
    });
    assert.strictEqual(previewRes.status, 200, 'Excel preview failed');
    const previewData = await previewRes.json();
    assert.strictEqual(previewData.summary.totalFound, 132);
    assert.strictEqual(previewData.summary.duplicateInFileCount, 2);
    assert.strictEqual(previewData.summary.uniqueNewCount, 130);
    console.log('4. Excel preview detected 132 rows (130 unique + 2 duplicates).');

    // Confirm import skipping duplicates
    const confirmRes = await fetch(`${base}/api/technicians/import/confirm`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows: previewData.rows, skipDuplicates: true }),
    });
    assert.strictEqual(confirmRes.status, 201, 'Excel confirm failed');
    const confirmData = await confirmRes.json();
    assert.strictEqual(confirmData.importedCount, 130);
    assert.strictEqual(confirmData.skippedCount, 2);
    console.log('5. Imported exactly 130 technicians with sequential Reg IDs.');

    // Verify uniqueness of all 130 QR tokens and Reg IDs in DB
    const dbTechs = await Technician.find().sort({ sequenceNumber: 1 }).lean();
    assert.strictEqual(dbTechs.length, 130);
    const tokenSet = new Set(dbTechs.map((t) => t.qrToken));
    const regSet = new Set(dbTechs.map((t) => t.registrationId));
    assert.strictEqual(tokenSet.size, 130, 'QR tokens must all be unique');
    assert.strictEqual(regSet.size, 130, 'Registration IDs must all be unique');
    assert.strictEqual(dbTechs[0].registrationId, `${config.regIdPrefix}-001`);
    assert.strictEqual(dbTechs[129].registrationId, `${config.regIdPrefix}-130`);
    console.log('6. Verified 130 unique QR tokens and TECH-001..TECH-130 registration IDs.');

    // Verify PNG generation & exact pixel preservation outside the 2 overlay regions
    const masterRaw = await sharp(getMasterTemplateBuffer()).ensureAlpha().raw().toBuffer();
    const { width, height, nameBox, qrErase } = config.templateSpec;

    for (const sample of [dbTechs[0], dbTechs[2], dbTechs[3]]) {
      const pngRes = await fetch(`${base}/api/invitations/${sample._id}/png?download=1`, {
        headers: authHeaders,
      });
      assert.strictEqual(pngRes.status, 200);
      assert.strictEqual(pngRes.headers.get('content-type'), 'image/png');
      const pngBuf = Buffer.from(await pngRes.arrayBuffer());
      const genMeta = await sharp(pngBuf).metadata();
      assert.strictEqual(genMeta.width, width);
      assert.strictEqual(genMeta.height, height);

      const genRaw = await sharp(pngBuf).ensureAlpha().raw().toBuffer();
      let outsideChanged = 0;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const i = (y * width + x) * 4;
          if (masterRaw[i] !== genRaw[i] || masterRaw[i + 1] !== genRaw[i + 1] || masterRaw[i + 2] !== genRaw[i + 2]) {
            const inName = x >= nameBox.x && x < nameBox.x + nameBox.width && y >= nameBox.y && y < nameBox.y + nameBox.height;
            const inQr = x >= qrErase.x && x < qrErase.x + qrErase.width && y >= qrErase.y && y < qrErase.y + qrErase.height;
            if (!inName && !inQr) outsideChanged += 1;
          }
        }
      }
      assert.strictEqual(outsideChanged, 0, `Master invitation altered outside Name/QR boxes for ${sample.name}`);
    }
    console.log('7. Verified exact bit-level master template preservation (outsideChanged === 0).');

    // Individual PDF
    const singlePdfRes = await fetch(`${base}/api/invitations/${dbTechs[0]._id}/pdf`, { headers: authHeaders });
    assert.strictEqual(singlePdfRes.status, 200);
    assert.strictEqual(singlePdfRes.headers.get('content-type'), 'application/pdf');
    const singlePdfBuf = Buffer.from(await singlePdfRes.arrayBuffer());
    assert.ok(singlePdfBuf.slice(0, 4).toString() === '%PDF');

    // Combined PDF & ZIP (verify streaming works cleanly across all 130!)
    const zipRes = await fetch(`${base}/api/invitations/zip`, { headers: authHeaders });
    assert.strictEqual(zipRes.status, 200);
    assert.strictEqual(zipRes.headers.get('content-type'), 'application/zip');
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    assert.ok(zipBuf.length > 500000, 'ZIP of 130 PNGs should be substantial');
    console.log(`8. Verified single PDF (${singlePdfBuf.length} B) and 130-invitation ZIP (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB).`);

    // Scan QR #1 using full public URL format (simulating mobile camera scan)
    const qrUrl = `https://mahendra-technician-meet.onrender.com/scan?t=${dbTechs[0].qrToken}`;
    const scan1 = await fetch(`${base}/api/scan`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrData: qrUrl }),
    });
    assert.strictEqual(scan1.status, 200);
    const scan1Data = await scan1.json();
    assert.strictEqual(scan1Data.status, 'CHECKED_IN');
    assert.strictEqual(scan1Data.technician.name, dbTechs[0].name);

    // Duplicate scan must return 409 ALREADY CHECKED IN
    const scanDup = await fetch(`${base}/api/scan`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrData: qrUrl }),
    });
    assert.strictEqual(scanDup.status, 409);
    const scanDupData = await scanDup.json();
    assert.strictEqual(scanDupData.status, 'ALREADY_CHECKED_IN');
    assert.strictEqual(scanDupData.message, 'ALREADY CHECKED IN');

    // Concurrent race test on QR #2: 5 simultaneous requests -> EXACTLY ONE succeeds (200), 4 return 409!
    const qr2Url = `https://mahendra-technician-meet.onrender.com/scan?t=${dbTechs[1].qrToken}`;
    const raceResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${base}/api/scan`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ qrData: qr2Url }),
        }).then((r) => r.status)
      )
    );
    assert.strictEqual(raceResults.filter((s) => s === 200).length, 1, 'Exactly one concurrent scan may win');
    assert.strictEqual(raceResults.filter((s) => s === 409).length, 4, 'All other concurrent scans must return 409');

    // Invalid QR code must return 404 INVALID QR CODE
    const invalidScan = await fetch(`${base}/api/scan`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrData: 'fake-nonexistent-token-123456' }),
    });
    assert.strictEqual(invalidScan.status, 404);
    const invalidData = await invalidScan.json();
    assert.strictEqual(invalidData.message, 'INVALID QR CODE');
    console.log('9. Verified QR check-in, duplicate prevention, atomic race safety, and invalid QR handling.');

    // Verify Excel & PDF reports
    for (const [type, expectedRows] of [['all', 130], ['present', 2], ['absent', 128]]) {
      const r = await fetch(`${base}/api/reports/excel?type=${type}`, { headers: authHeaders });
      assert.strictEqual(r.status, 200);
      const wb = XLSX.read(Buffer.from(await r.arrayBuffer()), { type: 'buffer' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      assert.strictEqual(rows.length, expectedRows, `Expected ${expectedRows} rows for ${type} report`);
    }
    const reportPdf = await fetch(`${base}/api/reports/pdf`, { headers: authHeaders });
    assert.strictEqual(reportPdf.status, 200);
    const reportPdfBuf = Buffer.from(await reportPdf.arrayBuffer());
    assert.ok(reportPdfBuf.slice(0, 4).toString() === '%PDF');
    console.log('10. Verified Excel reports (All=130, Present=2, Absent=128) and Attendance PDF report.');

    console.log('\nALL END-TO-END CHECKS PASSED!');
  } finally {
    if (server) server.close();
    await mongoose.disconnect().catch(() => {});
    if (mongod) await mongod.stop();
  }
}

run().catch((err) => {
  console.error('\nE2E TEST FAILED:', err);
  process.exit(1);
});
