// Tracks whether a form on screen has unsaved typing. AppLayout uses it to ask
// before leaving through the menu, the Back button, Cancel or Sign out.
import { useEffect } from 'react';

let unsaved = false;

export const hasUnsavedChanges = () => unsaved;

/** Call after saving or deleting, just before moving to another page. */
export const clearUnsavedChanges = () => {
  unsaved = false;
};

/** Use in a form. Also covers refreshing or closing the tab, where the browser asks. */
export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    unsaved = true;
    const warn = (e: BeforeUnloadEvent) => {
      if (unsaved) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      unsaved = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
}
