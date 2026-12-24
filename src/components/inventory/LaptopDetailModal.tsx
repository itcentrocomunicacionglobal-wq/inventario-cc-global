import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CameraOff,
  CreditCard,
  Upload,
  History,
  User,
  Laptop,
  AlertTriangle,
  Barcode,
  Clipboard,
  Copy,
  Check,
  FileText,
  Loader2,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import {
  computeMissingCedulaAlert,
  computeMissingPhotoAlert,
  type LaptopAsset,
  type MaintenanceExpedition,
} from '../../types';
import { useInventory } from '../../contexts/InventoryContext';
import { useAuth } from '../../contexts/AuthContext';
import { useCollaboratorDossierModals } from '../../contexts/CollaboratorDossierModalContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';
import { buildAssetSummaryText, copyPlainTextToClipboard } from '../../services/assetSummaryService';
import { formatNicaraguaDateTime } from '../../services/clockService';
import { updateCollaboratorPhoto } from '../../services/collaboratorDossierService';
import { isValidImageFile } from '../../services/validationService';
import { Modal } from '../ui/Modal';
import { PrimaryStatusLabel, SubcategoryIcons } from '../ui/StatusText';
import { PhotoLightbox } from './PhotoLightbox';

interface LaptopDetailModalProps {
  asset: LaptopAsset | null;
  open: boolean;
  activeMaintenanceExpedition?: MaintenanceExpedition | null;
  onClose: () => void;
  onOpenLabel?: (asset: LaptopAsset) => void;
  onOpenEdit?: (asset: LaptopAsset) => void;
  onOpenAssign?: (asset: LaptopAsset) => void;
}

export function LaptopDetailModal({
  asset,
  open,
  activeMaintenanceExpedition,
  onClose,
  onOpenLabel,
  onOpenEdit,
  onOpenAssign,
}: LaptopDetailModalProps) {
  const { historyEvents, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { openCedulaModal } = useCollaboratorDossierModals();
  const { t, tr, language } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();

  const [includeSilent, setIncludeSilent] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canEdit = hasRole(['SUPER_ADMIN', 'IT']);
  const canManageDossier = hasRole(['SUPER_ADMIN', 'RRHH']);

  useEffect(() => {
    if (!open) {
      setPhotoError('');
      setCopied(false);
      setUploading(false);
    }
  }, [open]);

  const autoSavePhotoFile = async (file: File) => {
    if (!asset || uploading || !canManageDossier) return;
    setPhotoError('');
    const check = isValidImageFile(file);
    if (!check.valid) {
      const msg = check.error || t.inventory.detail.invalidImage;
      setPhotoError(msg);
      toast.error(msg);
      return;
    }
    setUploading(true);
    try {
      const res = await updateCollaboratorPhoto({
        collaboratorId: asset.assignedUser?.collaboratorId,
        assetId: asset.id,
        file,
      });
      await refreshAll();
      toast.success(
        formatMessage(t.dossier.photoSavedToast, { count: res.updatedAssetsCount })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.inventory.detail.photoSaveError;
      setPhotoError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  // Ctrl+V paste image listener while modal is open — validates and saves automatically
  useEffect(() => {
    if (!open || !asset || !canManageDossier || asset.primaryStatus !== 'ASIGNADO') return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            void autoSavePhotoFile(f);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  });

  const handleCopySheet = async () => {
    if (!asset) return;
    try {
      const summary = buildAssetSummaryText(
        asset,
        language,
        t.status[asset.primaryStatus],
        activeMaintenanceExpedition || null
      );
      await copyPlainTextToClipboard(summary);
      setCopied(true);
      toast.success(
        formatMessage(t.common.copyAssetSuccess, { consecutive: asset.consecutiveNumber })
      );
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t.common.copyAssetError);
    }
  };

  const timeline = useMemo(() => {
    if (!asset) return [];
    return historyEvents
      .filter((e) => e.assetId === asset.id)
      .filter((e) => (includeSilent ? true : !e.isSilentEdit))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }, [asset, historyEvents, includeSilent]);

  if (!asset) return null;

  const missingPhoto = computeMissingPhotoAlert(asset);
  const missingCedula = computeMissingCedulaAlert(asset);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`#${asset.consecutiveNumber} · ${asset.serial}`}
        subtitle={`${asset.brand} — ${asset.exactModel}`}
        maxWidth="4xl"
        footer={
          <>
            <button
              type="button"
              onClick={handleCopySheet}
              title={t.common.copyAssetInfo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F1F5F9] bg-[#162442] hover:bg-[#1e3157] border border-[#334155] rounded-lg"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {t.common.copyAssetInfo}
            </button>
            <button
              type="button"
              onClick={() => {
                const tipo = asset.primaryStatus === 'ASIGNADO' ? 'ACTA_ENTREGA' : 'ACTA_DEVOLUCION';
                onClose();
                navigate(`/documentos?tipo=${tipo}&asset=${asset.id}`);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F1F5F9] bg-[#162442] hover:bg-[#1e3157] border border-[#334155] rounded-lg"
            >
              <FileText className="w-3.5 h-3.5" />
              {asset.primaryStatus === 'ASIGNADO' ? t.inventory.detail.deliveryAct : t.inventory.detail.docsAct}
            </button>
            {onOpenLabel && (
              <button
                type="button"
                onClick={() => onOpenLabel(asset)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F1F5F9] bg-[#162442] hover:bg-[#1e3157] border border-[#334155] rounded-lg"
              >
                <Barcode className="w-3.5 h-3.5" />
                {t.inventory.detail.labelBtn}
              </button>
            )}
            {canEdit &&
              onOpenAssign &&
              asset.primaryStatus === 'DISPONIBLE' &&
              !asset.isLoaned &&
              !asset.isLost && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAssign(asset);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {tr('ASIGNAR', 'ASSIGN', '分配')}
                </button>
              )}
            {canEdit && onOpenEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenEdit(asset);
                }}
                className="px-3.5 py-2 text-xs font-medium text-[#F1F5F9] bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg"
              >
                {t.inventory.detail.editRecord}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
            >
              {t.common.close}
            </button>
          </>
        }
      >
        <div className="space-y-6">
          {/* Technical + Collaborator Split */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Technical Info */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#94A3B8]">
                <Laptop className="w-3.5 h-3.5" />
                {t.inventory.detail.technicalInfo}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm bg-[#0B1324] border border-[#334155] rounded-xl p-4">
                <div>
                  <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.consecutive}</dt>
                  <dd className="font-mono font-semibold text-[#F1F5F9] tabular-nums">
                    #{asset.consecutiveNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.serial}</dt>
                  <dd className="font-mono font-semibold text-[#F1F5F9] break-all">
                    {asset.serial}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.brand}</dt>
                  <dd className="text-[#F1F5F9]">{asset.brand}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.primaryStatus}</dt>
                  <dd className="mt-0.5">
                    <PrimaryStatusLabel status={asset.primaryStatus} />
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.exactModel}</dt>
                  <dd className="text-[#F1F5F9] text-xs leading-relaxed">
                    {asset.exactModel}
                  </dd>
                </div>
                {asset.technicalDescription && (
                  <div className="col-span-2">
                    <dt className="text-[11px] text-[#64748B]">
                      {tr('Descripción técnica / origen', 'Technical description / origin', '技术说明 / 来源')}
                    </dt>
                    <dd className="text-[#CBD5E1] text-xs leading-relaxed mt-0.5">
                      {asset.technicalDescription}
                    </dd>
                  </div>
                )}
                <div className="col-span-2">
                  <dt className="text-[11px] text-[#64748B] mb-1">{t.inventory.detail.indicators}</dt>
                  <dd>
                    <SubcategoryIcons asset={asset} />
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.ipLocation}</dt>
                  <dd className="text-xs text-[#CBD5E1] font-mono">
                    {asset.ipAddress || '—'} · {asset.location || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.lastUpdate}</dt>
                  <dd className="text-xs text-[#CBD5E1] font-mono tabular-nums">
                    {formatNicaraguaDateTime(asset.updatedAt, language)}
                  </dd>
                </div>
                {asset.roujiComment && (
                  <div className="col-span-2 pt-2 border-t border-[#1E293B]">
                    <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.roujiComment}</dt>
                    <dd className="text-xs text-[#CBD5E1] whitespace-pre-wrap mt-0.5">
                      {asset.roujiComment}
                    </dd>
                  </div>
                )}
                {asset.internalNotes && (
                  <div className="col-span-2 pt-2 border-t border-[#1E293B]">
                    <dt className="text-[11px] text-[#64748B]">{t.inventory.detail.internalNotes}</dt>
                    <dd className="text-xs text-[#CBD5E1] whitespace-pre-wrap mt-0.5">
                      {asset.internalNotes}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {/* Collaborator & Photo */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#94A3B8]">
                <User className="w-3.5 h-3.5" />
                {t.inventory.detail.currentCollaborator}
              </div>

              <div className="bg-[#0B1324] border border-[#334155] rounded-xl p-4 space-y-4">
                {asset.primaryStatus === 'ASIGNADO' && asset.assignedUser ? (
                  <>
                    {(missingPhoto || missingCedula) && (
                      <div className="space-y-2">
                        {missingPhoto && (
                          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-orange-950/35 border border-orange-500/40">
                            <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-bold text-orange-300">
                                {t.inventory.detail.missingPhotoTitle}
                              </div>
                              <p className="text-[11px] text-orange-200/80 mt-0.5">
                                {t.inventory.detail.missingPhotoDesc}
                              </p>
                              {canManageDossier && (
                                <button
                                  type="button"
                                  disabled={uploading}
                                  onClick={() => fileInputRef.current?.click()}
                                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-orange-600 hover:bg-orange-500 text-white rounded-md disabled:opacity-50"
                                >
                                  {uploading ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Upload className="w-3.5 h-3.5" />
                                  )}
                                  {uploading
                                    ? t.inventory.detail.savingPhoto
                                    : t.inventory.detail.uploadPhotoNow}
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {missingCedula && (
                          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-950/35 border border-rose-500/40">
                            <CreditCard className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-bold text-rose-300">
                                {t.dossier.missingCedulaBadge}
                              </div>
                              <p className="text-[11px] text-rose-200/80 mt-0.5">
                                {t.dossier.cedulaPending} · 000-000000-0000A
                              </p>
                              {canManageDossier && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCedulaModal({
                                      collaboratorId: asset.assignedUser?.collaboratorId,
                                      assetId: asset.id,
                                    })
                                  }
                                  className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-rose-600 hover:bg-rose-500 text-white rounded-md"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  {t.dossier.completeCedulaBtn}
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {!canManageDossier && (
                          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-[#111C33] border border-[#334155] text-[11px] text-[#94A3B8]">
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <span>{t.dossier.readOnlyNotice}</span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-start gap-4">
                      {asset.assignedUser.photoUrl ? (
                        <div className="w-24 h-24 rounded-lg overflow-hidden bg-[#111C33] border border-[#334155] shrink-0 relative">
                          <button
                            type="button"
                            onClick={() => setLightboxOpen(true)}
                            title={t.inventory.detail.enlargePhoto}
                            className="w-full h-full block"
                          >
                            <img
                              src={asset.assignedUser.photoUrl}
                              alt={asset.assignedUser.fullName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover hover:opacity-90 transition-opacity"
                            />
                          </button>
                          {uploading && (
                            <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                              <Loader2 className="w-5 h-5 text-white animate-spin" />
                            </div>
                          )}
                        </div>
                      ) : canManageDossier ? (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                          title={t.statusTooltips.missingPhotoTip}
                          className="w-24 h-24 rounded-lg bg-[#111C33] hover:bg-orange-950/30 border border-dashed border-orange-500/50 shrink-0 flex flex-col items-center justify-center gap-1 p-2 transition-colors relative"
                        >
                          {uploading ? (
                            <Loader2 className="w-5 h-5 text-orange-300 animate-spin" />
                          ) : (
                            <>
                              <CameraOff className="w-5 h-5 text-orange-400" />
                              <span className="text-[10px] font-bold text-orange-300 text-center leading-tight">
                                {t.dossier.photoPlaceholder}
                              </span>
                            </>
                          )}
                        </button>
                      ) : (
                        <div className="w-24 h-24 rounded-lg bg-[#111C33] border border-dashed border-orange-500/40 shrink-0 flex flex-col items-center justify-center gap-1 p-2">
                          <CameraOff className="w-5 h-5 text-orange-400" />
                          <span className="text-[10px] font-bold text-orange-300 text-center leading-tight">
                            {t.dossier.photoPlaceholder}
                          </span>
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5 text-sm">
                        <div className="font-semibold text-[#F1F5F9]">
                          {asset.assignedUser.fullName}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="text-[#94A3B8]">{t.inventory.detail.cedula}:</span>
                          {missingCedula ? (
                            <button
                              type="button"
                              onClick={() =>
                                openCedulaModal({
                                  collaboratorId: asset.assignedUser?.collaboratorId,
                                  assetId: asset.id,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-semibold text-[11px]"
                            >
                              <CreditCard className="w-3 h-3" />
                              {t.dossier.missingCedulaBadge}
                            </button>
                          ) : (
                            <span className="font-mono text-[#F1F5F9]">
                              {asset.assignedUser.cedula}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-[#CBD5E1]">
                          {asset.assignedUser.department || t.common.noDepartment}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                          {t.inventory.detail.assignedAt}: {formatNicaraguaDateTime(asset.assignedUser.assignedAt, language)}
                        </div>
                      </div>
                    </div>

                    {canManageDossier && (
                      <div className="space-y-2 pt-2 border-t border-[#1E293B]">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/jpg,image/webp"
                          data-ignore-dirty="true"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void autoSavePhotoFile(f);
                            e.target.value = '';
                          }}
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={uploading}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F1F5F9] bg-[#162442] hover:bg-[#1e3157] border border-[#334155] rounded-md disabled:opacity-50"
                          >
                            {uploading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            {uploading
                              ? t.inventory.detail.savingPhoto
                              : asset.assignedUser.photoUrl
                              ? t.inventory.detail.replacePhoto
                              : t.inventory.detail.uploadPhoto}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              openCedulaModal({
                                collaboratorId: asset.assignedUser?.collaboratorId,
                                assetId: asset.id,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F1F5F9] bg-[#162442] hover:bg-[#1e3157] border border-[#334155] rounded-md"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            {missingCedula ? t.dossier.completeCedulaBtn : t.inventory.detail.cedula}
                          </button>

                          <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                            <Clipboard className="w-3 h-3" />
                            {t.inventory.detail.pasteHint}
                          </span>
                        </div>

                        {photoError && (
                          <p className="text-xs text-rose-400">{photoError}</p>
                        )}
                      </div>
                    )}
                  </>
                ) : asset.isLoaned && asset.loanDetails ? (
                  <div className="text-sm space-y-1">
                    <div className="text-xs font-semibold text-sky-400">
                      {t.inventory.detail.onLoanTitle}
                    </div>
                    <div className="font-semibold text-[#F1F5F9]">
                      {asset.loanDetails.borrowerName}
                    </div>
                    <div className="text-xs text-[#94A3B8]">
                      {t.inventory.detail.expectedReturn}: {asset.loanDetails.expectedReturnDate}
                    </div>
                  </div>
                ) : asset.primaryStatus === 'MANTENIMIENTO_INTERIOR' ? (
                  <div className="rounded-lg bg-amber-950/25 border border-amber-500/40 p-3.5 space-y-1.5 text-xs">
                    <div className="font-semibold text-amber-300">
                      {activeMaintenanceExpedition?.intakeReason
                        ? activeMaintenanceExpedition.intakeReason
                        : tr('Motivo pendiente de registrar', 'Reason pending registration', '送修原因待登记')}
                    </div>
                    {activeMaintenanceExpedition?.problemDescription && (
                      <div className="text-[#F1F5F9]">
                        {tr('Diagnóstico', 'Diagnosis', '诊断')}: {activeMaintenanceExpedition.problemDescription}
                      </div>
                    )}
                    {activeMaintenanceExpedition?.assignedTechnician ? (
                      <div className="text-[#94A3B8]">
                        {tr('Responsable', 'Responsible', '负责人')}: {activeMaintenanceExpedition.assignedTechnician}
                      </div>
                    ) : (
                      <p className="text-amber-100/75 text-[11px]">
                        {tr(
                          'Use el botón M&G desde Inventario General para registrar el motivo real o retirar el estado de mantenimiento.',
                          'Use the M&G button in General Inventory to record the actual reason or remove the maintenance status.',
                          '请从总库存点击 M&G 按钮补录实际原因或取消维修状态。'
                        )}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="py-6 text-center text-sm text-[#94A3B8]">
                    {t.inventory.detail.shelfEmpty}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* History Timeline */}
          <section className="space-y-3 pt-2 border-t border-[#334155]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#94A3B8]">
                <History className="w-3.5 h-3.5" />
                {formatMessage(t.inventory.detail.timelineTitle, { count: timeline.length })}
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[#94A3B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSilent}
                  onChange={(e) => setIncludeSilent(e.target.checked)}
                  className="rounded border-[#334155] bg-[#0B1324] text-[#2563EB]"
                />
                {t.inventory.detail.includeSilent}
              </label>
            </div>

            {timeline.length === 0 ? (
              <p className="text-xs text-[#64748B] py-4">
                {t.inventory.detail.noHistory}
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {timeline.map((evt) => (
                  <div
                    key={evt.id}
                    className={`p-3 rounded-lg border text-xs ${
                      evt.isSilentEdit
                        ? 'bg-[#0B1324]/60 border-dashed border-[#475569]'
                        : 'bg-[#0B1324] border-[#334155]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#F1F5F9]">
                        {evt.eventType}
                        {evt.isSilentEdit && (
                          <span className="ml-2 text-[10px] font-normal text-[#94A3B8]">
                            {t.inventory.detail.silentEdit}
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
                        {formatNicaraguaDateTime(evt.timestamp, language)}
                      </span>
                    </div>
                    <p className="text-[#CBD5E1] mt-1 leading-relaxed">
                      {evt.description}
                    </p>
                    <div className="text-[11px] text-[#64748B] mt-1">
                      {t.inventory.detail.operator}: {evt.actorFullName} ({evt.actorUsername} · {evt.actorRole})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </Modal>

      {asset.assignedUser?.photoUrl && (
        <PhotoLightbox
          open={lightboxOpen}
          src={asset.assignedUser.photoUrl}
          alt={`${asset.assignedUser.fullName} — #${asset.consecutiveNumber} ${asset.serial}`}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
}
