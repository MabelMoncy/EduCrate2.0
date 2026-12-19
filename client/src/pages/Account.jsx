import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { 
  User, LogOut, UploadCloud, Eye, Trash2, RefreshCw, 
  Loader2, CheckCircle2, Clock, AlertTriangle, 
  FileQuestion, Bookmark, Edit3, X, BookOpen, FolderHeart, Download
} from 'lucide-react';
import PYQViewerModal from '../components/PYQViewerModal';
import PYQUploadModal from '../components/PYQUploadModal';
import PDFPreviewModal from '../components/PDFPreviewModal';
import usePageMeta from '../hooks/usePageMeta';
import axios from 'axios';

export default function Account() {
  usePageMeta({
    title: 'Student Account | EduCrate',
    description: 'Manage your EduCrate student profile, bookmarks, and uploads.',
    path: '/account',
    robots: 'noindex, nofollow',
  });
  const navigate = useNavigate();
  const {
    user,
    firebaseUser,
    studentData,
    logout,
    setStudentData,
    emailVerificationRequired,
    sendVerificationEmail,
    refreshSession,
  } = useAuth();
  
  const [activeTab, setActiveTab] = useState('overview'); // overview, pyqs, notes, saved
  
  const [loading, setLoading] = useState(true);
  const [uploadedPYQs, setUploadedPYQs] = useState([]);
  const [uploadedNotes, setUploadedNotes] = useState([]);
  const [bookmarks, setBookmarks] = useState([]);
  
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [resubmitPyq, setResubmitPyq] = useState(null);
  const [previewPYQ, setPreviewPYQ] = useState(null);
  const [previewResource, setPreviewResource] = useState(null);
  
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editForm, setEditForm] = useState({ displayName: '', institution: '' });
  const [savingProfile, setSavingProfile] = useState(false);

  // Profile data
  const profileName = studentData?.displayName || user?.email?.split('@')[0] || firebaseUser?.displayName || 'Student';
  const profileEmail = studentData?.email || user?.email || firebaseUser?.email || '';
  const profilePic = studentData?.photoURL || firebaseUser?.photoURL;
  const institution = studentData?.institution || '';
  const joinDate = studentData?.createdAt ? new Date(studentData.createdAt).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'Recently';

  const fetchAllData = useCallback(async () => {
    try {
      setLoading(true);
      const token = await firebaseUser.getIdToken();
      const config = { headers: { Authorization: `Bearer ${token}` } };
      
      const [pyqsRes, notesRes, bookmarksRes] = await Promise.all([
        axios.get('/api/pyqs/me/uploads', config),
        axios.get('/api/resources/me/uploads', config),
        axios.get('/api/students/me/bookmarks', config)
      ]);
      
      setUploadedPYQs(Array.isArray(pyqsRes.data) ? pyqsRes.data : []);
      setUploadedNotes(Array.isArray(notesRes.data) ? notesRes.data : []);
      const rawBookmarks = Array.isArray(bookmarksRes.data) ? bookmarksRes.data.filter(Boolean) : [];
      setBookmarks(rawBookmarks.filter((v, i, a) => a.findIndex(t => t._id === v._id) === i));
    } catch (err) {
      console.error('Failed to fetch account data:', err);
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!firebaseUser || emailVerificationRequired) {
      setLoading(false);
      return;
    }
    fetchAllData();
  }, [firebaseUser, emailVerificationRequired, fetchAllData]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingProfile(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await axios.patch('/api/students/me', editForm, {
        headers: { Authorization: `Bearer ${token}` }
      });
      // Update context
      if (setStudentData) {
        setStudentData(prev => ({ ...prev, ...res.data }));
      }
      setShowEditProfile(false);
    } catch (err) {
      alert('Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const openEditModal = () => {
    setEditForm({ displayName: profileName, institution: institution });
    setShowEditProfile(true);
  };

  const handleDeletePYQ = async (id) => {
    if (!window.confirm('Are you sure you want to delete this PYQ?')) return;
    try {
      const token = await firebaseUser.getIdToken();
      await axios.delete(`/api/pyq/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      setUploadedPYQs(prev => prev.filter(p => p._id !== id));
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'Failed to delete PYQ. Please try again.');
    }
  };

  const handleDeleteNote = async (id) => {
    if (!window.confirm("Are you sure you want to delete this note?")) return;
    try {
        const token = await firebaseUser.getIdToken();
        await axios.delete(`/api/resources/${id}`, { headers: { Authorization: `Bearer ${token}` } });
        setUploadedNotes(prev => prev.filter(r => r._id !== id));
    } catch (err) {
        alert(err.response?.data?.message || 'Failed to delete');
    }
  };

  const handleRemoveBookmark = async (id) => {
    try {
        const token = await firebaseUser.getIdToken();
        await axios.post(`/api/resources/${id}/bookmark`, {}, { headers: { Authorization: `Bearer ${token}` } });
        setBookmarks(prev => prev.filter(r => r._id !== id));
    } catch(err) {
        console.error("Failed to remove bookmark");
    }
  };

  const handleDownloadNote = async (resource) => {
    try {
      const token = await firebaseUser.getIdToken();
      const res = await axios.get(`/api/resources/${resource._id}/file-url?attachment=true`, { headers: { Authorization: `Bearer ${token}` } });
      window.location.href = res.data.url;
    } catch (err) {
      alert('Could not download file. Please try again.');
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'published': return <span className="flex items-center gap-1 text-xs font-semibold px-2 py-1 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 rounded-lg"><CheckCircle2 size={12}/> Published</span>;
      case 'pending': return <span className="flex items-center gap-1 text-xs font-semibold px-2 py-1 bg-amber-500/12 text-amber-700 dark:text-amber-400 rounded-lg"><Clock size={12}/> Pending Review</span>;
      case 'rejected': return <span className="flex items-center gap-1 text-xs font-semibold px-2 py-1 bg-red-500/12 text-red-600 dark:text-red-400 rounded-lg"><AlertTriangle size={12}/> Rejected</span>;
      default: return null;
    }
  };

  if (!firebaseUser && !user) {
    return (
      <Layout>
        <div className="flex items-center justify-center py-20 text-textMuted">Please sign in to view your account.</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto pb-20">
        
        {emailVerificationRequired && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-sm text-foreground">Email verification required</p>
              <p className="text-xs text-amber-700 dark:text-amber-200/80">
                Please verify your email address to access your student profile, bookmarks, and uploads.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendVerificationEmail();
                    alert('Verification email sent! Please check your inbox.');
                  } catch (_e) {
                    alert('Could not send verification email. Please try again later.');
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-semibold transition-colors"
              >
                Resend Email
              </button>
              <button
                type="button"
                onClick={async () => {
                  const updated = await refreshSession();
                  if (updated) {
                    alert('Email verified successfully!');
                    fetchAllData();
                  } else {
                    alert('Email is not yet verified. Please click the link in your verification email first.');
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-surface border border-border hover:bg-surfaceElevated text-foreground text-xs font-semibold transition-colors"
              >
                I&apos;ve Verified
              </button>
            </div>
          </div>
        )}

        {/* PREMIUM PROFILE HERO */}
        <div className="relative rounded-3xl bg-surface border border-border overflow-hidden mb-8 shadow-card">
          {/* Gradient Banner */}
          <div className="h-32 w-full bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600"></div>
          
          <div className="px-6 sm:px-10 pb-8 relative">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 -mt-12">
              
              <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6">
                {/* Avatar with Glow */}
                <div className="w-28 h-28 rounded-full bg-canvas flex items-center justify-center overflow-hidden border-4 border-surface shadow-md z-10 shrink-0">
                  {profilePic ? (
                    <img src={profilePic} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <User size={48} className="text-primaryText" />
                  )}
                </div>
                
                <div className="text-center sm:text-left mb-1">
                  <h1 className="text-3xl font-bold text-foreground mb-1 flex items-center justify-center sm:justify-start gap-3">
                    {profileName}
                    <button onClick={openEditModal} className="text-textMuted hover:text-primaryText transition-colors p-1" title="Edit Profile">
                      <Edit3 size={16} />
                    </button>
                  </h1>
                  <p className="text-textSecondary text-sm">{profileEmail}</p>
                  
                  <div className="flex items-center justify-center sm:justify-start gap-3 mt-3">
                    {institution && (
                      <span className="px-3 py-1 rounded-full bg-canvas border border-border text-xs font-medium text-textSecondary">
                        {institution}
                      </span>
                    )}
                    <span className="text-xs text-textMuted font-medium">Member since {joinDate}</span>
                  </div>
                </div>
              </div>

              <button 
                onClick={handleLogout}
                className="px-5 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-semibold transition-colors flex items-center justify-center gap-2 shrink-0 self-center sm:self-end mb-2"
              >
                <LogOut size={16} />
                Sign Out
              </button>
            </div>
          </div>
        </div>

        {!firebaseUser && user ? (
          <div className="bg-surface border border-border rounded-2xl p-8 text-center">
            <h2 className="text-xl font-bold text-foreground mb-2">Admin Account Active</h2>
            <p className="text-sm text-textMuted mb-6">
              You are signed in as an administrator ({user.email}). Student uploads and bookmarks are available when signed in with a student Google account.
            </p>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold text-sm transition-colors"
            >
              Open Admin Control Center
            </button>
          </div>
        ) : (
        <>
        {/* TAB BAR */}
        <div className="flex space-x-2 border-b border-border mb-8 pb-2 overflow-x-auto hide-scrollbar sticky top-16 bg-background z-10 pt-2">
          <button onClick={() => setActiveTab('overview')} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-all whitespace-nowrap text-sm ${activeTab === 'overview' ? 'bg-primary/10 text-primaryText border border-primary/25' : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'}`}>
            <User size={16} /> Overview
          </button>
          <button onClick={() => setActiveTab('pyqs')} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-all whitespace-nowrap text-sm ${activeTab === 'pyqs' ? 'bg-primary/10 text-primaryText border border-primary/25' : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'}`}>
            <BookOpen size={16} /> My PYQs
          </button>
          <button onClick={() => setActiveTab('notes')} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-all whitespace-nowrap text-sm ${activeTab === 'notes' ? 'bg-primary/10 text-primaryText border border-primary/25' : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'}`}>
            <UploadCloud size={16} /> My Notes
          </button>
          <button onClick={() => setActiveTab('saved')} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium transition-all whitespace-nowrap text-sm ${activeTab === 'saved' ? 'bg-primary/10 text-primaryText border border-primary/25' : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'}`}>
            <FolderHeart size={16} /> Saved Resources
          </button>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-textMuted gap-3">
            <Loader2 className="animate-spin text-primary" size={32} />
            <p>Loading your data...</p>
          </div>
        ) : (
          <div className="min-h-[400px]">
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-xl font-bold text-foreground mb-4">Activity Stats</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-surface border border-border shadow-card hover:bg-surfaceElevated rounded-2xl p-6 transition-colors group relative overflow-hidden">
                      <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                        <FileQuestion size={100} />
                      </div>
                      <FileQuestion className="text-primaryText mb-4" size={28} />
                      <p className="text-3xl font-bold text-foreground mb-1">{uploadedPYQs.length}</p>
                      <p className="text-sm text-textMuted">PYQs Uploaded</p>
                    </div>
                    
                    <div className="bg-surface border border-border shadow-card hover:bg-surfaceElevated rounded-2xl p-6 transition-colors group relative overflow-hidden">
                      <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                        <UploadCloud size={100} />
                      </div>
                      <UploadCloud className="text-violet-600 dark:text-violet-400 mb-4" size={28} />
                      <p className="text-3xl font-bold text-foreground mb-1">{uploadedNotes.length}</p>
                      <p className="text-sm text-textMuted">Notes Uploaded</p>
                    </div>
                    
                    <div className="bg-surface border border-border shadow-card hover:bg-surfaceElevated rounded-2xl p-6 transition-colors group relative overflow-hidden">
                      <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                        <Bookmark size={100} />
                      </div>
                      <Bookmark className="text-cyan-600 dark:text-cyan-400 mb-4" size={28} />
                      <p className="text-3xl font-bold text-foreground mb-1">{bookmarks.length}</p>
                      <p className="text-sm text-textMuted">Saved Resources</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* MY PYQS TAB */}
            {activeTab === 'pyqs' && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold text-foreground flex items-center gap-2">
                    <BookOpen size={20} className="text-primaryText" />
                    My Uploaded PYQs
                  </h3>
                  <button onClick={() => setShowUploadModal(true)} className="text-sm font-semibold text-primaryText hover:underline">
                    Upload New
                  </button>
                </div>
                
                <div className="bg-surface border border-border shadow-card rounded-2xl overflow-hidden">
                  {uploadedPYQs.length === 0 ? (
                    <div className="p-16 text-center text-textMuted flex flex-col items-center">
                      <BookOpen size={48} className="opacity-20 mb-4" />
                      <p className="mb-4">You haven&apos;t uploaded any PYQs yet.</p>
                      <button onClick={() => setShowUploadModal(true)} className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold transition-colors">
                        Upload PYQ
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {uploadedPYQs.map((item) => (
                        <div key={item._id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-surfaceElevated transition-colors">
                          <div>
                            <div className="flex items-center gap-3 mb-1">
                              <h4 className="font-semibold text-foreground">{item.title}</h4>
                              {getStatusBadge(item.status)}
                            </div>
                            <p className="text-sm text-textMuted">
                              Uploaded on {new Date(item.createdAt).toLocaleDateString()} &bull; {item.semester} &bull; {item.subject}
                            </p>
                          </div>
                          
                          <div className="flex items-center gap-2">
                            {item.status === 'rejected' && (
                              <button
                                onClick={() => {
                                  setResubmitPyq(item);
                                  setShowUploadModal(true);
                                }}
                                className="px-4 py-2 rounded-xl bg-primary/15 text-primaryText hover:bg-primary/25 font-semibold transition-colors flex items-center justify-center gap-2"
                              >
                                <RefreshCw size={16} /> Resubmit
                              </button>
                            )}
                            {(item.status === 'published' || item.status === 'pending') && (
                              <button onClick={() => setPreviewPYQ(item)} className="p-2.5 rounded-xl bg-canvas border border-border text-textSecondary hover:bg-surfaceElevated hover:text-foreground font-semibold transition-colors" title="View">
                                <Eye size={18} />
                              </button>
                            )}
                            <button onClick={() => handleDeletePYQ(item._id)} className="p-2.5 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 font-semibold transition-colors" title="Delete">
                              <Trash2 size={18} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* MY NOTES TAB */}
            {activeTab === 'notes' && (
              <div>
                <h3 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
                  <UploadCloud size={20} className="text-primaryText" />
                  My Uploaded Notes
                </h3>
                <div className="bg-surface border border-border shadow-card rounded-2xl overflow-hidden">
                  {uploadedNotes.length === 0 ? (
                    <div className="p-16 text-center text-textMuted flex flex-col items-center">
                      <UploadCloud size={48} className="opacity-20 mb-4" />
                      <p>You haven&apos;t uploaded any study notes yet.</p>
                      <button onClick={() => navigate('/')} className="text-primaryText text-sm mt-3 hover:underline">Browse Semesters to upload notes</button>
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {uploadedNotes.map(item => (
                        <div key={item._id} className="flex items-center gap-3 p-5 hover:bg-surfaceElevated transition-all group">
                          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <UploadCloud className="text-primaryText" size={18} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-foreground text-sm truncate">{item.title}</p>
                            <p className="text-xs text-textMuted truncate">{item.description}</p>
                            <p className="text-xs text-textMuted/80 mt-0.5">
                              {item.subject && <span className="text-primaryText mr-2">{item.subject}</span>}
                              {item.fileSize || '—'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button onClick={() => setPreviewResource(item)} className="p-2.5 rounded-lg bg-canvas border border-border text-textSecondary hover:text-foreground hover:bg-surfaceElevated transition-colors" title="Preview"><Eye size={16} /></button>
                            <button onClick={() => handleDeleteNote(item._id)} className="p-2.5 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors" title="Delete"><Trash2 size={16} /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SAVED TAB */}
            {activeTab === 'saved' && (
              <div>
                <h3 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
                  <Bookmark size={20} className="text-primaryText" />
                  Saved Resources
                </h3>
                <div className="bg-surface border border-border shadow-card rounded-2xl overflow-hidden">
                  {bookmarks.length === 0 ? (
                    <div className="p-16 text-center text-textMuted flex flex-col items-center">
                      <FolderHeart size={48} className="opacity-20 mb-4" />
                      <p>You haven&apos;t saved any resources yet.</p>
                      <button onClick={() => navigate('/library')} className="text-primaryText text-sm mt-3 hover:underline">Explore Library</button>
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {bookmarks.map(item => (
                        <div key={item._id} className="flex items-center gap-3 p-5 hover:bg-surfaceElevated transition-all group">
                          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <Bookmark className="text-primaryText fill-current" size={18} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-foreground text-sm truncate">{item.title}</p>
                            <p className="text-xs text-textMuted truncate">{item.description}</p>
                            <p className="text-xs text-textMuted/80 mt-0.5">
                              {item.subject && <span className="text-primaryText mr-2">{item.subject}</span>}
                              {item.fileSize || '—'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button onClick={() => setPreviewResource(item)} className="p-2.5 rounded-lg bg-canvas border border-border text-textSecondary hover:text-foreground hover:bg-surfaceElevated transition-colors" title="Preview"><Eye size={16} /></button>
                            <button onClick={() => handleDownloadNote(item)} className="p-2.5 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Download"><Download size={16} /></button>
                            <button onClick={() => handleRemoveBookmark(item._id)} className="p-2.5 rounded-lg bg-canvas border border-border text-primaryText hover:bg-surfaceElevated transition-colors" title="Remove Bookmark"><X size={16} /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        </>
        )}
      </div>

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 dark:bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md p-6 relative shadow-2xl">
            <button onClick={() => setShowEditProfile(false)} className="absolute top-4 right-4 text-textMuted hover:text-foreground">
              <X size={20} />
            </button>
            <h3 className="text-xl font-bold text-foreground mb-6">Edit Profile</h3>
            
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-textSecondary mb-1">Display Name</label>
                <input 
                  type="text" 
                  value={editForm.displayName} 
                  onChange={e => setEditForm({...editForm, displayName: e.target.value})}
                  className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground focus:border-primary focus:bg-surface focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-textSecondary mb-1">Institution / College (Optional)</label>
                <input 
                  type="text" 
                  value={editForm.institution} 
                  onChange={e => setEditForm({...editForm, institution: e.target.value})}
                  placeholder="e.g. Model Engineering College"
                  className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground focus:border-primary focus:bg-surface focus:outline-none"
                />
              </div>
              
              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setShowEditProfile(false)} className="flex-1 py-2.5 rounded-xl border border-border text-foreground font-medium hover:bg-surfaceElevated transition-colors">Cancel</button>
                <button type="submit" disabled={savingProfile} className="flex-1 py-2.5 rounded-xl bg-primary text-white font-medium hover:bg-primaryHover transition-colors disabled:opacity-50 flex justify-center items-center gap-2">
                  {savingProfile ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewPYQ && (
        <PYQViewerModal pyq={previewPYQ} onClose={() => setPreviewPYQ(null)} />
      )}

      {previewResource && (
        <PDFPreviewModal resource={previewResource} onClose={() => setPreviewResource(null)} />
      )}

      {showUploadModal && (
        <PYQUploadModal 
          initialData={resubmitPyq}
          onClose={() => {
            setShowUploadModal(false);
            setResubmitPyq(null);
          }}
          onSuccess={fetchAllData}
        />
      )}
    </Layout>
  );
}
