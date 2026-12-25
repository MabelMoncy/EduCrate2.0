import mongoose from 'mongoose';

const pyqSchema = mongoose.Schema(
  {
    semester: {
      type: String,
      required: true,
      enum: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'],
    },
    subject: {
      type: String,
      required: true,
    },
    year: {
      type: Number,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      default: '',
    },
    storageKey: {
      type: String,
    },
    thumbnailKey: {
      type: String,
    },
    thumbnailUrl: {
      type: String,
    },
    fileUrl: {
      type: String,
      required: true,
    },
    fileSize: {
      type: String,
    },
    uploadedBy: {
      type: String, // Firebase UID or 'admin'
      required: true,
    },
    uploadedByRole: {
      type: String,
      enum: ['admin', 'student'],
      default: 'admin',
    },
    status: {
      type: String,
      enum: ['pending', 'published', 'rejected'],
      default: 'pending',
    },
    moderationNote: {
      type: String,
      default: '',
      maxlength: 500,
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    }
  },
  {
    timestamps: true,
  }
);

pyqSchema.index({ isDeleted: 1, status: 1, isPinned: -1, semester: 1, year: -1 });
pyqSchema.index({ status: 1, isDeleted: 1, isPinned: -1, createdAt: -1 });
pyqSchema.index({ uploadedBy: 1, isDeleted: 1, createdAt: -1 });

const PYQ = mongoose.model('PYQ', pyqSchema);

export default PYQ;
