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
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    area: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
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
    this.name = String(this.name).replace(/\s+/g, ' ').trim();
    this.normalizedName = this.name.toLowerCase();
  }
  next();
});

module.exports = mongoose.model('Technician', technicianSchema);
