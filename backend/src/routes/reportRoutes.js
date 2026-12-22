const express = require('express');
const Technician = require('../models/Technician');
const { requireAuth } = require('../middleware/auth');
const { buildAttendanceExcelBuffer } = require('../services/excelService');
const { streamAttendanceReportPdf } = require('../services/reportPdfService');

const router = express.Router();

router.get('/excel', requireAuth, async (req, res) => {
  try {
    const type = String(req.query.type || 'all').toLowerCase();
    const filter = {};
    let label = 'All Technicians';
    let filename = 'Mahendra_All_Registered_Technicians.xlsx';

    if (type === 'present') {
      filter.attendanceStatus = 'PRESENT';
      label = 'Present Technicians';
      filename = 'Mahendra_Present_Technicians.xlsx';
    } else if (type === 'absent') {
      filter.attendanceStatus = 'ABSENT';
      label = 'Absent Technicians';
      filename = 'Mahendra_Absent_Technicians.xlsx';
    }

    const technicians = await Technician.find(filter).sort({ sequenceNumber: 1 }).lean();
    const buffer = buildAttendanceExcelBuffer(technicians, label);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  } catch (err) {
    console.error('Excel report error:', err);
    return res.status(500).json({ error: 'Failed to generate Excel report.' });
  }
});

router.get('/pdf', requireAuth, async (req, res) => {
  try {
    const technicians = await Technician.find().sort({ sequenceNumber: 1 }).lean();
    const total = technicians.length;
    const present = technicians.filter((t) => t.attendanceStatus === 'PRESENT').length;
    const absent = Math.max(0, total - present);
    const percentage = total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0;

    streamAttendanceReportPdf(technicians, { total, present, absent, percentage }, res);
  } catch (err) {
    console.error('PDF report error:', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to generate PDF report.' });
    }
  }
});

module.exports = router;
