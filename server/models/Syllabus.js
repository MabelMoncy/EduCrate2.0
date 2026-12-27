import mongoose from 'mongoose';

const syllabusSchema = mongoose.Schema(
  {
    semester: {
      type: String,
      required: true,
      enum: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'],
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      default: '',
    },
    fileUrl: {
      type: String,
      required: true,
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
    fileSize: {
      type: String,
    },
    uploadedBy: {
      type: String,
      required: true,
      default: 'admin',
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

syllabusSchema.index({ isDeleted: 1, semester: 1, createdAt: -1 });

const Syllabus = mongoose.model('Syllabus', syllabusSchema);

export default Syllabus;

