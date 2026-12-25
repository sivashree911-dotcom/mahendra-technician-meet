const mongoose = require('mongoose');

const technicianSchema = new mongoose.Schema(
  {
    sequenceNumber: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    registrationId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    normalizedName: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    companyName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
      index: true,
    },
    externalGuestId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
      index: true,
    },
    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
      maxlength: 160,
      index: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    normalizedPhone: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    designation: {
      type: String,
      default: '',
      trim: true,
      maxlength: 120,
    },
    area: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
    },
    eventName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
    },
    eventDate: {
      type: String,
      default: '',
      trim: true,
      maxlength: 60,
    },
    eventTime: {
      type: String,
      default: '',
      trim: true,
      maxlength: 60,
    },
    venue: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200,
    },
    qrToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    attendanceStatus: {
      type: String,
      enum: ['ABSENT', 'PRESENT'],
      default: 'ABSENT',
      index: true,
    },
    checkInAt: {
      type: Date,
      default: null,
      index: true,
    },
    checkInBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
    importBatchId: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

technicianSchema.pre('validate', function normalize(next) {
  if (this.name) {
    this.name = String(this.name).replace(/[\uFEFF\u200B-\u200D]/g, '').replace(/\s+/g, ' ').trim();
    this.normalizedName = this.name.toLowerCase();
  }
  if (this.email) {
    this.email = String(this.email).trim().toLowerCase();
  }
  if (this.phone !== undefined) {
    const digits = String(this.phone || '').replace(/\D+/g, '');
    this.normalizedPhone = digits.length >= 10 ? digits.slice(-10) : digits;
  }
  next();
});

module.exports = mongoose.model('Technician', technicianSchema);
