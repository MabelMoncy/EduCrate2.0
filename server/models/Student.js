import mongoose from 'mongoose';

const studentSchema = mongoose.Schema(
  {
    firebaseUid: {
      type: String,
      required: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
    },
    displayName: {
      type: String,
      required: true,
    },
    photoURL: {
      type: String,
      default: '',
    },
    useAvatarPhoto: {
      type: Boolean,
      default: true,
    },
    institution: {
      type: String,
      default: '',
    },
    branch: {
      type: String,
      default: '',
      trim: true,
      maxlength: 60,
    },
    currentSemester: {
      type: String,
      enum: ['', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'],
      default: '',
    },
    preferences: {
      showPublicAttribution: {
        type: Boolean,
        default: false,
      },
    },
    savedResources: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Resource',
      },
    ],
    savedPYQs: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'PYQ',
      },
    ],
    lastLoginAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

const Student = mongoose.model('Student', studentSchema);

export default Student;
