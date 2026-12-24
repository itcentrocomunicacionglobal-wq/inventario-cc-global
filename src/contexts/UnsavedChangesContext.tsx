import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

interface UnsavedChangesContextValue {
  isDirty: boolean;
  setDirty: (dirty: boolean) => void;
  resetDirty: () => void;
}

const UnsavedChangesContext = createContext<UnsavedChangesContextValue | undefined>(undefined);

function isTrackableControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.closest('[data-ignore-dirty="true"]')) return false;
  if (target instanceof HTMLInputElement) {
    const type = target.type.toLowerCase();
    if (type === 'search' || type === 'button' || type === 'submit' || type === 'reset') {
      return false;
    }
  }
  if (
    !(target instanceof HTMLInputElement) &&
    !(target instanceof HTMLTextAreaElement) &&
    !(target instanceof HTMLSelectElement)
  ) {
    return false;
  }
  return Boolean(target.closest('form, [data-form="true"], [role="dialog"]'));
}

export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
  const [isDirty, setIsDirty] = useState(false);
  const { pathname } = useLocation();

  const setDirty = useCallback((dirty: boolean) => setIsDirty(dirty), []);
  const resetDirty = useCallback(() => setIsDirty(false), []);

  // Automatically clear dirty flag when the route changes.
  useEffect(() => {
    setIsDirty(false);
  }, [pathname]);

  // Track edits inside forms / dialogs while ignoring search and filter controls.
  useEffect(() => {
    const onInputOrChange = (e: Event) => {
      if (isTrackableControl(e.target)) {
        setIsDirty(true);
      }
    };
    const onSubmit = () => {
      setIsDirty(false);
    };

    document.addEventListener('input', onInputOrChange, true);
    document.addEventListener('change', onInputOrChange, true);
    document.addEventListener('submit', onSubmit, true);
    return () => {
      document.removeEventListener('input', onInputOrChange, true);
      document.removeEventListener('change', onInputOrChange, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, []);

  return (
    <UnsavedChangesContext.Provider value={{ isDirty, setDirty, resetDirty }}>
      {children}
    </UnsavedChangesContext.Provider>
  );
}

export function useUnsavedChanges(): UnsavedChangesContextValue {
  const ctx = useContext(UnsavedChangesContext);
  if (!ctx) {
    return {
      isDirty: false,
      setDirty: () => {},
      resetDirty: () => {},
    };
  }
  return ctx;
}
