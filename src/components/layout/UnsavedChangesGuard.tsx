import { useBlocker } from 'react-router-dom';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { clearUnsavedChanges, hasUnsavedChanges } from '@/lib/unsaved';

/** Asks before any in-app navigation that would lose typing. */
export function UnsavedChangesGuard() {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => hasUnsavedChanges() && currentLocation.pathname !== nextLocation.pathname,
  );
  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      {...DISCARD_DIALOG}
      onConfirm={() => {
        clearUnsavedChanges();
        blocker.proceed?.();
      }}
      onCancel={() => blocker.reset?.()}
    />
  );
}

export const DISCARD_DIALOG = {
  title: 'Leave without saving?',
  message: 'What you typed hasn’t been saved.',
  confirmLabel: 'Discard changes',
  cancelLabel: 'Keep editing',
  destructive: true,
} as const;
