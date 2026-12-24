import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  CameraOff,
  CreditCard,
  Crown,
  Home,
  AlertOctagon,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { LaptopAsset, PrimaryStatus } from '../../types';
import { computeMissingCedulaAlert, computeMissingPhotoAlert } from '../../types';
import { formatNicaraguaDateTime } from '../../services/clockService';
import { useAuth } from '../../contexts/AuthContext';
import { useCollaboratorDossierModals } from '../../contexts/CollaboratorDossierModalContext';
import { useLanguage } from '../../i18n/LanguageContext';

export function PrimaryStatusLabel({ status }: { status: PrimaryStatus }) {
  const { t } = useLanguage();
  if (status === 'ASIGNADO') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 whitespace-nowrap">
        {t.status.ASIGNADO}
      </span>
    );
  }
  if (status === 'DISPONIBLE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 whitespace-nowrap">
        {t.status.DISPONIBLE}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 whitespace-nowrap">
      {t.status.MANTENIMIENTO_INTERIOR}
    </span>
  );
}

/**
 * Clickable loan icon that opens a details popover auto-closing after 5 seconds.
 */
export function LoanInfoPopoverButton({
  asset,
  showLabel = false,
}: {
  asset: LaptopAsset;
  showLabel?: boolean;
}) {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const timerRef = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => setOpen(false), 5000);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    return () => {
      clearTimer();
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [open]);

  const info = asset.loanDetails;

  return (
    <div ref={wrapRef} className="relative inline-flex">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={`${t.statusTooltips.loanActive}${info?.borrowerName ? `: ${info.borrowerName}` : ''} ${t.statusTooltips.click5s}`}
        aria-label={`${t.statusTooltips.loanActive}: ${info?.borrowerName || asset.serial}`}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 border border-sky-500/30 text-[11px] font-medium cursor-pointer transition-colors"
      >
        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
        {showLabel && <span className="hidden 2xl:inline">{t.subcategories.LOANED}</span>}
      </button>

      {open && (
        <div
          role="tooltip"
          className="absolute left-0 top-7 z-40 w-64 rounded-xl bg-[#0B1324] border border-sky-500/50 shadow-2xl p-3 text-[11px] text-[#F1F5F9] space-y-1"
        >
          <div className="flex items-center justify-between border-b border-[#334155] pb-1 mb-1">
            <span className="font-semibold text-sky-400 flex items-center gap-1">
              <ArrowLeftRight className="w-3 h-3" /> {t.statusTooltips.loanActive}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
              aria-label={t.statusTooltips.closeLoan}
              className="text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div>
            <span className="text-[#94A3B8]">{t.statusTooltips.borrower}</span>{' '}
            <strong>{info?.borrowerName || '—'}</strong>
          </div>
          {info?.borrowerCedula && (
            <div className="font-mono">
              <span className="text-[#94A3B8] font-sans">{t.statusTooltips.cedula}</span> {info.borrowerCedula}
            </div>
          )}
          {info?.reason && (
            <div>
              <span className="text-[#94A3B8]">{t.statusTooltips.reason}</span> {info.reason}
            </div>
          )}
          {info?.loanDate && (
            <div className="tabular-nums">
              <span className="text-[#94A3B8]">{t.statusTooltips.date}</span> {formatNicaraguaDateTime(info.loanDate, language)}
            </div>
          )}
          {info?.titularSerial && (
            <div className="text-indigo-300 font-mono">
              {t.statusTooltips.backupOf} {info.titularSerial}
            </div>
          )}
          <div className="text-[10px] text-[#64748B] pt-1">
            {t.statusTooltips.autoHide5s}
          </div>
        </div>
      )}
    </div>
  );
}

export function SubcategoryIcons({
  asset,
  onOpenAsset,
}: {
  asset: LaptopAsset;
  onOpenAsset?: () => void;
}) {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const { openCedulaModal, openPhotoModal } = useCollaboratorDossierModals();
  const { t, language } = useLanguage();
  const canManageIT = hasRole(['SUPER_ADMIN', 'IT']);
  void onOpenAsset;

  const missingPhoto = computeMissingPhotoAlert(asset);
  const missingCedula = computeMissingCedulaAlert(asset);
  const hasAny =
    asset.isLoaned ||
    asset.isWarranty ||
    asset.telework?.isActive ||
    asset.isLeader ||
    asset.isLost ||
    missingPhoto ||
    missingCedula;

  if (!hasAny) {
    return <span className="text-xs text-[#64748B]">—</span>;
  }

  return (
    <div className="flex items-center flex-wrap gap-1.5">
      {asset.isLoaned && <LoanInfoPopoverButton asset={asset} showLabel />}

      {asset.isWarranty && (
        canManageIT ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate('/garantias');
            }}
            title={`${t.statusTooltips.warrantyActive}${asset.warrantyDetails?.provider ? `: ${asset.warrantyDetails.provider}` : ''} ${t.statusTooltips.viewWarranties}`}
            aria-label={t.statusTooltips.warrantyActive}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 border border-indigo-500/30 text-[11px] font-medium cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">{t.subcategories.WARRANTY}</span>
          </button>
        ) : (
          <span
            title={`${t.statusTooltips.warrantyActive}${asset.warrantyDetails?.provider ? `: ${asset.warrantyDetails.provider}` : ''}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[11px] font-medium"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">{t.subcategories.WARRANTY}</span>
          </span>
        )
      )}

      {asset.telework?.isActive && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigate('/teletrabajo');
          }}
          title={`${t.statusTooltips.teleworkActive}${asset.telework.isIndefinite ? ` ${t.statusTooltips.indefinite}` : asset.telework.endDate ? ` ${t.statusTooltips.until} ${formatNicaraguaDateTime(asset.telework.endDate, language)}` : ''}`}
          aria-label={t.statusTooltips.teleworkActive}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-teal-500/15 text-teal-300 hover:bg-teal-500/25 border border-teal-500/30 text-[11px] font-medium cursor-pointer transition-colors"
        >
          <Home className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">{t.subcategories.TELEWORK}</span>
        </button>
      )}

      {asset.isLeader && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigate('/lideres');
          }}
          title={t.statusTooltips.leaderAssigned}
          aria-label={t.subcategories.LEADER}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 text-[11px] font-medium cursor-pointer transition-colors"
        >
          <Crown className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">{t.subcategories.LEADER}</span>
        </button>
      )}

      {asset.isLost && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigate('/perdidos');
          }}
          title={t.statusTooltips.lostActive}
          aria-label={t.subcategories.LOST}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-medium cursor-pointer transition-colors"
        >
          <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">{t.subcategories.LOST}</span>
        </button>
      )}

      {missingPhoto && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openPhotoModal({
              collaboratorId: asset.assignedUser?.collaboratorId,
              assetId: asset.id,
            });
          }}
          title={t.statusTooltips.missingPhotoTip}
          aria-label={t.subcategories.MISSING_PHOTO}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-orange-500/15 text-orange-300 hover:bg-orange-500/25 border border-orange-500/30 text-[11px] font-semibold cursor-pointer transition-colors"
        >
          <CameraOff className="w-3.5 h-3.5 shrink-0" />
          <span>{t.dossier.missingPhotoBadge}</span>
        </button>
      )}

      {missingCedula && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openCedulaModal({
              collaboratorId: asset.assignedUser?.collaboratorId,
              assetId: asset.id,
            });
          }}
          title={t.statusTooltips.missingCedulaTip}
          aria-label={t.subcategories.MISSING_CEDULA}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-semibold cursor-pointer transition-colors"
        >
          <CreditCard className="w-3.5 h-3.5 shrink-0" />
          <span>{t.dossier.missingCedulaBadge}</span>
        </button>
      )}
    </div>
  );
}
