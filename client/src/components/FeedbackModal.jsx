import React, { useState, useEffect } from 'react';
import {
  Send,
  MessageSquarePlus,
  CheckCircle,
  AlertCircle,
  Lightbulb,
  Wrench,
  Bug,
  HelpCircle,
  Loader2,
} from 'lucide-react';
import { submitFeedback } from '../lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const CATEGORIES = [
  { value: 'feature', label: 'Suggest a new feature', Icon: Lightbulb },
  { value: 'improve', label: 'Improve an existing feature', Icon: Wrench },
  { value: 'bug', label: 'Report a mistake / bug', Icon: Bug },
  { value: 'other', label: 'General enquiry', Icon: HelpCircle },
];

export default function FeedbackModal({ isOpen, onClose }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('idle');
  const [errorMsg, setErrorMsg] = useState('');

  const reset = () => {
    setName('');
    setEmail('');
    setCategory('');
    setMessage('');
    setStatus('idle');
    setErrorMsg('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) reset();
  }, [isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim() || status === 'loading') return;

    if (e.currentTarget.elements.botcheck?.checked) {
      setStatus('success');
      setTimeout(handleClose, 3000);
      return;
    }

    setStatus('loading');
    setErrorMsg('');

    try {
      await submitFeedback({
        name: name.trim(),
        email: email.trim(),
        category: category || 'other',
        message: message.trim(),
        botcheck: false,
      });
      setStatus('success');
      setTimeout(handleClose, 3000);
    } catch (err) {
      setStatus('error');
      setErrorMsg(err.message || 'Unable to send feedback. Check your connection and try again.');
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-md">
        {status === 'success' ? (
          <div className="py-6 flex flex-col items-center text-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-secondary text-primaryText flex items-center justify-center">
              <CheckCircle size={26} />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold mb-1">Feedback Sent!</DialogTitle>
              <DialogDescription className="text-sm leading-relaxed max-w-xs">
                Thanks for reaching out. We&apos;ll review your message and get back to you soon.
              </DialogDescription>
            </div>
            <Button type="button" onClick={handleClose} className="mt-1 px-8">
              Close
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader className="flex-row items-center gap-3 space-y-0 pb-2 border-b border-border">
              <div className="w-9 h-9 rounded-lg bg-secondary text-primaryText flex items-center justify-center shrink-0">
                <MessageSquarePlus size={17} />
              </div>
              <div className="text-left">
                <DialogTitle className="text-sm font-bold">Support &amp; Feedback</DialogTitle>
                <DialogDescription className="text-xs">We&apos;d love to hear from you</DialogDescription>
              </div>
            </DialogHeader>

            <form onSubmit={handleSubmit} className="space-y-4 pt-1">
              <input type="checkbox" name="botcheck" className="hidden" readOnly />

              <div className="space-y-1.5">
                <Label htmlFor="feedback-name" className="text-xs text-textSecondary">
                  Your Name <span className="text-textMuted font-normal">(optional)</span>
                </Label>
                <Input
                  id="feedback-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Celine John"
                  className="bg-canvas"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="feedback-email" className="text-xs text-textSecondary">
                  Your Email <span className="text-textMuted font-normal">(optional)</span>
                </Label>
                <Input
                  id="feedback-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. you@example.com"
                  className="bg-canvas"
                />
                <p className="text-[11px] text-textMuted">So we can reply to you directly.</p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-textSecondary">Type of feedback</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="bg-canvas">
                    <SelectValue placeholder="Select a category…" />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(({ value, label, Icon }) => (
                      <SelectItem key={value} value={value}>
                        <span className="flex items-center gap-2">
                          <Icon size={14} className="text-primaryText" />
                          {label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="feedback-message" className="text-xs text-textSecondary">
                  Message
                </Label>
                <Textarea
                  id="feedback-message"
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your suggestion, report a mistake, or ask anything…"
                  className="bg-canvas resize-none"
                />
              </div>

              {status === 'error' && (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
                </Alert>
              )}

              <Button
                type="submit"
                disabled={!message.trim() || status === 'loading'}
                className="w-full gap-2"
              >
                {status === 'loading' ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Send size={15} />
                    Send Feedback
                  </>
                )}
              </Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
