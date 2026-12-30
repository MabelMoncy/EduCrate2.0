import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  requireText = '',
  requireTextLabel = '',
  busy = false,
  children,
}) {
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (isOpen) setTypedText('');
  }, [isOpen]);

  const textMatches = !requireText || typedText.trim() === requireText;

  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => !open && !busy && onClose()}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            {variant === 'danger' && (
              <div className="w-9 h-9 rounded-lg bg-destructive/12 text-destructive flex items-center justify-center shrink-0 mt-0.5">
                <AlertTriangle size={18} />
              </div>
            )}
            <div className="min-w-0 text-left">
              <AlertDialogTitle>{title}</AlertDialogTitle>
              {description && (
                <AlertDialogDescription className="mt-1">
                  {description}
                </AlertDialogDescription>
              )}
            </div>
          </div>
        </AlertDialogHeader>

        {children && <div className="my-1">{children}</div>}

        {requireText && (
          <div className="space-y-1.5">
            <Label className="text-xs text-textSecondary">
              {requireTextLabel || `Type ${requireText} to confirm`}
            </Label>
            <Input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requireText}
              disabled={busy}
              className="bg-canvas"
            />
          </div>
        )}

        <AlertDialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={variant === 'danger' ? 'destructive' : 'default'}
            onClick={onConfirm}
            disabled={busy || !textMatches}
            className="gap-2"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
