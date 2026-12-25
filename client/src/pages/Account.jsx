import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import Avatar from '../components/Avatar';
import ConfirmModal from '../components/ConfirmModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  User,
  LogOut,
  UploadCloud,
  Eye,
  Trash2,
  RefreshCw,
  Loader2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileQuestion,
  ShieldCheck,
  Lock,
  BookOpen,
  MonitorOff,
  Save,
  EyeOff,
  ArrowUpRight,
} from 'lucide-react';
import PYQViewerModal from '../components/PYQViewerModal';
import PYQUploadModal from '../components/PYQUploadModal';
import SemesterUploadModal from '../components/SemesterUploadModal';
import PDFPreviewModal from '../components/PDFPreviewModal';
import usePageMeta from '../hooks/usePageMeta';
import {
  deleteMyAccount,
  deletePYQ,
  deleteResource,
  getMyPYQUploads,
  getMyUploads,
  revokeMySessions,
  updateMyProfile,
} from '../lib/api';

const SEMESTERS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];
const CS_BRANCH = 'Computer Science & Engineering (CSE)';

const VALID_TABS = new Set(['profile', 'contributions', 'security', 'privacy']);

export default function Account() {
  usePageMeta({
    title: 'Account Settings | EduCrate',
    description: 'Manage your EduCrate profile, contributions, security sessions, and privacy.',
    path: '/account',
    robots: 'noindex, nofollow',
  });

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const {
    user,
    isAdmin,
    firebaseUser,
    studentData,
    logout,
    setStudentData,
    emailVerificationRequired,
    sendVerificationEmail,
    refreshSession,
    reauthenticateWithGoogle,
    openSignInPrompt,
  } = useAuth();

  const rawTab = searchParams.get('tab');
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : 'profile';

  const setActiveTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'profile') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  // Contributions state
  const [loading, setLoading] = useState(true);
  const [uploadedPYQs, setUploadedPYQs] = useState([]);
  const [uploadedNotes, setUploadedNotes] = useState([]);
  const [contribFilter, setContribFilter] = useState('all'); // 'all' | 'pyq' | 'note'

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showNotesUploadModal, setShowNotesUploadModal] = useState(false);
  const [resubmitPyq, setResubmitPyq] = useState(null);
  const [previewPYQ, setPreviewPYQ] = useState(null);
  const [previewResource, setPreviewResource] = useState(null);

  // Profile form state
  const [profileForm, setProfileForm] = useState({
    displayName: '',
    institution: '',
    branch: '',
    currentSemester: '',
    useAvatarPhoto: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingAttribution, setSavingAttribution] = useState(false);

  // Security & Privacy action modals
  const [deleteTarget, setDeleteTarget] = useState(null); // { id, kind: 'pyq' | 'note', title }
  const [deletingItem, setDeletingItem] = useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [uploadAction, setUploadAction] = useState('anonymize');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const profileName =
    studentData?.displayName ||
    firebaseUser?.displayName ||
    user?.email?.split('@')[0] ||
    'Student';
  const profileEmail = studentData?.email || firebaseUser?.email || user?.email || '';
  const profilePic = studentData?.photoURL || firebaseUser?.photoURL || '';
  const useAvatarPhoto = studentData?.useAvatarPhoto !== false;
  const emailVerified = Boolean(firebaseUser?.emailVerified || studentData?.sessionInfo?.emailVerified);
  const showPublicAttribution = Boolean(studentData?.preferences?.showPublicAttribution);

  const joinDate = studentData?.createdAt
    ? new Date(studentData.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : 'Recently';
  const lastLoginText = studentData?.lastLoginAt
    ? new Date(studentData.lastLoginAt).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Active now';

  useEffect(() => {
    const rawBranch = studentData?.branch || '';
    const normalizedBranch = rawBranch ? CS_BRANCH : '';
    setProfileForm({
      displayName: studentData?.displayName || firebaseUser?.displayName || '',
      institution: studentData?.institution || '',
      branch: normalizedBranch,
      currentSemester: studentData?.currentSemester || '',
      useAvatarPhoto: studentData?.useAvatarPhoto !== false,
    });
  }, [studentData, firebaseUser]);

  const fetchContributions = useCallback(async () => {
    if (!firebaseUser || emailVerificationRequired) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const [pyqsRes, notesRes] = await Promise.all([
        getMyPYQUploads(),
        getMyUploads(),
      ]);
      setUploadedPYQs(Array.isArray(pyqsRes) ? pyqsRes : []);
      setUploadedNotes(Array.isArray(notesRes) ? notesRes : []);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, emailVerificationRequired]);

  useEffect(() => {
    fetchContributions();
  }, [fetchContributions]);

  const allContributions = useMemo(() => {
    const pyqs = uploadedPYQs.map((p) => ({ ...p, _kind: 'pyq' }));
    const notes = uploadedNotes.map((n) => ({ ...n, _kind: 'note', status: 'published' }));
    return [...pyqs, ...notes].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  }, [uploadedPYQs, uploadedNotes]);

  const filteredContributions = useMemo(() => {
    if (contribFilter === 'pyq') return allContributions.filter((c) => c._kind === 'pyq');
    if (contribFilter === 'note') return allContributions.filter((c) => c._kind === 'note');
    return allContributions;
  }, [allContributions, contribFilter]);

  const stats = useMemo(() => {
    const published = allContributions.filter((c) => c.status === 'published').length;
    const pending = uploadedPYQs.filter((p) => p.status === 'pending').length;
    const rejected = uploadedPYQs.filter((p) => p.status === 'rejected').length;
    return { published, pending, rejected, total: allContributions.length };
  }, [allContributions, uploadedPYQs]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!profileForm.displayName.trim()) {
      toast.error('Display name cannot be empty.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await updateMyProfile({
        displayName: profileForm.displayName.trim(),
        institution: profileForm.institution.trim(),
        branch: profileForm.branch.trim(),
        currentSemester: profileForm.currentSemester,
        useAvatarPhoto: profileForm.useAvatarPhoto,
      });
      setStudentData((prev) => ({ ...prev, ...updated }));
      toast.success('Profile updated.');
    } catch (err) {
      toast.error(err.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleAttribution = async () => {
    if (!firebaseUser || savingAttribution) return;
    const nextValue = !showPublicAttribution;
    setSavingAttribution(true);
    try {
      const updated = await updateMyProfile({
        preferences: { showPublicAttribution: nextValue },
      });
      setStudentData((prev) => ({ ...prev, ...updated }));
      toast.success(
        nextValue
          ? 'Public contributor attribution enabled.'
          : 'Contributions set to anonymous.'
      );
    } catch (err) {
      toast.error(err.message || 'Could not update preference.');
    } finally {
      setSavingAttribution(false);
    }
  };

  const confirmDeleteContribution = async () => {
    if (!deleteTarget) return;
    setDeletingItem(true);
    try {
      if (deleteTarget.kind === 'pyq') {
        await deletePYQ(deleteTarget.id);
        setUploadedPYQs((prev) => prev.filter((p) => p._id !== deleteTarget.id));
      } else {
        await deleteResource(deleteTarget.id);
        setUploadedNotes((prev) => prev.filter((r) => r._id !== deleteTarget.id));
      }
      toast.success('Upload moved to trash.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete upload.');
    } finally {
      setDeletingItem(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setRevokingSessions(true);
    try {
      await revokeMySessions();
      setRevokeModalOpen(false);
      await logout();
      toast.info('All active sessions were signed out.');
      navigate('/');
    } catch (err) {
      toast.error(err.message || 'Could not sign out of all devices.');
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await deleteMyAccount({ uploadAction, confirmation: 'DELETE' });
      setDeleteAccountOpen(false);
      await logout();
      toast.info('Your EduCrate account has been permanently deleted.');
      navigate('/');
    } catch (err) {
      if (err?.code === 'RECENT_AUTH_REQUIRED') {
        try {
          toast.info('Please confirm your Google sign-in to complete deletion.');
          await reauthenticateWithGoogle();
          await deleteMyAccount({ uploadAction, confirmation: 'DELETE' });
          setDeleteAccountOpen(false);
          await logout();
          toast.info('Your EduCrate account has been permanently deleted.');
          navigate('/');
          return;
        } catch (reauthErr) {
          toast.error(reauthErr.message || 'Re-authentication cancelled.');
        }
      } else {
        toast.error(err.message || 'Could not delete account.');
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'published':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 rounded-md">
            <CheckCircle2 size={11} /> Published
          </span>
        );
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 bg-amber-500/12 text-amber-700 dark:text-amber-400 rounded-md">
            <Clock size={11} /> Pending
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 bg-red-500/12 text-red-600 dark:text-red-400 rounded-md">
            <AlertTriangle size={11} /> Action Needed
          </span>
        );
      default:
        return null;
    }
  };

  if (!firebaseUser && !user) {
    return (
      <Layout>
        <div className="max-w-md mx-auto py-20 text-center">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primaryText flex items-center justify-center mx-auto mb-4">
            <User size={26} />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">Account Settings</h1>
          <p className="text-sm text-textMuted mb-6">
            Sign in to manage your profile, track uploaded notes &amp; PYQs, and control your security settings.
          </p>
          <button
            type="button"
            onClick={() => openSignInPrompt({ reason: 'default' })}
            className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primaryHover text-white text-sm font-semibold transition-colors"
          >
            Sign in with Google
          </button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-4xl mx-auto pb-20 space-y-6">
        {emailVerificationRequired && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-sm text-foreground">Email verification required</p>
              <p className="text-xs text-amber-700 dark:text-amber-200/80">
                Verify your email address to unlock your profile, bookmarks, and uploads.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await sendVerificationEmail();
                    toast.success('Verification email sent! Check your inbox.');
                  } catch {
                    toast.error('Could not send verification email. Please try again later.');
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
                    toast.success('Email verified successfully!');
                    fetchContributions();
                  } else {
                    toast.info('Email is not verified yet. Click the link in your inbox first.');
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-surface border border-border hover:bg-surfaceElevated text-foreground text-xs font-semibold transition-colors"
              >
                I&apos;ve Verified
              </button>
            </div>
          </div>
        )}

        {/* PAGE HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
              Account Settings
            </h1>
            <p className="text-sm text-textMuted mt-0.5">
              Manage your profile, uploads, active sessions, and privacy.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary/10 text-primaryText hover:bg-primary/20 text-xs font-semibold transition-colors"
              >
                Admin Panel <ArrowUpRight size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface hover:bg-red-500/10 hover:border-red-500/30 text-textSecondary hover:text-red-600 dark:hover:text-red-400 text-xs font-semibold transition-colors"
            >
              <LogOut size={14} />
              Sign Out
            </button>
          </div>
        </div>

        {/* COMPACT OUTLINED IDENTITY STRIP */}
        <div className="rounded-2xl border border-border bg-surface/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar
              src={profilePic}
              name={profileName}
              email={profileEmail}
              usePhoto={useAvatarPhoto}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-foreground truncate">{profileName}</span>
                {emailVerified && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold">
                    <ShieldCheck size={11} /> Verified
                  </span>
                )}
                {isAdmin && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary/12 text-primaryText text-[11px] font-semibold">
                    Admin
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-textMuted mt-0.5">
                <span className="truncate">{profileEmail}</span>
                {studentData?.currentSemester && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="font-medium text-textSecondary">{studentData.currentSemester}</span>
                  </>
                )}
                {studentData?.branch && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="truncate max-w-[180px]">{studentData.branch}</span>
                  </>
                )}
                {studentData?.institution && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="truncate max-w-[220px]">{studentData.institution}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <span className="text-[11px] text-textMuted shrink-0 pl-13 sm:pl-0">
            Joined {joinDate}
          </span>
        </div>

        {!firebaseUser && user ? (
          <div className="bg-surface border border-border rounded-2xl p-8 text-center shadow-card">
            <h2 className="text-lg font-bold text-foreground mb-1.5">Admin Session Active</h2>
            <p className="text-sm text-textMuted mb-5 max-w-md mx-auto">
              You are signed in as an administrator ({user.email}). Student profile and privacy settings apply to Google student accounts.
            </p>
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold text-sm transition-colors"
            >
              Open Admin Control Center
            </button>
          </div>
        ) : (
          <>
            {/* SEGMENTED TAB NAVIGATION */}
            <nav
              aria-label="Account settings sections"
              className="flex items-center gap-1.5 border-b border-border pb-3 overflow-x-auto hide-scrollbar"
            >
              {[
                { id: 'profile', label: 'Profile', icon: User },
                { id: 'contributions', label: 'Contributions', icon: UploadCloud, count: stats.total },
                { id: 'security', label: 'Security', icon: Lock },
                { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-medium transition-colors whitespace-nowrap text-xs sm:text-sm ${
                      active
                        ? 'bg-primary/10 text-primaryText border border-primary/25'
                        : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'
                    }`}
                  >
                    <Icon size={15} />
                    {tab.label}
                    {typeof tab.count === 'number' && (
                      <span className="px-1.5 py-0.2 rounded-full bg-canvas border border-border text-[11px] tabular-nums">
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* 1. PROFILE TAB */}
            {activeTab === 'profile' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <form
                  onSubmit={handleSaveProfile}
                  className="lg:col-span-2 bg-surface border border-border rounded-2xl shadow-card overflow-hidden"
                >
                  <div className="px-5 py-4 border-b border-border">
                    <h2 className="text-base font-semibold text-foreground">Personal &amp; Academic Details</h2>
                    <p className="text-xs text-textMuted mt-0.5">
                      Keep your KTU semester and institution up to date.
                    </p>
                  </div>

                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-textSecondary mb-1.5">
                          Display Name
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={profileForm.displayName}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, displayName: e.target.value })
                          }
                          className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2 text-sm text-foreground focus:border-primary focus:bg-surface focus:outline-none transition-colors"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-textSecondary mb-1.5">
                          Current Semester
                        </label>
                        <select
                          value={profileForm.currentSemester}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, currentSemester: e.target.value })
                          }
                          className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2 text-sm text-foreground focus:border-primary focus:bg-surface focus:outline-none transition-colors"
                        >
                          <option value="">Not specified</option>
                          {SEMESTERS.map((s) => (
                            <option key={s} value={s}>
                              {s} (Semester {s.slice(1)})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-textSecondary mb-1.5">
                          Branch / Department
                        </label>
                        <select
                          value={profileForm.branch}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, branch: e.target.value })
                          }
                          className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2 text-sm text-foreground focus:border-primary focus:bg-surface focus:outline-none transition-colors"
                        >
                          <option value="">Not specified</option>
                          <option value={CS_BRANCH}>{CS_BRANCH}</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-textSecondary mb-1.5">
                          Institution / College (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={150}
                          placeholder="e.g. Govt. Model Engineering College, Thrikkakara"
                          value={profileForm.institution}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, institution: e.target.value })
                          }
                          className="w-full bg-canvas border border-border rounded-xl px-3.5 py-2 text-sm text-foreground focus:border-primary focus:bg-surface focus:outline-none transition-colors"
                        />
                      </div>
                    </div>

                    <div className="pt-4 border-t border-border flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-foreground">Use Google profile photo</p>
                        <p className="text-xs text-textMuted">
                          Turn off to show a clean initials avatar instead.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={profileForm.useAvatarPhoto}
                        onClick={() =>
                          setProfileForm((prev) => ({
                            ...prev,
                            useAvatarPhoto: !prev.useAvatarPhoto,
                          }))
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                          profileForm.useAvatarPhoto ? 'bg-primary' : 'bg-borderStrong'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                            profileForm.useAvatarPhoto ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="px-5 py-3.5 bg-canvas/50 border-t border-border flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primaryHover text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
                    >
                      {savingProfile ? (
                        <>
                          <Loader2 size={15} className="animate-spin" /> Saving...
                        </>
                      ) : (
                        <>
                          <Save size={15} /> Save Changes
                        </>
                      )}
                    </button>
                  </div>
                </form>

                <div className="space-y-4">
                  <div className="bg-surface border border-border rounded-2xl p-5 shadow-card">
                    <h3 className="text-sm font-semibold text-foreground mb-3">Contributions</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-xl bg-canvas border border-border">
                        <p className="text-xl font-bold text-foreground tabular-nums">{stats.published}</p>
                        <p className="text-[11px] text-textMuted">Published</p>
                      </div>
                      <div className="p-3 rounded-xl bg-canvas border border-border">
                        <p className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                          {stats.pending}
                        </p>
                        <p className="text-[11px] text-textMuted">Pending</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('contributions')}
                      className="w-full mt-3.5 py-2 rounded-xl bg-primary/10 text-primaryText hover:bg-primary/20 text-xs font-semibold transition-colors"
                    >
                      Manage Uploads
                    </button>
                  </div>

                  <div className="bg-surface border border-border rounded-2xl p-5 shadow-card">
                    <h3 className="text-sm font-semibold text-foreground mb-1">My Library</h3>
                    <p className="text-xs text-textMuted mb-3.5 leading-relaxed">
                      View all your bookmarked Notes &amp; PYQs in one place.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/library')}
                      className="w-full py-2 rounded-xl bg-canvas border border-border hover:bg-surfaceElevated text-foreground text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                    >
                      <BookOpen size={14} className="text-primaryText" />
                      Open Library
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 2. CONTRIBUTIONS TAB */}
            {activeTab === 'contributions' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="inline-flex items-center p-1 rounded-xl bg-surface border border-border self-start">
                    {[
                      { key: 'all', label: `All (${allContributions.length})` },
                      { key: 'pyq', label: `PYQs (${uploadedPYQs.length})` },
                      { key: 'note', label: `Notes (${uploadedNotes.length})` },
                    ].map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setContribFilter(f.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          contribFilter === f.key
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-textMuted hover:text-foreground'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setShowNotesUploadModal(true)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-surfaceElevated hover:bg-border/60 text-foreground border border-border text-xs font-semibold transition-colors"
                    >
                      <BookOpen size={15} />
                      Upload Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResubmitPyq(null);
                        setShowUploadModal(true);
                      }}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primaryHover text-white text-xs font-semibold transition-colors"
                    >
                      <UploadCloud size={15} />
                      Upload PYQ
                    </button>
                  </div>
                </div>

                <div className="bg-surface border border-border shadow-card rounded-2xl overflow-hidden">
                  {loading ? (
                    <div className="p-16 flex flex-col items-center gap-3 text-textMuted">
                      <Loader2 className="animate-spin text-primary" size={26} />
                      <p className="text-sm">Loading contributions...</p>
                    </div>
                  ) : filteredContributions.length === 0 ? (
                    <div className="p-14 text-center text-textMuted flex flex-col items-center">
                      <UploadCloud size={40} className="opacity-20 mb-3" />
                      <p className="font-medium text-foreground text-sm">No uploads yet</p>
                      <p className="text-xs mt-1 mb-4">
                        Share lecture notes or question papers to help fellow KTU students.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowNotesUploadModal(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surfaceElevated hover:bg-border/60 text-foreground border border-border text-xs font-semibold transition-colors"
                        >
                          <BookOpen size={14} />
                          Upload Notes
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResubmitPyq(null);
                            setShowUploadModal(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primaryHover text-white text-xs font-semibold transition-colors"
                        >
                          <UploadCloud size={14} />
                          Upload PYQ
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {filteredContributions.map((item) => {
                        const isPyq = item._kind === 'pyq';
                        return (
                          <div
                            key={`${item._kind}-${item._id}`}
                            className="p-4 sm:p-5 hover:bg-surfaceElevated/60 transition-colors space-y-2.5"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                    isPyq
                                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                      : 'bg-primary/10 text-primaryText'
                                  }`}
                                >
                                  {isPyq ? <FileQuestion size={17} /> : <UploadCloud size={17} />}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="font-semibold text-sm text-foreground truncate max-w-md">
                                      {item.title}
                                    </h3>
                                    {getStatusBadge(item.status)}
                                  </div>
                                  <p className="text-xs text-textMuted mt-0.5">
                                    {isPyq ? 'PYQ' : 'Notes'} &bull; {item.semester} &bull; {item.subject}
                                    {item.year ? ` (${item.year})` : ''} &bull;{' '}
                                    {item.createdAt
                                      ? new Date(item.createdAt).toLocaleDateString()
                                      : 'Recently'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                {isPyq && item.status === 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResubmitPyq(item);
                                      setShowUploadModal(true);
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-primary/15 text-primaryText hover:bg-primary/25 text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                                  >
                                    <RefreshCw size={13} /> Resubmit
                                  </button>
                                )}
                                {(!isPyq || item.status === 'published' || item.status === 'pending') && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isPyq ? setPreviewPYQ(item) : setPreviewResource(item)
                                    }
                                    className="p-2 rounded-xl bg-canvas border border-border text-textSecondary hover:text-foreground hover:bg-surfaceElevated transition-colors"
                                    title="Preview"
                                  >
                                    <Eye size={15} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      id: item._id,
                                      kind: item._kind,
                                      title: item.title,
                                    })
                                  }
                                  className="p-2 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors"
                                  title="Delete"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </div>

                            {isPyq && item.status === 'rejected' && item.moderationNote && (
                              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
                                <span className="font-semibold">Reviewer feedback: </span>
                                {item.moderationNote}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3. SECURITY TAB */}
            {activeTab === 'security' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="bg-surface border border-border rounded-2xl shadow-card overflow-hidden">
                  <div className="px-5 py-4 border-b border-border flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <ShieldCheck size={18} />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Sign-In &amp; Verification</h2>
                      <p className="text-xs text-textMuted">Protected via Google OAuth 2.0</p>
                    </div>
                  </div>

                  <dl className="px-5 divide-y divide-border text-xs sm:text-sm">
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-textMuted">Provider</dt>
                      <dd className="font-medium text-foreground">Google</dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-textMuted">Email Status</dt>
                      <dd className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {emailVerified ? 'Verified' : 'Pending Verification'}
                      </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-textMuted">Last Sign-In</dt>
                      <dd className="font-medium text-foreground text-right">{lastLoginText}</dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-textMuted">Member Since</dt>
                      <dd className="font-medium text-foreground">{joinDate}</dd>
                    </div>
                  </dl>
                </div>

                <div className="bg-surface border border-border rounded-2xl shadow-card overflow-hidden flex flex-col justify-between">
                  <div className="p-5">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primaryText flex items-center justify-center shrink-0">
                        <MonitorOff size={18} />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-foreground">Active Sessions</h2>
                        <p className="text-xs text-textMuted">Shared or lab computer protection</p>
                      </div>
                    </div>
                    <p className="text-xs text-textMuted leading-relaxed">
                      Signed in on a college lab PC or another device? Revoke all refresh tokens to immediately sign out every active session across all browsers.
                    </p>
                  </div>

                  <div className="px-5 py-3.5 bg-canvas/50 border-t border-border">
                    <button
                      type="button"
                      onClick={() => setRevokeModalOpen(true)}
                      className="w-full py-2 px-4 rounded-xl border border-border bg-surface hover:bg-surfaceElevated text-foreground text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                    >
                      <MonitorOff size={14} className="text-red-500" />
                      Sign Out of All Devices
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 4. PRIVACY TAB */}
            {activeTab === 'privacy' && (
              <div className="space-y-5">
                <div className="bg-surface border border-border rounded-2xl p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primaryText flex items-center justify-center shrink-0">
                      <EyeOff size={18} />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Contributor Attribution</h2>
                      <p className="text-xs text-textMuted mt-0.5 max-w-xl leading-relaxed">
                        Choose whether your display name can be shown on approved uploads, or keep your contributions anonymous.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                    <span className="text-xs font-medium text-textSecondary">
                      {showPublicAttribution ? 'Public Name' : 'Anonymous'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showPublicAttribution}
                      disabled={savingAttribution}
                      onClick={handleToggleAttribution}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                        showPublicAttribution ? 'bg-primary' : 'bg-borderStrong'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                          showPublicAttribution ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="bg-surface border border-red-500/30 rounded-2xl p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-xl bg-red-500/12 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                      <AlertTriangle size={18} />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Delete Account</h2>
                      <p className="text-xs text-textMuted mt-0.5 max-w-xl leading-relaxed">
                        Permanently remove your EduCrate account, profile, bookmarks, and notifications. You can choose whether to anonymize or delete your published study materials.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadAction('anonymize');
                      setDeleteAccountOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors shrink-0 self-end sm:self-center"
                  >
                    Delete Account
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Confirm Delete Upload Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteContribution}
        busy={deletingItem}
        title="Delete Uploaded File?"
        description={`Are you sure you want to delete "${deleteTarget?.title}"? It will be moved to trash and permanently purged.`}
        confirmLabel="Delete File"
      />

      {/* Confirm Revoke All Sessions Modal */}
      <ConfirmModal
        isOpen={revokeModalOpen}
        onClose={() => setRevokeModalOpen(false)}
        onConfirm={handleRevokeAllSessions}
        busy={revokingSessions}
        title="Sign Out of All Devices?"
        description="This immediately revokes all active sessions across every browser and device. You will need to sign in again."
        confirmLabel="Sign Out Everywhere"
      />

      {/* Confirm Delete Account Modal */}
      <ConfirmModal
        isOpen={deleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        onConfirm={handleDeleteAccount}
        busy={deletingAccount}
        title="Permanently Delete Account"
        description="This action cannot be undone. Your profile, bookmarks, and notifications will be permanently erased."
        confirmLabel="Permanently Delete Account"
        requireText="DELETE"
        requireTextLabel="Type DELETE to confirm permanent account deletion"
      >
        <div className="space-y-2.5 rounded-xl border border-border bg-canvas p-3.5 text-xs">
          <p className="font-semibold text-foreground">What should happen to your uploaded PDFs?</p>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="radio"
              name="uploadAction"
              value="anonymize"
              checked={uploadAction === 'anonymize'}
              onChange={() => setUploadAction('anonymize')}
              className="mt-0.5 accent-primary"
            />
            <span className="text-textSecondary leading-relaxed">
              <strong className="text-foreground">Keep &amp; anonymize published uploads (Recommended)</strong> — Helps KTU students keep access without any link to your account.
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="radio"
              name="uploadAction"
              value="delete"
              checked={uploadAction === 'delete'}
              onChange={() => setUploadAction('delete')}
              className="mt-0.5 accent-primary"
            />
            <span className="text-textSecondary leading-relaxed">
              <strong className="text-foreground">Delete all my uploads</strong> — Moves all notes and PYQs you uploaded to trash.
            </span>
          </label>
        </div>
      </ConfirmModal>

      {previewPYQ && (
        <PYQViewerModal pyq={previewPYQ} onClose={() => setPreviewPYQ(null)} />
      )}

      {previewResource && (
        <PDFPreviewModal resource={previewResource} onClose={() => setPreviewResource(null)} />
      )}

      {showUploadModal && (
        <PYQUploadModal
          initialData={resubmitPyq}
          defaultSemester={profileForm.currentSemester || 'S1'}
          onClose={() => {
            setShowUploadModal(false);
            setResubmitPyq(null);
          }}
          onSuccess={fetchContributions}
        />
      )}

      {showNotesUploadModal && (
        <SemesterUploadModal
          isOpen={showNotesUploadModal}
          semester={profileForm.currentSemester || 'S1'}
          uploadType="notes"
          allowSemesterSelect={true}
          isAdmin={false}
          onClose={() => setShowNotesUploadModal(false)}
          onSuccess={fetchContributions}
        />
      )}
    </Layout>
  );
}
