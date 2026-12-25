const { config } = require('../config');

function formatCheckInDate(date) {
  if (!date) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: config.eventInfo.timezone,
  }).format(new Date(date));
}

function formatCheckInTime(date) {
  if (!date) return '';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: config.eventInfo.timezone,
  }).format(new Date(date));
}

function formatDateTime(date) {
  if (!date) return '';
  return `${formatCheckInDate(date)} ${formatCheckInTime(date)}`;
}

function serializeTechnician(tech) {
  return {
    id: String(tech._id),
    sequenceNumber: tech.sequenceNumber,
    registrationId: tech.registrationId,
    name: tech.name,
    companyName: tech.companyName || '',
    externalGuestId: tech.externalGuestId || '',
    email: tech.email || '',
    phone: tech.phone || '',
    designation: tech.designation || '',
    area: tech.area || '',
    eventName: tech.eventName || '',
    eventDate: tech.eventDate || '',
    eventTime: tech.eventTime || '',
    venue: tech.venue || '',
    attendanceStatus: tech.attendanceStatus,
    checkInAt: tech.checkInAt ? tech.checkInAt.toISOString() : null,
    checkInDate: formatCheckInDate(tech.checkInAt),
    checkInTime: formatCheckInTime(tech.checkInAt),
    createdAt: tech.createdAt ? tech.createdAt.toISOString() : null,
    updatedAt: tech.updatedAt ? tech.updatedAt.toISOString() : null,
  };
}

module.exports = {
  formatCheckInDate,
  formatCheckInTime,
  formatDateTime,
  serializeTechnician,
};
