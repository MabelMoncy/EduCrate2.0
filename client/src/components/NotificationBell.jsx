import React, { useState, useEffect, useRef } from 'react';
import { Bell, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';

const API_URL = import.meta.env.VITE_API_URL || '/api';

export default function NotificationBell() {
  const { firebaseUser, isSignedIn } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedNotification, setSelectedNotification] = useState(null);
  const dropdownRef = useRef(null);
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
      } catch (err) {
        console.error('Failed to fetch notifications', err);
      }
    };

    fetchNotifications();

    const interval = setInterval(fetchNotifications, 60000); // Check every minute
    const handleFocus = () => fetchNotifications();
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isSignedIn, firebaseUser]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
        setNotifications(prev => prev.filter(n => n._id !== id));
      }
    } catch (err) {
      console.error('Failed to mark read', err);
    }
  };

  const handleNotificationClick = (notification) => {
    setSelectedNotification(notification);
    setShowDropdown(false);
  };

  const handlePopupAction = (action) => {
    handleMarkAsRead(selectedNotification._id);
    if (action === 'view') {
      navigate('/account'); // Or specifically to the notes/PYQs page
    }
    setSelectedNotification(null);
  };

  if (!isSignedIn || !firebaseUser) return null;

  return (
    <div className="relative" ref={dropdownRef}>
      <button 
        type="button"
        onClick={() => setShowDropdown(!showDropdown)}
        aria-label={`Notifications (${notifications.length} unread)`}
        aria-expanded={showDropdown}
        className="p-2 rounded-xl text-textMuted hover:text-white hover:bg-white/5 transition-colors relative"
      >
        <Bell size={20} />
        {notifications.length > 0 && (
          <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-surface"></span>
        )}
      </button>

      {showDropdown && (
        <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 bg-surface border border-white/10 rounded-2xl shadow-2xl z-50 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-white/10 flex justify-between items-center">
            <h3 className="font-semibold text-white text-sm sm:text-base">Notifications</h3>
            <span className="text-xs bg-white/10 px-2 py-0.5 rounded-full text-textMuted tabular-nums">{notifications.length} Unread</span>
          </div>
          
          <div className="max-h-[65vh] sm:max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-textMuted text-sm">
                No new notifications
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {notifications.map(notif => (
                  <button
                    key={notif._id}
                    type="button"
                    onClick={() => handleNotificationClick(notif)}
                    className="w-full text-left p-3.5 sm:p-4 hover:bg-white/5 active:bg-white/10 cursor-pointer flex gap-3 transition-colors"
                  >
                    {notif.type === 'approved' ? (
                      <CheckCircle2 className="text-emerald-400 mt-0.5 shrink-0" size={18} />
                    ) : (
                      <AlertTriangle className="text-amber-400 mt-0.5 shrink-0" size={18} />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-white font-medium">
                        {notif.type === 'approved' ? 'Upload Approved' : 'Action Required'}
                      </p>
                      <p className="text-xs text-textMuted mt-1 line-clamp-2 break-words">
                        Your {notif.contentType} &quot;{notif.contentTitle}&quot; was {notif.type}.
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedNotification && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <div className="bg-surface border border-white/10 rounded-2xl w-full max-w-md p-5 sm:p-6 text-center relative shadow-2xl">
            {selectedNotification.type === 'approved' ? (
              <>
                <div className="w-14 h-14 sm:w-16 sm:h-16 bg-emerald-500/15 text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 size={28} />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white mb-2">Content Approved</h3>
                <p className="text-textMuted text-sm mb-6 break-words">
                  Your uploaded {selectedNotification.contentType} <strong className="text-white">&quot;{selectedNotification.contentTitle}&quot;</strong> has passed review and is now live for students.
                </p>
                <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3">
                  <button type="button" onClick={() => handlePopupAction('dismiss')} className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-sm font-semibold transition-colors">
                    Dismiss
                  </button>
                  <button type="button" onClick={() => handlePopupAction('view')} className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors">
                    View Live Post
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="w-14 h-14 sm:w-16 sm:h-16 bg-red-500/15 text-red-400 rounded-full flex items-center justify-center mx-auto mb-4">
                  <AlertTriangle size={28} />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white mb-2">Action Required on Submission</h3>
                <p className="text-textMuted text-sm mb-6 break-words">
                  Your recent upload <strong className="text-white">&quot;{selectedNotification.contentTitle}&quot;</strong> could not be approved because it did not meet quality or clarity guidelines. Please review and resubmit.
                </p>
                <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3">
                  <button type="button" onClick={() => handlePopupAction('dismiss')} className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white text-sm font-semibold transition-colors">
                    Close
                  </button>
                  <button type="button" onClick={() => handlePopupAction('view')} className="flex-1 py-2.5 rounded-xl bg-primary hover:bg-primaryHover text-white text-sm font-semibold transition-colors">
                    View Details & Resubmit
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
