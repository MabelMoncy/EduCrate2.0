import Student from '../models/Student.js';
import { stripHtml } from '../lib/sanitizer.js';

export const updateMyProfile = async (req, res, next) => {
  try {
    const { displayName, institution } = req.body || {};

    // We expect the student to be attached by the protectStudent middleware
    if (!req.student) {
      res.status(401);
      throw new Error('Not authorized');
    }

    const updates = {};

    if (displayName !== undefined) {
      if (typeof displayName !== 'string') {
        res.status(400);
        throw new Error('Invalid display name');
      }
      const cleanName = stripHtml(displayName.trim()).substring(0, 100);
      if (!cleanName.trim()) {
        res.status(400);
        throw new Error('Display name cannot be empty');
      }
      updates.displayName = cleanName.trim();
    }

    if (institution !== undefined) {
      if (typeof institution !== 'string') {
        res.status(400);
        throw new Error('Invalid institution name');
      }
      updates.institution = stripHtml(institution.trim()).substring(0, 150);
    }

    const updatedStudent = await Student.findByIdAndUpdate(
      req.student._id,
      updates,
      { new: true, runValidators: true }
    );

    if (!updatedStudent) {
      res.status(404);
      throw new Error('Student not found');
    }

    res.json({
      _id: updatedStudent._id,
      email: updatedStudent.email,
      displayName: updatedStudent.displayName,
      institution: updatedStudent.institution,
    });
  } catch (error) {
    next(error);
  }
};
