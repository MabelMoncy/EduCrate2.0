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
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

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

  const [loading, setLoading] = useState(true);
  const [uploadedPYQs, setUploadedPYQs] = useState([]);
  const [uploadedNotes, setUploadedNotes] = useState([]);
  const [contribFilter, setContribFilter] = useState('all');

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showNotesUploadModal, setShowNotesUploadModal] = useState(false);
  const [resubmitPyq, setResubmitPyq] = useState(null);
  const [previewPYQ, setPreviewPYQ] = useState(null);
  const [previewResource, setPreviewResource] = useState(null);

  const [profileForm, setProfileForm] = useState({
    displayName: '',
    institution: '',
    branch: '',
    currentSemester: '',
    useAvatarPhoto: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingAttribution, setSavingAttribution] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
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
          <Badge variant="outline" className="gap-1 text-[10px] border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 size={10} /> Published
          </Badge>
        );
      case 'pending':
        return (
          <Badge variant="brass" className="gap-1 text-[10px]">
            <Clock size={10} /> Pending
          </Badge>
        );
      case 'rejected':
        return (
          <Badge variant="destructive" className="gap-1 text-[10px]">
            <AlertTriangle size={10} /> Action Needed
          </Badge>
        );
      default:
        return null;
    }
  };

  if (!firebaseUser && !user) {
    return (
      <Layout>
        <div className="max-w-md mx-auto py-20 text-center">
          <div className="w-12 h-12 rounded-xl bg-secondary text-primaryText flex items-center justify-center mx-auto mb-4">
            <User size={22} />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">Account Settings</h1>
          <p className="text-sm text-textMuted mb-6">
            Sign in to manage your profile, track uploaded notes &amp; PYQs, and control your security settings.
          </p>
          <Button type="button" onClick={() => openSignInPrompt({ reason: 'default' })}>
            Sign in with Google
          </Button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto pb-16 space-y-6">
        {emailVerificationRequired && (
          <Alert className="border-brass-border bg-brass-muted text-brass-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <AlertTitle className="text-foreground">Email verification required</AlertTitle>
              <AlertDescription className="text-xs text-brass-foreground/90">
                Verify your email address to unlock your profile, bookmarks, and uploads.
              </AlertDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="brass"
                size="sm"
                onClick={async () => {
                  try {
                    await sendVerificationEmail();
                    toast.success('Verification email sent! Check your inbox.');
                  } catch {
                    toast.error('Could not send verification email. Please try again later.');
                  }
                }}
              >
                Resend Email
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const updated = await refreshSession();
                  if (updated) {
                    toast.success('Email verified successfully!');
                    fetchContributions();
                  } else {
                    toast.info('Email is not verified yet. Click the link in your inbox first.');
                  }
                }}
              >
                I&apos;ve Verified
              </Button>
            </div>
          </Alert>
        )}

        {/* PAGE HEADER */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border">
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
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => navigate('/admin')}
                className="gap-1.5"
              >
                Admin Panel <ArrowUpRight size={14} />
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="gap-1.5 hover:text-destructive hover:border-destructive/30"
            >
              <LogOut size={14} />
              Sign Out
            </Button>
          </div>
        </header>

        {/* COMPACT IDENTITY STRIP */}
        <Card className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                  <Badge variant="outline" className="gap-1 text-[10px] border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck size={10} /> Verified
                  </Badge>
                )}
                {isAdmin && (
                  <Badge variant="secondary" className="text-[10px]">
                    Admin
                  </Badge>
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

          <span className="text-[11px] text-textMuted shrink-0">
            Joined {joinDate}
          </span>
        </Card>

        {!firebaseUser && user ? (
          <Card className="p-8 text-center">
            <h2 className="text-lg font-bold text-foreground mb-1.5">Admin Session Active</h2>
            <p className="text-sm text-textMuted mb-5 max-w-md mx-auto">
              You are signed in as an administrator ({user.email}). Student profile and privacy settings apply to Google student accounts.
            </p>
            <Button type="button" onClick={() => navigate('/admin')}>
              Open Admin Control Center
            </Button>
          </Card>
        ) : (
          <>
            {/* SEGMENTED TAB NAVIGATION */}
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="w-full sm:w-auto overflow-x-auto hide-scrollbar justify-start">
                <TabsTrigger value="profile" className="gap-1.5">
                  <User size={14} /> Profile
                </TabsTrigger>
                <TabsTrigger value="contributions" className="gap-1.5">
                  <UploadCloud size={14} /> Contributions
                  <Badge variant="outline" className="px-1.5 py-0 text-[10px] tabular-nums">
                    {stats.total}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="security" className="gap-1.5">
                  <Lock size={14} /> Security
                </TabsTrigger>
                <TabsTrigger value="privacy" className="gap-1.5">
                  <ShieldCheck size={14} /> Privacy
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {/* 1. PROFILE TAB */}
            {activeTab === 'profile' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Card className="lg:col-span-2 overflow-hidden">
                  <form onSubmit={handleSaveProfile}>
                    <CardHeader className="border-b border-border py-4 px-5">
                      <CardTitle className="text-base">Personal &amp; Academic Details</CardTitle>
                      <CardDescription className="text-xs">
                        Keep your KTU semester and institution up to date.
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="p-5 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="sm:col-span-2 space-y-1.5">
                          <Label htmlFor="displayName" className="text-xs text-textSecondary">
                            Display Name
                          </Label>
                          <Input
                            id="displayName"
                            type="text"
                            required
                            maxLength={100}
                            value={profileForm.displayName}
                            onChange={(e) =>
                              setProfileForm({ ...profileForm, displayName: e.target.value })
                            }
                            className="bg-canvas"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs text-textSecondary">Current Semester</Label>
                          <Select
                            value={profileForm.currentSemester || '__none__'}
                            onValueChange={(val) =>
                              setProfileForm({
                                ...profileForm,
                                currentSemester: val === '__none__' ? '' : val,
                              })
                            }
                          >
                            <SelectTrigger className="bg-canvas">
                              <SelectValue placeholder="Not specified" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">Not specified</SelectItem>
                              {SEMESTERS.map((s) => (
                                <SelectItem key={s} value={s}>
                                  {s} (Semester {s.slice(1)})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label className="text-xs text-textSecondary">Branch / Department</Label>
                          <Select
                            value={profileForm.branch || '__none__'}
                            onValueChange={(val) =>
                              setProfileForm({
                                ...profileForm,
                                branch: val === '__none__' ? '' : val,
                              })
                            }
                          >
                            <SelectTrigger className="bg-canvas">
                              <SelectValue placeholder="Not specified" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">Not specified</SelectItem>
                              <SelectItem value={CS_BRANCH}>{CS_BRANCH}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="sm:col-span-2 space-y-1.5">
                          <Label htmlFor="institution" className="text-xs text-textSecondary">
                            Institution / College (Optional)
                          </Label>
                          <Input
                            id="institution"
                            type="text"
                            maxLength={150}
                            placeholder="e.g. Govt. Model Engineering College, Thrikkakara"
                            value={profileForm.institution}
                            onChange={(e) =>
                              setProfileForm({ ...profileForm, institution: e.target.value })
                            }
                            className="bg-canvas"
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
                        <Switch
                          checked={profileForm.useAvatarPhoto}
                          onCheckedChange={(checked) =>
                            setProfileForm((prev) => ({
                              ...prev,
                              useAvatarPhoto: checked,
                            }))
                          }
                          aria-label="Use Google profile photo"
                        />
                      </div>
                    </CardContent>

                    <CardFooter className="px-5 py-3.5 bg-canvas/50 border-t border-border justify-end">
                      <Button type="submit" disabled={savingProfile} size="sm" className="gap-2">
                        {savingProfile ? (
                          <>
                            <Loader2 size={14} className="animate-spin" /> Saving...
                          </>
                        ) : (
                          <>
                            <Save size={14} /> Save Changes
                          </>
                        )}
                      </Button>
                    </CardFooter>
                  </form>
                </Card>

                <div className="space-y-4">
                  <Card className="p-5">
                    <h3 className="text-sm font-semibold text-foreground mb-3">Contributions</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-lg bg-canvas border border-border">
                        <p className="text-xl font-bold text-foreground tabular-nums">{stats.published}</p>
                        <p className="text-[11px] text-textMuted">Published</p>
                      </div>
                      <div className="p-3 rounded-lg bg-brass-muted/60 border border-brass-border">
                        <p className="text-xl font-bold text-brass-foreground tabular-nums">
                          {stats.pending}
                        </p>
                        <p className="text-[11px] text-brass-foreground/80">Pending</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveTab('contributions')}
                      className="w-full mt-3.5"
                    >
                      Manage Uploads
                    </Button>
                  </Card>

                  <Card className="p-5">
                    <h3 className="text-sm font-semibold text-foreground mb-1">My Library</h3>
                    <p className="text-xs text-textMuted mb-3.5 leading-relaxed">
                      View all your bookmarked Notes &amp; PYQs in one place.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigate('/library')}
                      className="w-full gap-2"
                    >
                      <BookOpen size={14} className="text-primaryText" />
                      Open Library
                    </Button>
                  </Card>
                </div>
              </div>
            )}

            {/* 2. CONTRIBUTIONS TAB */}
            {activeTab === 'contributions' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <Tabs value={contribFilter} onValueChange={setContribFilter} className="self-start">
                    <TabsList className="h-8 p-0.5">
                      <TabsTrigger value="all" className="text-xs px-3 py-1">
                        All ({allContributions.length})
                      </TabsTrigger>
                      <TabsTrigger value="pyq" className="text-xs px-3 py-1">
                        PYQs ({uploadedPYQs.length})
                      </TabsTrigger>
                      <TabsTrigger value="note" className="text-xs px-3 py-1">
                        Notes ({uploadedNotes.length})
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>

                  <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowNotesUploadModal(true)}
                      className="gap-1.5"
                    >
                      <BookOpen size={14} />
                      Upload Notes
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setResubmitPyq(null);
                        setShowUploadModal(true);
                      }}
                      className="gap-1.5"
                    >
                      <UploadCloud size={14} />
                      Upload PYQ
                    </Button>
                  </div>
                </div>

                <Card className="overflow-hidden">
                  {loading ? (
                    <div className="divide-y divide-border">
                      {[0, 1, 2].map((idx) => (
                        <div key={idx} className="p-4 flex items-center gap-3">
                          <Skeleton className="w-9 h-9 rounded-lg shrink-0" />
                          <div className="flex-1 space-y-2">
                            <Skeleton className="h-4 w-2/3" />
                            <Skeleton className="h-3 w-1/3" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : filteredContributions.length === 0 ? (
                    <div className="p-14 text-center text-textMuted flex flex-col items-center">
                      <UploadCloud size={36} className="opacity-25 mb-3" />
                      <p className="font-semibold text-foreground text-sm">No uploads yet</p>
                      <p className="text-xs mt-1 mb-4">
                        Share lecture notes or question papers to help fellow KTU students.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setShowNotesUploadModal(true)}
                          className="gap-1.5"
                        >
                          <BookOpen size={14} />
                          Upload Notes
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setResubmitPyq(null);
                            setShowUploadModal(true);
                          }}
                          className="gap-1.5"
                        >
                          <UploadCloud size={14} />
                          Upload PYQ
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {filteredContributions.map((item) => {
                        const isPyq = item._kind === 'pyq';
                        return (
                          <div
                            key={`${item._kind}-${item._id}`}
                            className="p-4 hover:bg-accent/40 transition-colors space-y-2.5"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div
                                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                                    isPyq
                                      ? 'bg-brass-muted text-brass-foreground'
                                      : 'bg-secondary text-primaryText'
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
                                  <p className="text-xs text-textMuted mt-0.5 tabular-nums">
                                    {isPyq ? 'PYQ' : 'Notes'} &bull; {item.semester} &bull; {item.subject}
                                    {item.year ? ` (${item.year})` : ''} &bull;{' '}
                                    {item.createdAt
                                      ? new Date(item.createdAt).toLocaleDateString()
                                      : 'Recently'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                                {isPyq && item.status === 'rejected' && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => {
                                      setResubmitPyq(item);
                                      setShowUploadModal(true);
                                    }}
                                    className="gap-1.5 h-8 text-xs"
                                  >
                                    <RefreshCw size={12} /> Resubmit
                                  </Button>
                                )}
                                {(!isPyq || item.status === 'published' || item.status === 'pending') && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() =>
                                      isPyq ? setPreviewPYQ(item) : setPreviewResource(item)
                                    }
                                    title="Preview"
                                  >
                                    <Eye size={15} />
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() =>
                                    setDeleteTarget({
                                      id: item._id,
                                      kind: item._kind,
                                      title: item.title,
                                    })
                                  }
                                  className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                                  title="Delete"
                                >
                                  <Trash2 size={15} />
                                </Button>
                              </div>
                            </div>

                            {isPyq && item.status === 'rejected' && item.moderationNote && (
                              <div className="rounded-lg border border-brass-border bg-brass-muted px-3.5 py-2 text-xs text-brass-foreground">
                                <span className="font-semibold">Reviewer feedback: </span>
                                {item.moderationNote}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </div>
            )}

            {/* 3. SECURITY TAB */}
            {activeTab === 'security' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <Card className="overflow-hidden">
                  <CardHeader className="px-5 py-4 border-b border-border flex-row items-center gap-3 space-y-0">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <ShieldCheck size={18} />
                    </div>
                    <div>
                      <CardTitle className="text-sm">Sign-In &amp; Verification</CardTitle>
                      <CardDescription className="text-xs">Protected via Google OAuth 2.0</CardDescription>
                    </div>
                  </CardHeader>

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
                </Card>

                <Card className="overflow-hidden flex flex-col justify-between">
                  <CardContent className="p-5">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-9 h-9 rounded-lg bg-secondary text-primaryText flex items-center justify-center shrink-0">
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
                  </CardContent>

                  <CardFooter className="px-5 py-3.5 bg-canvas/50 border-t border-border">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setRevokeModalOpen(true)}
                      className="w-full gap-2"
                    >
                      <MonitorOff size={14} className="text-destructive" />
                      Sign Out of All Devices
                    </Button>
                  </CardFooter>
                </Card>
              </div>
            )}

            {/* 4. PRIVACY TAB */}
            {activeTab === 'privacy' && (
              <div className="space-y-4">
                <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-lg bg-secondary text-primaryText flex items-center justify-center shrink-0">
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
                    <Switch
                      checked={showPublicAttribution}
                      disabled={savingAttribution}
                      onCheckedChange={handleToggleAttribution}
                      aria-label="Toggle public contributor attribution"
                    />
                  </div>
                </Card>

                <Card className="border-destructive/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-lg bg-destructive/12 text-destructive flex items-center justify-center shrink-0">
                      <AlertTriangle size={18} />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Delete Account</h2>
                      <p className="text-xs text-textMuted mt-0.5 max-w-xl leading-relaxed">
                        Permanently remove your EduCrate account, profile, bookmarks, and notifications. You can choose whether to anonymize or delete your published study materials.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      setUploadAction('anonymize');
                      setDeleteAccountOpen(true);
                    }}
                    className="shrink-0 self-end sm:self-center"
                  >
                    Delete Account
                  </Button>
                </Card>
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
        <div className="space-y-2.5 rounded-lg border border-border bg-canvas p-3.5 text-xs">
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
