import React, { useState, useEffect } from 'react';
import { Bell, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const API_URL = import.meta.env.VITE_API_URL || '/api';

export default function NotificationBell() {
  const { firebaseUser, isSignedIn } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!isSignedIn || !firebaseUser) return;

    const fetchNotifications = async () => {
      try {
        const res = await fetch(`${API_URL}/students/me/notifications`, {
          headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}` },
        });
        if (res.ok) {
          const data = await res.json();
          setNotifications(data);
        }
      } catch {
        // Non-fatal: notification polling retries automatically
      }
    };

    fetchNotifications();

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchNotifications();
      }
    }, 60000);
    const handleFocus = () => fetchNotifications();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchNotifications();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isSignedIn, firebaseUser]);

  const handleMarkAsRead = async (id) => {
    try {
      const res = await fetch(`${API_URL}/students/me/notifications/${id}/read`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await firebaseUser.getIdToken()}`,
        },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        setNotifications((prev) => prev.filter((n) => n._id !== id));
      }
    } catch {
      // Non-fatal
    }
  };

  const handleNotificationClick = (notification) => {
    setSelectedNotification(notification);
    setOpen(false);
  };

  const handlePopupAction = (action) => {
    if (selectedNotification) {
      handleMarkAsRead(selectedNotification._id);
    }
    if (action === 'view') {
      navigate('/account?tab=contributions');
    }
    setSelectedNotification(null);
  };

  if (!isSignedIn || !firebaseUser) return null;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Notifications (${notifications.length} unread)`}
            className="relative text-textMuted hover:text-foreground"
          >
            <Bell size={18} />
            {notifications.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-destructive rounded-full ring-2 ring-surface" />
            )}
          </Button>
        </PopoverTrigger>

        <PopoverContent align="end" className="w-80 p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-canvas/50">
            <h3 className="font-semibold text-foreground text-sm">Notifications</h3>
            <Badge variant="outline" className="text-[11px] tabular-nums">
              {notifications.length} Unread
            </Badge>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-textMuted text-xs">
                No new notifications
              </div>
            ) : (
              <div className="divide-y divide-border">
                {notifications.map((notif) => (
                  <button
                    key={notif._id}
                    type="button"
                    onClick={() => handleNotificationClick(notif)}
                    className="w-full text-left p-3.5 hover:bg-accent cursor-pointer flex gap-3 transition-colors"
                  >
                    {notif.type === 'approved' ? (
                      <CheckCircle2 className="text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" size={16} />
                    ) : (
                      <AlertTriangle className="text-brass-foreground mt-0.5 shrink-0" size={16} />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-foreground font-semibold">
                        {notif.type === 'approved' ? 'Upload Approved' : 'Action Required'}
                      </p>
                      <p className="text-xs text-textMuted mt-0.5 line-clamp-2 break-words">
                        Your {notif.contentType} &quot;{notif.contentTitle}&quot; was {notif.type}.
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>

      <Dialog open={Boolean(selectedNotification)} onOpenChange={(isOpen) => !isOpen && setSelectedNotification(null)}>
        <DialogContent className="sm:max-w-md">
          {selectedNotification?.type === 'approved' ? (
            <>
              <DialogHeader className="items-center text-center sm:text-center">
                <div className="w-12 h-12 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 rounded-xl flex items-center justify-center mb-2">
                  <CheckCircle2 size={24} />
                </div>
                <DialogTitle>Content Approved</DialogTitle>
                <DialogDescription className="break-words">
                  Your uploaded {selectedNotification.contentType}{' '}
                  <strong className="text-foreground">&quot;{selectedNotification.contentTitle}&quot;</strong> has passed review and is now live for students.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="sm:justify-center gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => handlePopupAction('dismiss')}>
                  Dismiss
                </Button>
                <Button type="button" onClick={() => handlePopupAction('view')}>
                  View Live Post
                </Button>
              </DialogFooter>
            </>
          ) : selectedNotification ? (
            <>
              <DialogHeader className="items-center text-center sm:text-center">
                <div className="w-12 h-12 bg-destructive/12 text-destructive rounded-xl flex items-center justify-center mb-2">
                  <AlertTriangle size={24} />
                </div>
                <DialogTitle>Action Required on Submission</DialogTitle>
                <DialogDescription className="break-words">
                  Your recent upload{' '}
                  <strong className="text-foreground">&quot;{selectedNotification.contentTitle}&quot;</strong> could not be approved. Please review and resubmit.
                </DialogDescription>
              </DialogHeader>
              {selectedNotification.message && (
                <div className="rounded-lg border border-brass-border bg-brass-muted p-3 text-left text-xs text-brass-foreground">
                  <span className="font-semibold block mb-0.5">Reviewer Note:</span>
                  {selectedNotification.message}
                </div>
              )}
              <DialogFooter className="sm:justify-center gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => handlePopupAction('dismiss')}>
                  Close
                </Button>
                <Button type="button" onClick={() => handlePopupAction('view')}>
                  View Details &amp; Resubmit
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
