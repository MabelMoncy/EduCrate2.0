import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { BookOpen, FolderHeart, UploadCloud, FileText, Eye, Download, Trash2, Loader2 } from 'lucide-react';
import axios from 'axios';
import PDFPreviewModal from '../components/PDFPreviewModal';
import usePageMeta from '../hooks/usePageMeta';

const API_URL = import.meta.env.VITE_API_URL || '/api';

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
    if (!isSignedIn) {
      setLoading(false);
      return;
    }

    const fetchData = async () => {
      setLoading(true);
      try {
        const token = await firebaseUser?.getIdToken();
        const config = { headers: { Authorization: `Bearer ${token}` } };
        
        if (activeTab === 'bookmarks') {
          const res = await axios.get(`${API_URL}/students/me/bookmarks`, config);
          const rawBookmarks = Array.isArray(res.data) ? res.data.filter(Boolean) : [];
          // ensure no duplicates from previous backend bug
          const uniqueBookmarks = rawBookmarks.filter((v, i, a) => a.findIndex(t => t._id === v._id) === i);
          setBookmarks(uniqueBookmarks);
        } else if (activeTab === 'uploads') {
          const res = await axios.get(`${API_URL}/resources/me/uploads`, config);
          setUploads(res.data);
        }
      } catch (error) {
        console.error('Failed to fetch library data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [activeTab, isSignedIn, firebaseUser]);
  
  const handleDeleteUpload = async (id) => {
    if (!window.confirm("Are you sure you want to delete this uploaded note? This cannot be undone.")) return;
    try {
        const token = await firebaseUser?.getIdToken();
        await axios.delete(`${API_URL}/resources/${id}`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        setUploads(prev => prev.filter(r => r._id !== id));
    } catch (err) {
        alert(err.response?.data?.message || 'Failed to delete');
    }
  };

  const handleRemoveBookmark = async (id) => {
      try {
          const token = await firebaseUser?.getIdToken();
          await axios.post(`${API_URL}/resources/${id}/bookmark`, {}, {
              headers: { Authorization: `Bearer ${token}` }
          });
          setBookmarks(prev => prev.filter(r => r._id !== id));
      } catch(err) {
          console.error("Failed to remove bookmark");
      }
  };

  const handleDownload = async (resource) => {
    try {
      const token = await firebaseUser?.getIdToken();
      const res = await axios.get(`${API_URL}/resources/${resource._id}/file-url?attachment=true`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      window.location.href = res.data.url;
    } catch (err) {
      alert('Could not download file. Please try again.');
    }
  };

  const ResourceRow = ({ item, isUpload, isBookmark }) => (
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
      <div className="flex items-center gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex-shrink-0">
        <button type="button" onClick={() => setPreviewResource(item)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Preview" aria-label={`Preview ${item.title}`}><Eye size={15} /></button>
        <button type="button" onClick={() => handleDownload(item)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Download" aria-label={`Download ${item.title}`}><Download size={15} /></button>
        
        {isUpload && (
            <button type="button" onClick={() => handleDeleteUpload(item._id)} className="p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors" title="Delete Upload" aria-label={`Delete ${item.title}`}><Trash2 size={15} /></button>
        )}
        {isBookmark && (
            <button type="button" onClick={() => handleRemoveBookmark(item._id)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Remove Bookmark" aria-label={`Remove bookmark for ${item.title}`}><FolderHeart size={15} className="fill-current" /></button>
        )}
      </div>
    </div>
  );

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
                       <ResourceRow key={resource._id} item={resource} isBookmark={true} />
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
                       <ResourceRow key={resource._id} item={resource} isUpload={true} />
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
