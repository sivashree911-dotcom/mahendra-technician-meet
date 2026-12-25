const PDFDocument = require('pdfkit');
const { config } = require('../config');
const { formatCheckInDate, formatCheckInTime, formatDateTime } = require('../utils/formatters');

/**
 * Streams a polished Mahendra & Co. Attendance Report PDF.
 */
function streamAttendanceReportPdf(technicians, stats, res) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="Mahendra_Technician_Meet_Attendance_Report.pdf"'
  );

  const doc = new PDFDocument({
    size: 'A4',
    layout: 'portrait',
    margin: 36,
    bufferPages: true,
    info: {
      Title: `${config.eventInfo.companyName} - Technician Meet Attendance Report`,
      Author: config.eventInfo.companyName,
    },
  });

  doc.pipe(res);

  const pageWidth = doc.page.width;
  const contentWidth = pageWidth - 72;
  const greenPrimary = '#0B6E14';
  const greenDark = '#074C0E';
  const greenLight = '#EAF6EC';
  const borderGray = '#D1D5DB';
  const textDark = '#111827';
  const textMuted = '#4B5563';

  // Header Banner
  doc.rect(36, 36, contentWidth, 74).fill(greenPrimary);
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(19)
    .text('MAHENDRA & CO. — TECHNICIAN MEET 2026', 52, 48, { width: contentWidth - 32 });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#D8F5DC')
    .text(`${config.eventInfo.brandLine}  |  Attendance Report`, 52, 72);
  doc
    .fontSize(9)
    .text(
      `Date: ${config.eventInfo.eventDate}  •  Time: ${config.eventInfo.eventTime}  •  Venue: ${config.eventInfo.venue}`,
      52,
      88,
      { width: contentWidth - 32 }
    );

  // Generated Timestamp
  doc
    .fillColor(textMuted)
    .font('Helvetica')
    .fontSize(8.5)
    .text(`Generated on: ${formatDateTime(new Date())}`, 36, 120, { align: 'right', width: contentWidth });

  // KPI Summary Cards
  const cards = [
    { label: 'TOTAL REGISTERED', value: String(stats.total), color: '#1F2937', bg: '#F3F4F6' },
    { label: 'TOTAL PRESENT', value: String(stats.present), color: greenDark, bg: '#DCFCE7' },
    { label: 'TOTAL ABSENT', value: String(stats.absent), color: '#9A3412', bg: '#FFEDD5' },
    { label: 'ATTENDANCE %', value: `${stats.percentage}%`, color: greenPrimary, bg: greenLight },
  ];
  const cardGap = 10;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardY = 136;

  cards.forEach((card, i) => {
    const x = 36 + i * (cardW + cardGap);
    doc.roundedRect(x, cardY, cardW, 56, 6).fill(card.bg);
    doc.roundedRect(x, cardY, cardW, 56, 6).strokeColor(borderGray).lineWidth(0.5).stroke();
    doc
      .fillColor(textMuted)
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .text(card.label, x + 10, cardY + 11, { width: cardW - 20 });
    doc
      .fillColor(card.color)
      .font('Helvetica-Bold')
      .fontSize(20)
      .text(card.value, x + 10, cardY + 25, { width: cardW - 20 });
  });

  // Table Columns (total = 523pt)
  const columns = [
    { key: 'sno', label: '#', width: 26, align: 'center' },
    { key: 'regId', label: 'Reg ID', width: 68, align: 'left' },
    { key: 'name', label: 'Guest Name', width: 138, align: 'left' },
    { key: 'company', label: 'Company', width: 96, align: 'left' },
    { key: 'status', label: 'Status', width: 58, align: 'center' },
    { key: 'date', label: 'Date', width: 67, align: 'center' },
    { key: 'time', label: 'Time', width: 70, align: 'center' },
  ];

  const drawTableHeader = (y) => {
    doc.rect(36, y, contentWidth, 24).fill(greenDark);
    let x = 36;
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
    columns.forEach((col) => {
      doc.text(col.label, x + 4, y + 7, { width: col.width - 8, align: col.align });
      x += col.width;
    });
    return y + 24;
  };

  let y = drawTableHeader(210);
  const rowHeight = 20;
  const maxY = doc.page.height - 54;

  if (technicians.length === 0) {
    doc
      .fillColor(textMuted)
      .font('Helvetica')
      .fontSize(10)
      .text('No technicians registered yet.', 36, y + 18, { align: 'center', width: contentWidth });
  } else {
    technicians.forEach((tech, idx) => {
      if (y + rowHeight > maxY) {
        doc.addPage();
        y = drawTableHeader(36);
      }

      const isPresent = tech.attendanceStatus === 'PRESENT';
      if (idx % 2 === 1) {
        doc.rect(36, y, contentWidth, rowHeight).fill('#F9FAFB');
      }

      doc
        .moveTo(36, y + rowHeight)
        .lineTo(36 + contentWidth, y + rowHeight)
        .strokeColor('#E5E7EB')
        .lineWidth(0.4)
        .stroke();

      let x = 36;
      const values = {
        sno: String(idx + 1),
        regId: tech.registrationId,
        name: tech.name,
        company: tech.companyName || '-',
        status: tech.attendanceStatus,
        date: isPresent ? formatCheckInDate(tech.checkInAt) : '-',
        time: isPresent ? formatCheckInTime(tech.checkInAt) : '-',
      };

      columns.forEach((col) => {
        if (col.key === 'status') {
          doc
            .fillColor(isPresent ? '#166534' : '#9A3412')
            .font('Helvetica-Bold')
            .fontSize(7.5)
            .text(values[col.key], x + 4, y + 6, {
              width: col.width - 8,
              align: col.align,
              ellipsis: true,
              lineBreak: false,
            });
        } else {
          doc
            .fillColor(textDark)
            .font(col.key === 'regId' ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(8)
            .text(values[col.key], x + 4, y + 6, {
              width: col.width - 8,
              align: col.align,
              ellipsis: true,
              lineBreak: false,
            });
        }
        x += col.width;
      });

      y += rowHeight;
    });
  }

  // Page numbers footer
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    doc
      .fillColor(textMuted)
      .font('Helvetica')
      .fontSize(8)
      .text(
        `${config.eventInfo.companyName}  •  Contact: ${config.eventInfo.contactPhone}  •  Page ${i + 1} of ${range.count}`,
        36,
        doc.page.height - 30,
        { align: 'center', width: contentWidth }
      );
  }

  doc.end();
}

module.exports = { streamAttendanceReportPdf };
