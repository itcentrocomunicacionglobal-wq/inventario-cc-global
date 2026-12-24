import { useEffect, useRef, useState } from 'react';
import {
  CameraOff,
  Clipboard,
  Laptop,
  Loader2,
  ShieldAlert,
  Upload,
  User,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useInventory } from '../../contexts/InventoryContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';
import { canManageCollaboratorPhoto } from '../../services/authService';
import {
  getCollaboratorDossierTarget,
  updateCollaboratorPhoto,
  type DossierTargetInput,
  type ResolvedDossierTarget,
} from '../../services/collaboratorDossierService';
import { isValidImageFile } from '../../services/validationService';

interface CompletePhotoModalProps {
  open: boolean;
  target: DossierTargetInput | null;
  onClose: () => void;
}

export function CompletePhotoModal({ open, target, onClose }: CompletePhotoModalProps) {
  const { session } = useAuth();
  const { refreshAll } = useInventory();
  const { t } = useLanguage();
  const toast = useToast();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resolved, setResolved] = useState<ResolvedDossierTarget | null>(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allowed = Boolean(session) && canManageCollaboratorPhoto();

  useEffect(() => {
    if (!open || !target) {
      setResolved(null);
      setError('');
      setLoading(false);
      setSaving(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    void getCollaboratorDossierTarget(target)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setError(t.dossier.loadError);
          setResolved(null);
        } else {
          setResolved(res);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t.dossier.loadError);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, target, t.dossier.loadError]);

  const handleAutoSaveFile = async (file: File) => {
    if (!resolved || !allowed || saving) return;
    setError('');
    const check = isValidImageFile(file);
    if (!check.valid) {
      const msg = check.error || t.inventory.detail.invalidImage;
      setError(msg);
      toast.error(msg);
      return;
    }

    setSaving(true);
    try {
      const res = await updateCollaboratorPhoto({
        collaboratorId: resolved.collaborator.id.startsWith('temp::')
          ? undefined
          : resolved.collaborator.id,
        assetId: target?.assetId || resolved.relatedAssets[0]?.id,
        file,
      });
      await refreshAll();
      toast.success(
        formatMessage(t.dossier.photoSavedToast, { count: res.updatedAssetsCount })
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.inventory.detail.photoSaveError;
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  // Direct Ctrl+V clipboard image paste support while modal is open
  useEffect(() => {
    if (!open || !resolved || !allowed) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            void handleAutoSaveFile(f);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.dossier.photoModalTitle}
      subtitle={t.dossier.photoModalSubtitle}
      maxWidth="md"
      footer={
        <div className="w-full flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442] disabled:opacity-50"
          >
            {t.common.close}
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#94A3B8]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>...</span>
        </div>
      ) : !resolved ? (
        <div className="p-3.5 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200">
          {error || t.dossier.loadError}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#0B1324] border border-[#334155] p-3.5 space-y-2.5 text-xs">
            <div className="flex items-start gap-2.5">
              <User className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-[#64748B]">
                  {t.dossier.collaboratorLabel}
                </div>
                <div className="text-sm font-semibold text-[#F1F5F9]">
                  {resolved.collaborator.fullName}
                </div>
                {resolved.collaborator.department && (
                  <div className="text-[11px] text-[#94A3B8]">
                    {t.dossier.departmentLabel}: {resolved.collaborator.department}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-[#1E293B]">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#64748B] mb-1.5">
                <Laptop className="w-3.5 h-3.5" />
                {t.dossier.relatedAssetsLabel}
              </div>
              {resolved.relatedAssets.length === 0 ? (
                <div className="text-[11px] text-[#64748B]">{t.dossier.noRelatedAssets}</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {resolved.relatedAssets.map((a) => (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#111C33] border border-[#334155] font-mono text-[11px] text-[#CBD5E1]"
                    >
                      #{a.consecutiveNumber} · {a.serial}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col items-center gap-3 p-5 rounded-xl bg-[#0B1324] border border-dashed border-[#334155]">
            <div className="w-32 h-32 rounded-xl overflow-hidden bg-[#111C33] border border-[#334155] flex flex-col items-center justify-center gap-1.5 relative">
              {resolved.collaborator.photoUrl ? (
                <img
                  src={resolved.collaborator.photoUrl}
                  alt={resolved.collaborator.fullName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  <CameraOff className="w-7 h-7 text-orange-400" />
                  <span className="text-[10px] font-bold text-orange-300 tracking-wide">
                    {t.dossier.photoPlaceholder}
                  </span>
                </>
              )}
              {saving && (
                <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-1.5">
                  <Loader2 className="w-6 h-6 text-white animate-spin" />
                </div>
              )}
            </div>

            {!allowed ? (
              <div className="w-full flex items-start gap-2.5 p-3 rounded-lg bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p>{t.dossier.readOnlyNotice}</p>
              </div>
            ) : (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  data-ignore-dirty="true"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleAutoSaveFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {saving
                    ? t.dossier.photoSaving
                    : resolved.collaborator.photoUrl
                    ? t.dossier.photoReplaceBtn
                    : t.dossier.photoSelectBtn}
                </button>
                <div className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                  <Clipboard className="w-3.5 h-3.5" />
                  <span>{t.inventory.detail.pasteHint}</span>
                </div>
                <p className="text-[11px] text-[#64748B] text-center">
                  {t.dossier.photoAutoSaveHint}
                </p>
              </>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
