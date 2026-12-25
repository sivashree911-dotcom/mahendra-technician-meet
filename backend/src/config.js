const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const MASTER_TEMPLATE_PATH = path.resolve(__dirname, '../assets/master-invitation.jpg');

const TEMPLATE_VERSION = '2026-v2';

// Exact pixel geometry measured from the NEW 680x1024 master invitation image.
// Only the Name box (erasing placeholder "MR.AYYASAMY") and QR code box are modified;
// every other pixel of the original uploaded template remains untouched.
const TEMPLATE_SPEC = {
  version: TEMPLATE_VERSION,
  width: 680,
  height: 1024,
  // Pure white patch strictly inside the Name box interior to cleanly erase the
  // sample placeholder text "MR.AYYASAMY" (x: 392..575, y: 600..621) without touching
  // the green person icon (ends x=317), "பெயர்" pill (ends y=589), rounded corners,
  // bottom border (starts y=631), or right border (starts x=655).
  nameErase: {
    x: 326,
    y: 593,
    width: 318,
    height: 36,
  },
  nameBox: {
    x: 326,
    y: 593,
    width: 318,
    height: 36,
    color: '#0B5A11',
  },
  // Clean white patch inside the 4 green corner brackets (preserves every bracket pixel).
  // Brackets: top ends y=653, bottom starts y=793, left ends x=313, right starts x=449.
  qrErase: {
    x: 315,
    y: 655,
    width: 133,
    height: 137,
  },
  // Unique QR code centered inside the 4 green corner brackets (center: 381.5, 723.5).
  qrCode: {
    size: 122,
    x: 320,
    y: 662,
  },
};

const EVENT_INFO = {
  companyName: process.env.COMPANY_NAME || 'Mahendra & Co.',
  companyNameTamil: 'மகேந்திரா & கோ',
  brandLine: 'Taro Pumps by Texmo Industries',
  eventTitle: process.env.EVENT_TITLE || 'Technician Meet 2026',
  eventDate: process.env.EVENT_DATE || '26.12.2026, Saturday',
  eventTime: process.env.EVENT_TIME || '11:00 AM',
  venue: process.env.EVENT_VENUE || 'Kanagabalaji Mahal, near Meenakshi Theatre',
  contactPhone: process.env.EVENT_CONTACT_PHONE || '9976138169',
  timezone: process.env.EVENT_TIMEZONE || 'Asia/Kolkata',
};

const isProduction = process.env.NODE_ENV === 'production';

const config = {
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || (isProduction ? '' : 'dev-local-secret-change-in-production'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@mahendraco.in').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || (isProduction ? '' : 'Admin@12345'),
  adminName: process.env.ADMIN_NAME || 'Mahendra & Co. Admin',
  publicAppUrl: (process.env.PUBLIC_APP_URL || '').replace(/\/+$/, ''),
  corsOrigin: process.env.CORS_ORIGIN || '',
  regIdPrefix: (process.env.REG_ID_PREFIX || 'TECH').trim().toUpperCase(),
  masterTemplatePath: MASTER_TEMPLATE_PATH,
  templateVersion: TEMPLATE_VERSION,
  templateSpec: TEMPLATE_SPEC,
  eventInfo: EVENT_INFO,
};

function validateProductionConfig() {
  if (!config.isProduction) return;
  const missing = [];
  if (!config.mongoUri) missing.push('MONGODB_URI');
  if (!config.jwtSecret || config.jwtSecret.length < 16) missing.push('JWT_SECRET (min 16 chars)');
  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }
}

module.exports = { config, validateProductionConfig };
