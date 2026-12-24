import React, { memo, useState, useEffect, useCallback } from 'react';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { BookOpen, FolderHeart, UploadCloud, FileText, Eye, Download, Trash2, Loader2 } from 'lucide-react';
import {
  deleteResource,
  getMyBookmarks,
  getMyUploads,
  getResourceFileUrl,
  toggleBookmark,
} from '../lib/api';
import PDFPreviewModal from '../components/PDFPreviewModal';
import usePageMeta from '../hooks/usePageMeta';

const ResourceRow = memo(function ResourceRow({
  item,
  isUpload,
  isBookmark,
  onPreview,
  onDownload,
  onDeleteUpload,
  onRemoveBookmark,
}) {
  return (
    <div className="flex items-center gap-3 p-4 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated transition-colors group">
      <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
        <FileText className="text-primaryText" size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-foreground text-sm truncate">{item.title}</p>
        <p className="text-xs text-textMuted truncate">{item.description}</p>
        <p className="text-xs text-textMuted mt-0.5 tabular-nums">
          {item.subject && <span className="text-primaryText font-medium mr-2">{item.subject}</span>}
          {item.fileSize || '—'} &bull; {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : ''}
        </p>
      </div>
      <div className="flex items-center gap-2 opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
        <button type="button" onClick={() => onPreview(item)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Preview" aria-label={`Preview ${item.title}`}><Eye size={15} /></button>
        <button type="button" onClick={() => onDownload(item)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Download" aria-label={`Download ${item.title}`}><Download size={15} /></button>

        {isUpload && (
          <button type="button" onClick={() => onDeleteUpload(item._id)} className="p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors" title="Delete Upload" aria-label={`Delete ${item.title}`}><Trash2 size={15} /></button>
        )}
        {isBookmark && (
          <button type="button" onClick={() => onRemoveBookmark(item._id)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Remove Bookmark" aria-label={`Remove bookmark for ${item.title}`}><FolderHeart size={15} className="fill-current" /></button>
        )}
      </div>
    </div>
  );
});

export default function Library() {
  usePageMeta({
    title: 'My Library — Bookmarked Notes & Uploads | EduCrate',
    description:
      'Access your bookmarked KTU B.Tech 2024 Scheme notes and contributed study materials in your EduCrate Library.',
    path: '/library',
  });
  const [activeTab, setActiveTab] = useState('bookmarks'); // 'bookmarks', 'uploads'
  const { isSignedIn, firebaseUser, openSignInPrompt } = useAuth();
  
  const [bookmarks, setBookmarks] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [loading, setLoading] = useState(true);
  
  const [previewResource, setPreviewResource] = useState(null);

  useEffect(() => {
    if (!isSignedIn || !firebaseUser) {
      setLoading(false);
      return;
    }

    let active = true;
    const fetchData = async () => {
      setLoading(true);
      try {
        if (activeTab === 'bookmarks') {
          const data = await getMyBookmarks();
          if (!active) return;
          const rawBookmarks = Array.isArray(data) ? data.filter(Boolean) : [];
          const uniqueBookmarks = rawBookmarks.filter((v, i, a) => a.findIndex(t => t._id === v._id) === i);
          setBookmarks(uniqueBookmarks);
        } else if (activeTab === 'uploads') {
          const data = await getMyUploads();
          if (!active) return;
          setUploads(Array.isArray(data) ? data : []);
        }
      } catch {
        // Non-fatal: leave current state empty
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchData();
    return () => {
      active = false;
    };
  }, [activeTab, isSignedIn, firebaseUser]);

  const handleDeleteUpload = useCallback(async (id) => {
    if (!window.confirm('Are you sure you want to delete this uploaded note? This cannot be undone.')) return;
    try {
      await deleteResource(id);
      setUploads(prev => prev.filter(r => r._id !== id));
    } catch (err) {
      alert(err.message || 'Failed to delete');
    }
  }, []);

  const handleRemoveBookmark = useCallback(async (id) => {
    const previous = bookmarks;
    setBookmarks(prev => prev.filter(r => r._id !== id));
    try {
      await toggleBookmark(id);
    } catch {
      setBookmarks(previous);
    }
  }, [bookmarks]);

  const handleDownload = useCallback(async (resource) => {
    const nextTab = window.open('', '_blank');
    if (nextTab) nextTab.opener = null;
    try {
      const { url } = await getResourceFileUrl(resource._id, { attachment: true });
      if (nextTab) {
        nextTab.location.href = url;
      } else {
        window.location.href = url;
      }
    } catch {
      if (nextTab) nextTab.close();
      alert('Could not download file. Please try again.');
    }
  }, []);

  return (
    <Layout>
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold text-foreground mb-2">My Library</h1>
        <p className="text-textMuted text-sm mb-8">Access your saved resources and personal uploads.</p>
        
        {!isSignedIn ? (
          <div className="bg-surface border border-border shadow-card p-8 rounded-xl text-center flex flex-col items-center justify-center py-16">
             <div className="w-16 h-16 bg-canvas border border-border flex items-center justify-center rounded-2xl mb-4">
                 <BookOpen className="h-8 w-8 text-primaryText" />
             </div>
             <h2 className="text-xl font-semibold text-foreground mb-2">Sign In Required</h2>
             <p className="text-textMuted mb-6 max-w-sm">You need to sign in to access your personal library and saved study materials.</p>
             <button onClick={() => openSignInPrompt({ reason: 'library' })} className="px-6 py-2.5 bg-primary hover:bg-primaryHover text-white rounded-xl font-medium transition-colors">
                 Sign in to EduCrate
             </button>
          </div>
        ) : (
          <>
            <div className="flex space-x-2 border-b border-border mb-6 pb-2 overflow-x-auto hide-scrollbar">
              <button 
                onClick={() => setActiveTab('bookmarks')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium transition-colors whitespace-nowrap text-sm ${activeTab === 'bookmarks' ? 'bg-primary/10 text-primaryText border border-primary/25' : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'}`}
              >
                <FolderHeart size={16} /> Saved Resources
              </button>
              <button 
                onClick={() => setActiveTab('uploads')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium transition-colors whitespace-nowrap text-sm ${activeTab === 'uploads' ? 'bg-primary/10 text-primaryText border border-primary/25' : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'}`}
              >
                <UploadCloud size={16} /> My Uploads
              </button>
            </div>

            {loading ? (
               <div className="flex flex-col items-center justify-center py-20 text-textMuted gap-3">
                   <Loader2 className="animate-spin text-primary" size={28} />
                   <p className="text-sm">Loading library...</p>
               </div>
            ) : (
              <div className="space-y-3">
                {activeTab === 'bookmarks' && (
                  bookmarks.length === 0 ? (
                    <div className="text-center text-textMuted py-16 bg-surface border border-border rounded-xl">
                        <FolderHeart className="mx-auto h-10 w-10 opacity-30 mb-3" />
                        <p>No saved resources.</p>
                        <p className="text-xs mt-1">Click the heart icon on any resource to save it here.</p>
                    </div>
                  ) : (
                    bookmarks.map(resource => (
                      <ResourceRow
                        key={resource._id}
                        item={resource}
                        isBookmark={true}
                        onPreview={setPreviewResource}
                        onDownload={handleDownload}
                        onRemoveBookmark={handleRemoveBookmark}
                      />
                    ))
                  )
                )}

                {activeTab === 'uploads' && (
                  uploads.length === 0 ? (
                    <div className="text-center text-textMuted py-16 bg-surface border border-border rounded-xl">
                        <UploadCloud className="mx-auto h-10 w-10 opacity-30 mb-3" />
                        <p>You haven&apos;t uploaded anything yet.</p>
                    </div>
                  ) : (
                    uploads.map(resource => (
                      <ResourceRow
                        key={resource._id}
                        item={resource}
                        isUpload={true}
                        onPreview={setPreviewResource}
                        onDownload={handleDownload}
                        onDeleteUpload={handleDeleteUpload}
                      />
                    ))
                  )
                )}
              </div>
            )}
          </>
        )}
      </div>

      {previewResource && (
        <PDFPreviewModal
          resource={previewResource}
          onClose={() => setPreviewResource(null)}
        />
      )}
    </Layout>
  );
}
