const fs = require('fs');
const crypto = require('crypto');
const sharp = require('sharp');
const QRCode = require('qrcode');
const PDFDocument = require('pdfkit');
const archiver = require('archiver');
const { config } = require('../config');
const { safeFilename } = require('../utils/tokens');

let masterBufferCache = null;
let masterMetaCache = null;

// Small bounded cache (~25 MB max) so Render Free tier stays well within RAM limits.
const pngCache = new Map();
const MAX_PNG_CACHE = 20;

function getMasterTemplateBuffer() {
  if (!masterBufferCache) {
    masterBufferCache = fs.readFileSync(config.masterTemplatePath);
  }
  return masterBufferCache;
}

async function getTemplateMeta() {
  if (!masterMetaCache) {
    const buf = getMasterTemplateBuffer();
    const meta = await sharp(buf).metadata();
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    masterMetaCache = {
      width: meta.width,
      height: meta.height,
      format: meta.format,
      bytes: buf.length,
      sha256,
      spec: config.templateSpec,
    };
  }
  return masterMetaCache;
}

function escapePangoMarkup(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildQrPayloadUrl(qrToken, baseUrl) {
  const cleanBase = String(baseUrl || config.publicAppUrl || 'http://localhost:5000').replace(/\/+$/, '');
  return `${cleanBase}/scan?t=${encodeURIComponent(qrToken)}`;
}

async function renderSingleLineText(escapedName, ptSize, color) {
  const pangoText = `<span foreground="${color}" font_family="Arial, Noto Sans, Noto Sans Tamil, sans-serif" font_weight="bold" size="${Math.round(ptSize * 1024)}">${escapedName}</span>`;
  return sharp({
    text: {
      text: pangoText,
      rgba: true,
      dpi: 72,
      align: 'centre',
      wrap: 'none',
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
}

async function renderWrappedText(escapedName, ptSize, maxWidth, color) {
  const pangoText = `<span foreground="${color}" font_family="Arial, Noto Sans, Noto Sans Tamil, sans-serif" font_weight="bold" size="${Math.round(ptSize * 1024)}">${escapedName}</span>`;
  return sharp({
    text: {
      text: pangoText,
      rgba: true,
      dpi: 72,
      width: maxWidth,
      align: 'centre',
      wrap: 'word-char',
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
}

/**
 * Renders the technician's name sized to fit strictly inside the Name box.
 * Never overflows, overlaps the "பெயர்" pill, person icon, or green border.
 */
async function renderFittedNameBuffer(rawName) {
  const { width: boxW, height: boxH, color } = config.templateSpec.nameBox;
  const maxW = boxW - 10;
  const maxH = boxH - 2;
  const cleanName = String(rawName || '').replace(/\s+/g, ' ').trim();
  const escaped = escapePangoMarkup(cleanName);

  // Try crisp single-line sizes first (large & readable for typical names).
  const singleLineSizes = [25, 23, 21, 19, 17, 15, 14, 13, 12];
  for (const pt of singleLineSizes) {
    const rendered = await renderSingleLineText(escaped, pt, color);
    if (rendered.info.width <= maxW && rendered.info.height <= maxH) {
      return rendered;
    }
  }

  // Fallback: smart 2-line wrapping for unusually long names.
  const wrappedSizes = [15, 14, 13, 12, 11, 10, 9];
  let lastRendered = null;
  for (const pt of wrappedSizes) {
    const rendered = await renderWrappedText(escaped, pt, maxW, color);
    lastRendered = rendered;
    if (rendered.info.width <= maxW && rendered.info.height <= maxH) {
      return rendered;
    }
  }

  // Hard mathematical clamp so text can NEVER escape the box under any circumstance.
  const clamped = await sharp(lastRendered.data)
    .resize({
      width: maxW,
      height: maxH,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .png()
    .toBuffer({ resolveWithObject: true });
  return clamped;
}

/**
 * Generates a razor-sharp white-background QR code PNG buffer sized strictly
 * for the existing QR corner-bracket frame.
 */
async function renderQrBuffer(qrToken, baseUrl) {
  const { size } = config.templateSpec.qrCode;
  const payload = buildQrPayloadUrl(qrToken, baseUrl);
  const rawQr = await QRCode.toBuffer(payload, {
    type: 'png',
    width: size * 2,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
  return sharp(rawQr)
    .resize(size, size, { kernel: sharp.kernel.nearest })
    .png()
    .toBuffer();
}

/**
 * Generates a personalized invitation PNG buffer using the exact original
 * master invitation image with ONLY the Name box and QR code area modified.
 */
async function generateInvitationPng(technician, baseUrl, { useCache = true } = {}) {
  const meta = await getTemplateMeta();
  const cacheKey = `${meta.sha256.slice(0, 12)}|${technician._id || technician.id}|${technician.name}|${technician.qrToken}|${baseUrl}`;
  if (useCache && pngCache.has(cacheKey)) {
    return pngCache.get(cacheKey);
  }

  const { nameErase, nameBox, qrErase, qrCode } = config.templateSpec;
  const masterBuf = getMasterTemplateBuffer();

  const tasks = [
    sharp({
      create: {
        width: qrErase.width,
        height: qrErase.height,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
    })
      .png()
      .toBuffer(),
    renderQrBuffer(technician.qrToken, baseUrl),
    renderFittedNameBuffer(technician.name),
  ];

  if (nameErase) {
    tasks.push(
      sharp({
        create: {
          width: nameErase.width,
          height: nameErase.height,
          channels: 4,
          background: { r: 255, g: 255, b: 255, alpha: 1 },
        },
      })
        .png()
        .toBuffer()
    );
  }

  const [erasePatch, qrBuf, nameRendered, nameErasePatch] = await Promise.all(tasks);

  const nameLeft = Math.round(nameBox.x + (nameBox.width - nameRendered.info.width) / 2);
  const nameTop = Math.round(nameBox.y + (nameBox.height - nameRendered.info.height) / 2);

  const composites = [];
  if (nameErase && nameErasePatch) {
    composites.push({
      input: nameErasePatch,
      left: nameErase.x,
      top: nameErase.y,
    });
  }
  composites.push(
    {
      input: erasePatch,
      left: qrErase.x,
      top: qrErase.y,
    },
    {
      input: qrBuf,
      left: qrCode.x,
      top: qrCode.y,
    },
    {
      input: nameRendered.data,
      left: nameLeft,
      top: nameTop,
    }
  );

  const output = await sharp(masterBuf)
    .composite(composites)
    .png({ compressionLevel: 6 })
    .toBuffer();

  if (useCache) {
    if (pngCache.size >= MAX_PNG_CACHE) {
      const oldestKey = pngCache.keys().next().value;
      pngCache.delete(oldestKey);
    }
    pngCache.set(cacheKey, output);
  }
  return output;
}

function clearInvitationCacheForId(id) {
  const needle = `|${id}|`;
  for (const key of pngCache.keys()) {
    if (key.includes(needle)) {
      pngCache.delete(key);
    }
  }
}

function clearAllInvitationCache() {
  pngCache.clear();
}

/**
 * Streams a single personalized invitation as a full-bleed PDF keeping exact
 * original proportions and resolution.
 */
async function streamSingleInvitationPdf(technician, baseUrl, res) {
  const pngBuffer = await generateInvitationPng(technician, baseUrl);
  const { width, height } = config.templateSpec;
  const filename = `${technician.registrationId}_${safeFilename(technician.name)}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const doc = new PDFDocument({
    size: [width, height],
    margin: 0,
    info: {
      Title: `Invitation - ${technician.name} (${technician.registrationId})`,
      Author: config.eventInfo.companyName,
    },
  });
  doc.pipe(res);
  doc.image(pngBuffer, 0, 0, { width, height });
  doc.end();
}

/**
 * Streams a combined PDF containing one page per technician in sequence order.
 */
async function streamCombinedInvitationsPdf(technicians, baseUrl, res) {
  const { width, height } = config.templateSpec;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="Mahendra_Technician_Meet_All_Invitations.pdf"'
  );

  const doc = new PDFDocument({
    autoFirstPage: false,
    margin: 0,
    info: {
      Title: `${config.eventInfo.companyName} - Technician Meet Invitations (${technicians.length})`,
      Author: config.eventInfo.companyName,
    },
  });
  doc.pipe(res);

  for (const tech of technicians) {
    const pngBuffer = await generateInvitationPng(tech, baseUrl, { useCache: false });
    doc.addPage({ size: [width, height], margin: 0 });
    doc.image(pngBuffer, 0, 0, { width, height });
  }

  doc.end();
}

/**
 * Streams a ZIP archive containing all personalized PNG invitations.
 */
async function streamInvitationsZip(technicians, baseUrl, res) {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="Mahendra_Technician_Meet_Invitations.zip"'
  );

  const archive = archiver('zip', { zlib: { level: 5 } });
  archive.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({ error: `Failed to generate ZIP archive: ${err.message}` });
    } else {
      res.end();
    }
  });

  archive.pipe(res);

  for (const tech of technicians) {
    const pngBuffer = await generateInvitationPng(tech, baseUrl, { useCache: false });
    const seq = String(tech.sequenceNumber).padStart(3, '0');
    const filename = `${seq}_${tech.registrationId}_${safeFilename(tech.name)}.png`;
    archive.append(pngBuffer, { name: filename });
  }

  await archive.finalize();
}

module.exports = {
  getMasterTemplateBuffer,
  getTemplateMeta,
  buildQrPayloadUrl,
  generateInvitationPng,
  clearInvitationCacheForId,
  clearAllInvitationCache,
  streamSingleInvitationPdf,
  streamCombinedInvitationsPdf,
  streamInvitationsZip,
};
