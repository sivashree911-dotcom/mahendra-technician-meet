const express = require('express');
const Technician = require('../models/Technician');
const { requireAuth } = require('../middleware/auth');
const { config } = require('../config');
const {
  getMasterTemplateBuffer,
  getTemplateMeta,
  generateInvitationPng,
  streamSingleInvitationPdf,
  streamCombinedInvitationsPdf,
  streamInvitationsZip,
} = require('../services/invitationGenerator');
const { resolvePublicBaseUrl, safeFilename } = require('../utils/tokens');

const router = express.Router();

router.get('/template/meta', requireAuth, async (req, res) => {
  try {
    const meta = await getTemplateMeta();
    return res.json(meta);
  } catch (err) {
    console.error('Template meta error:', err);
    return res.status(500).json({ error: 'Failed to load template metadata.' });
  }
});

router.get('/template/image', requireAuth, (req, res) => {
  const buf = getMasterTemplateBuffer();
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'no-cache');
  return res.send(buf);
});

// Live rendered sample preview using the new master template (without touching DB)
router.get('/template/sample', requireAuth, async (req, res) => {
  try {
    const sampleName = String(req.query.name || 'MR. AYYASAMY').trim().slice(0, 80) || 'MR. AYYASAMY';
    const baseUrl = resolvePublicBaseUrl(req, config.publicAppUrl);
    const pngBuffer = await generateInvitationPng(
      {
        id: 'template-sample',
        name: sampleName,
        qrToken: 'SAMPLE_PREVIEW_TOKEN_DO_NOT_USE',
      },
      baseUrl,
      { useCache: false }
    );
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(pngBuffer);
  } catch (err) {
    console.error('Template sample error:', err);
    return res.status(500).json({ error: 'Failed to render template sample preview.' });
  }
});

// Download all invitations in one ZIP archive (PNG format)
router.get('/zip', requireAuth, async (req, res) => {
  try {
    const technicians = await Technician.find().sort({ sequenceNumber: 1 }).lean();
    if (technicians.length === 0) {
      return res.status(400).json({ error: 'No technicians available to generate invitations.' });
    }
    const baseUrl = resolvePublicBaseUrl(req, config.publicAppUrl);
    await streamInvitationsZip(technicians, baseUrl, res);
  } catch (err) {
    console.error('ZIP export error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to generate ZIP archive.' });
    }
  }
});

// Download combined PDF containing all personalized invitations
router.get('/pdf', requireAuth, async (req, res) => {
  try {
    const technicians = await Technician.find().sort({ sequenceNumber: 1 }).lean();
    if (technicians.length === 0) {
      return res.status(400).json({ error: 'No technicians available to generate PDF.' });
    }
    const baseUrl = resolvePublicBaseUrl(req, config.publicAppUrl);
    await streamCombinedInvitationsPdf(technicians, baseUrl, res);
  } catch (err) {
    console.error('Combined PDF error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to generate combined PDF.' });
    }
  }
});

// Preview or download a single personalized invitation as PNG
router.get('/:id/png', requireAuth, async (req, res) => {
  try {
    const tech = await Technician.findById(req.params.id).lean();
    if (!tech) {
      return res.status(404).json({ error: 'Technician not found.' });
    }
    const baseUrl = resolvePublicBaseUrl(req, config.publicAppUrl);
    const pngBuffer = await generateInvitationPng(tech, baseUrl);
    const download = req.query.download === '1';
    const filename = `${tech.registrationId}_${safeFilename(tech.name)}.png`;

    res.setHeader('Content-Type', 'image/png');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${filename}"`
    );
    res.setHeader('Cache-Control', 'no-store');
    return res.send(pngBuffer);
  } catch (err) {
    console.error('Single PNG error:', err);
    return res.status(500).json({ error: 'Failed to generate invitation PNG.' });
  }
});

// Download a single personalized invitation as PDF
router.get('/:id/pdf', requireAuth, async (req, res) => {
  try {
    const tech = await Technician.findById(req.params.id).lean();
    if (!tech) {
      return res.status(404).json({ error: 'Technician not found.' });
    }
    const baseUrl = resolvePublicBaseUrl(req, config.publicAppUrl);
    await streamSingleInvitationPdf(tech, baseUrl, res);
  } catch (err) {
    console.error('Single PDF error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to generate invitation PDF.' });
    }
  }
});

module.exports = router;
