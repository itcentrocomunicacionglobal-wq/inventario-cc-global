import { useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { RotateCcw, Trash2 } from 'lucide-react';
import type { LaptopAsset } from '../types';
import {
  permanentDeleteAsset,
  restoreAssetFromTrash,
} from '../services/inventoryService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMessage } from '../i18n/translations';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';

export default function TrashPage() {
  const { deletedAssets, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { t, language } = useLanguage();
  const toast = useToast();
  const canRestore = hasRole(['SUPER_ADMIN', 'IT']);
  const isSuper = hasRole(['SUPER_ADMIN']);

  const [permTarget, setPermTarget] = useState<LaptopAsset | null>(null);

  const getRetentionRemainingDays = (deletedAt?: string | null): number => {
    if (!deletedAt) return 30;
    const elapsedMs = Date.now() - new Date(deletedAt).getTime();
    const elapsedDays = Math.floor(Math.max(0, elapsedMs) / 86_400_000);
    return Math.max(0, 30 - elapsedDays);
  };

  const handleRestore = async (asset: LaptopAsset) => {
    try {
      await restoreAssetFromTrash(asset.id);
      await refreshAll();
      toast.success(
        formatMessage(t.trash.restoredMsg, {
          consecutive: asset.consecutiveNumber,
          serial: asset.serial,
        })
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.actionError);
    }
  };

  const handlePermanentDelete = async (reason: string) => {
    if (!permTarget) return;
    await permanentDeleteAsset(permTarget.id, reason);
    await refreshAll();
    toast.success(
      formatMessage(t.trash.permDeletedMsg, { consecutive: permTarget.consecutiveNumber })
    );
  };

  if (!isSuper) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">{t.trash.title}</h1>
        </div>
        <EmptyState
          title={t.common.restrictedAccess}
          description={t.trash.restrictedDesc}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">{t.trash.title}</h1>
        </div>
        <p className="text-sm text-[#94A3B8] mt-1">{t.trash.subtitle}</p>
      </div>

      {deletedAssets.length === 0 ? (
        <EmptyState title={t.trash.emptyTitle} description={t.trash.emptyDesc} />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-3 px-4 font-medium">{t.trash.cols.consecutive}</th>
                  <th className="py-3 px-4 font-medium">{t.trash.cols.serial}</th>
                  <th className="py-3 px-4 font-medium">{t.trash.cols.model}</th>
                  <th className="py-3 px-4 font-medium">{t.trash.cols.reason}</th>
                  <th className="py-3 px-4 font-medium">{t.trash.cols.deletedBy}</th>
                  <th className="py-3 px-4 font-medium">{t.trash.cols.date}</th>
                  <th className="py-3 px-4 font-medium">{t.trash.cols.retention}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.trash.cols.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {deletedAssets.map((a) => {
                  const daysLeft = getRetentionRemainingDays(a.deletedAt);
                  return (
                    <tr key={a.id} className="hover:bg-[#162442]/50">
                      <td className="py-2.5 px-4 font-mono text-[#94A3B8] tabular-nums">#{String(a.consecutiveNumber).padStart(3, '0')}</td>
                      <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{a.serial}</td>
                      <td className="py-2.5 px-4 text-[#F1F5F9]">{a.brand} {a.exactModel}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8] max-w-[220px] truncate">{a.deletionReason || '—'}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8]">{a.deletedBy || '—'}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums">{a.deletedAt ? formatNicaraguaDateTime(a.deletedAt, language) : '—'}</td>
                      <td className="py-2.5 px-4 font-mono tabular-nums">
                        <span
                          className={
                            daysLeft === 0
                              ? 'text-rose-400 font-semibold'
                              : daysLeft <= 7
                              ? 'text-amber-300 font-semibold'
                              : 'text-emerald-400'
                          }
                        >
                          {daysLeft === 0
                            ? t.trash.expired
                            : formatMessage(t.trash.daysRemaining, { days: daysLeft })}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                        {canRestore && (
                          <button
                            type="button"
                            onClick={() => handleRestore(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-emerald-400 border border-[#334155] rounded-lg"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {t.trash.restore}
                          </button>
                        )}
                        {isSuper && (
                          <button
                            type="button"
                            onClick={() => setPermTarget(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-950/50 hover:bg-rose-900/60 text-rose-400 border border-rose-500/40 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {t.trash.permDelete}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(permTarget)}
        onClose={() => setPermTarget(null)}
        onConfirm={handlePermanentDelete}
        title={
          permTarget
            ? formatMessage(t.trash.permTitle, {
                consecutive: permTarget.consecutiveNumber,
                serial: permTarget.serial,
              })
            : ''
        }
        description={t.trash.permDesc}
        confirmLabel={t.trash.permDelete}
        destructive
        requireReason
        reasonLabel={t.trash.permReasonLabel}
      />
    </div>
  );
}
