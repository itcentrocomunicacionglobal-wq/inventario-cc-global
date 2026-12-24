import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useInventory } from '../../contexts/InventoryContext';
import { useUnsavedChanges } from '../../contexts/UnsavedChangesContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ConfirmDialog } from './ConfirmDialog';

interface BackToDashboardButtonProps {
  className?: string;
}

export function BackToDashboardButton({ className = '' }: BackToDashboardButtonProps) {
  const navigate = useNavigate();
  const { refreshAll } = useInventory();
  const { isDirty, resetDirty } = useUnsavedChanges();
  const { t } = useLanguage();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const goDashboard = () => {
    resetDirty();
    void refreshAll();
    navigate('/');
  };

  const handleClick = () => {
    if (isDirty) {
      setConfirmOpen(true);
      return;
    }
    goDashboard();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title={t.common.backToDashboard}
        aria-label={t.common.backToDashboard}
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#334155] bg-[#111C33] hover:bg-[#162442] hover:border-[#3B82F6] text-[#94A3B8] hover:text-[#F1F5F9] transition-colors shrink-0 ${className}`}
      >
        <ArrowLeft className="w-4 h-4" />
      </button>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t.common.unsavedTitle}
        description={t.common.unsavedDesc}
        confirmLabel={t.common.discardAndLeave}
        cancelLabel={t.common.stayHere}
        destructive
        onConfirm={async () => {
          goDashboard();
        }}
      />
    </>
  );
}
