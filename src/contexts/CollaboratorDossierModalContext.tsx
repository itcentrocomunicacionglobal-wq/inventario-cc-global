import React, { createContext, useCallback, useContext, useState } from 'react';
import type { DossierTargetInput } from '../services/collaboratorDossierService';
import { CompleteCedulaModal } from '../components/collaborators/CompleteCedulaModal';
import { CompletePhotoModal } from '../components/collaborators/CompletePhotoModal';

interface CollaboratorDossierModalContextValue {
  openCedulaModal: (target: DossierTargetInput) => void;
  openPhotoModal: (target: DossierTargetInput) => void;
}

const CollaboratorDossierModalContext = createContext<
  CollaboratorDossierModalContextValue | undefined
>(undefined);

export function CollaboratorDossierModalProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [cedulaTarget, setCedulaTarget] = useState<DossierTargetInput | null>(null);
  const [photoTarget, setPhotoTarget] = useState<DossierTargetInput | null>(null);

  const openCedulaModal = useCallback((target: DossierTargetInput) => {
    setPhotoTarget(null);
    setCedulaTarget(target);
  }, []);

  const openPhotoModal = useCallback((target: DossierTargetInput) => {
    setCedulaTarget(null);
    setPhotoTarget(target);
  }, []);

  return (
    <CollaboratorDossierModalContext.Provider value={{ openCedulaModal, openPhotoModal }}>
      {children}
      <CompleteCedulaModal
        open={Boolean(cedulaTarget)}
        target={cedulaTarget}
        onClose={() => setCedulaTarget(null)}
      />
      <CompletePhotoModal
        open={Boolean(photoTarget)}
        target={photoTarget}
        onClose={() => setPhotoTarget(null)}
      />
    </CollaboratorDossierModalContext.Provider>
  );
}

export function useCollaboratorDossierModals(): CollaboratorDossierModalContextValue {
  const ctx = useContext(CollaboratorDossierModalContext);
  if (!ctx) {
    throw new Error(
      'useCollaboratorDossierModals must be used within CollaboratorDossierModalProvider'
    );
  }
  return ctx;
}
