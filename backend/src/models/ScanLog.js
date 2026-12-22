const mongoose = require('mongoose');

const scanLogSchema = new mongoose.Schema(
  {
    qrTokenHash: {
      type: String,
      required: true,
      index: true,
    },
    technicianId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Technician',
      default: null,
    },
    registrationId: {
      type: String,
      default: '',
    },
    technicianName: {
      type: String,
      default: '',
    },
    result: {
      type: String,
      enum: ['CHECKED_IN', 'ALREADY_CHECKED_IN', 'INVALID'],
      required: true,
      index: true,
    },
    scannedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null,
    },
    ipAddress: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
    },
    scannedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: false }
);

module.exports = mongoose.model('ScanLog', scanLogSchema);
