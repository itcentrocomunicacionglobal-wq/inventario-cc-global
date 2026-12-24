import React, { useEffect, useState } from 'react';
import { CreditCard, Laptop, Loader2, ShieldAlert, User } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useInventory } from '../../contexts/InventoryContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';
import { canManageCollaboratorCedula } from '../../services/authService';
import {
  getCollaboratorDossierTarget,
  updateCollaboratorCedula,
  type DossierTargetInput,
  type ResolvedDossierTarget,
} from '../../services/collaboratorDossierService';
import { formatCedulaInput, validateStrictCedula } from '../../services/validationService';

interface CompleteCedulaModalProps {
  open: boolean;
  target: DossierTargetInput | null;
  onClose: () => void;
}

export function CompleteCedulaModal({ open, target, onClose }: CompleteCedulaModalProps) {
  const { session } = useAuth();
  const { refreshAll } = useInventory();
  const { t } = useLanguage();
  const toast = useToast();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resolved, setResolved] = useState<ResolvedDossierTarget | null>(null);
  const [cedula, setCedula] = useState('');
  const [error, setError] = useState('');

  const allowed = Boolean(session) && canManageCollaboratorCedula();

  useEffect(() => {
    if (!open || !target) {
      setResolved(null);
      setCedula('');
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
          setCedula(res.collaborator.cedula || '');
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolved || !allowed || saving) return;

    const check = validateStrictCedula(cedula);
    if (!check.valid) {
      setError(check.error || t.dossier.saveError);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const res = await updateCollaboratorCedula({
        collaboratorId: resolved.collaborator.id.startsWith('temp::')
          ? undefined
          : resolved.collaborator.id,
        assetId: target?.assetId || resolved.relatedAssets[0]?.id,
        cedula: check.formatted,
      });
      await refreshAll();
      toast.success(
        formatMessage(t.dossier.cedulaSavedToast, { count: res.updatedAssetsCount })
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.dossier.saveError;
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.dossier.cedulaModalTitle}
      subtitle={t.dossier.cedulaModalSubtitle}
      maxWidth="md"
      footer={
        <div className="w-full flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442] disabled:opacity-50"
          >
            {t.common.cancel}
          </button>
          {allowed && resolved && (
            <button
              type="submit"
              form="complete-cedula-form"
              disabled={saving || loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t.common.save}
            </button>
          )}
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
        <form id="complete-cedula-form" onSubmit={handleSubmit} className="space-y-4">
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

          {!allowed ? (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p>{t.dossier.readOnlyNotice}</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="dossier-cedula-input"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9]"
              >
                <CreditCard className="w-3.5 h-3.5 text-[#3B82F6]" />
                {t.dossier.cedulaFieldLabel}
              </label>
              <input
                id="dossier-cedula-input"
                type="text"
                autoFocus
                maxLength={16}
                value={cedula}
                onChange={(e) => {
                  setCedula(formatCedulaInput(e.target.value));
                  if (error) setError('');
                }}
                placeholder="000-000000-0000A"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] focus:border-[#3B82F6] focus:outline-none font-mono text-sm text-[#F1F5F9] placeholder-[#64748B]"
              />
              <p className="text-[11px] text-[#94A3B8]">{t.dossier.cedulaFormatHint}</p>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
