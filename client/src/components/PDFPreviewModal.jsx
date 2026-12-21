import React from 'react';
import PDFViewerModal from './PDFViewerModal';

/**
 * Wrapper around the unified PDFViewerModal for study notes and general resources.
 */
export default function PDFPreviewModal({ resource, file, item, onClose }) {
  const targetResource = resource || file || item;
  if (!targetResource) return null;

  return (
    <PDFViewerModal
      resource={targetResource}
      onClose={onClose}
    />
  );
}
