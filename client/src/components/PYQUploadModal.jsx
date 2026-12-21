import React, { useState } from 'react';
import { Loader2, X, CheckCircle } from 'lucide-react';
import { getSubjectsForSemester } from '../lib/semesterData';
import { uploadPYQ } from '../lib/api';

const MAX_FILE_SIZE_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB) || 30;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const ALL_SEMESTERS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];

export default function PYQUploadModal({
  onClose,
  onSuccess,
  isAdmin = false,
  defaultSemester = 'S1',
  defaultYear = '',
  initialData = null,
}) {
  const [uploading, setUploading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const availableSemesters = ALL_SEMESTERS;
  const resolvedSemester = availableSemesters.includes(initialData?.semester || defaultSemester)
    ? (initialData?.semester || defaultSemester)
    : availableSemesters[0];

  const [formData, setFormData] = useState({
    semester: resolvedSemester,
    subject: initialData?.subject || '',
    year: String(initialData?.year || defaultYear || new Date().getFullYear()),
    title: initialData?.title || '',
    description: initialData?.description || '',
    file: null,
  });

  const subjectsForSemester = getSubjectsForSemester(formData.semester);

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) {
      setFormData({ ...formData, file: null });
      return;
    }
    if (selected.type !== 'application/pdf') {
      alert('Only PDF files are allowed.');
      e.target.value = '';
      setFormData({ ...formData, file: null });
      return;
    }
    if (selected.size > MAX_FILE_SIZE_BYTES) {
      alert(`File is too large. Maximum size is ${MAX_FILE_SIZE_MB} MB.`);
      e.target.value = '';
      setFormData({ ...formData, file: null });
      return;
    }
    setFormData({ ...formData, file: selected });
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!formData.file) return alert('Please select a PDF file.');
    if (formData.file.size > MAX_FILE_SIZE_BYTES) {
      return alert(`File is too large. Maximum size is ${MAX_FILE_SIZE_MB} MB.`);
    }
    
    setUploading(true);
    try {
      const data = new FormData();
      Object.keys(formData).forEach(key => {
        data.append(key, formData[key]);
      });

      await uploadPYQ(data, { adminUpload: isAdmin });
      setShowSuccess(true);
    } catch (err) {
      console.error(err);
      alert(err.message || 'Failed to upload PYQ');
      setUploading(false);
    }
  };

  const handleSuccessClose = () => {
    if (onSuccess) onSuccess();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 dark:bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-lg p-6 relative shadow-2xl">
        <button onClick={onClose} className="absolute top-4 right-4 text-textMuted hover:text-foreground">
          <X size={20} />
        </button>

        {showSuccess ? (
          <div className="text-center py-8">
            <CheckCircle className="text-emerald-600 dark:text-emerald-400 mx-auto mb-4" size={48} />
            <h3 className="text-2xl font-bold text-foreground mb-2">Submission Received!</h3>
            {isAdmin ? (
              <p className="text-textMuted mb-6">Your PYQ has been uploaded and is now live.</p>
            ) : (
              <p className="text-textMuted mb-6">
                Thank you for sharing your study material. To ensure high quality, the system will review your file shortly. You will get a notification as soon as it is approved.
              </p>
            )}
            <button 
              onClick={handleSuccessClose}
              className="bg-primary hover:bg-primaryHover text-white px-6 py-2 rounded-xl font-semibold transition-colors"
            >
              OK
            </button>
          </div>
        ) : (
          <>
            <h3 className="text-xl font-bold text-foreground mb-4">Upload {isAdmin ? 'New' : 'Your'} PYQ</h3>
            <form onSubmit={handleUpload} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-textSecondary mb-1">Semester</label>
                  <select 
                    value={formData.semester} 
                    onChange={e => setFormData({ ...formData, semester: e.target.value, subject: '' })}
                    className="w-full bg-canvas border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  >
                    {availableSemesters.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-textSecondary mb-1">Year</label>
                  <input 
                    type="number" 
                    value={formData.year} 
                    onChange={e => setFormData({ ...formData, year: e.target.value })}
                    className="w-full bg-canvas border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary" 
                    required 
                  />
                </div>
              </div>
              
              <div>
                <label className="block text-sm font-medium text-textSecondary mb-1">Subject</label>
                <select 
                  value={formData.subject} 
                  onChange={e => setFormData({ ...formData, subject: e.target.value })}
                  className="w-full bg-canvas border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary"
                  required
                >
                  <option value="">Select subject...</option>
                  {subjectsForSemester.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-textSecondary mb-1">Title</label>
                <input 
                  type="text" 
                  value={formData.title} 
                  onChange={e => setFormData({ ...formData, title: e.target.value })}
                  className="w-full bg-canvas border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary" 
                  required 
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-textSecondary mb-1">Description (Optional)</label>
                <textarea 
                  value={formData.description} 
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-canvas border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-primary" 
                  rows={2}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-textSecondary mb-1">
                  PDF File <span className="text-xs text-textMuted font-normal">(max {MAX_FILE_SIZE_MB} MB)</span>
                </label>
                <input 
                  type="file" 
                  accept=".pdf,application/pdf"
                  onChange={handleFileChange}
                  className="w-full text-sm text-textMuted file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-primary/10 file:text-primaryText hover:file:bg-primary/20 transition-all cursor-pointer" 
                  required 
                />
              </div>

              <div className="flex gap-3 pt-4 border-t border-border">
                <button type="button" onClick={onClose} className="flex-1 py-2 rounded-xl border border-border text-foreground hover:bg-surfaceElevated transition-colors">Cancel</button>
                <button type="submit" disabled={uploading} className="flex-1 py-2 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold transition-colors disabled:opacity-50 flex justify-center items-center gap-2">
                  {uploading ? <><Loader2 size={16} className="animate-spin" /> Uploading...</> : 'Upload PYQ'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
