import React, { useEffect, useState } from 'react';
import { MessageSquare, Save } from 'lucide-react';
import type { LaptopAsset } from '../../types';
import { updateAssetComments } from '../../services/inventoryService';
import { useInventory } from '../../contexts/InventoryContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { Modal } from '../ui/Modal';

interface QuickCommentModalProps {
  open: boolean;
  asset: LaptopAsset | null;
  onClose: () => void;
}

export function QuickCommentModal({ open, asset, onClose }: QuickCommentModalProps) {
  const { refreshAll } = useInventory();
  const { tr } = useLanguage();
  const toast = useToast();

  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !asset) return;
    setComment(asset.internalNotes || '');
    setReason('');
    setError('');
  }, [open, asset]);

  if (!asset) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await updateAssetComments(asset.id, comment, reason);
      await refreshAll();
      toast.success(
        tr(
          `Comentario guardado en #${asset.consecutiveNumber} (${asset.serial}) con registro en historial.`,
          `Comment saved for #${asset.consecutiveNumber} (${asset.serial}) with audit history.`,
          `已保存 #${asset.consecutiveNumber}（${asset.serial}）的备注并记录历史。`
        )
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar el comentario.', 'Could not save comment.', '无法保存备注。')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tr(
        `Comentarios / Observaciones · #${asset.consecutiveNumber}`,
        `Comments / Observations · #${asset.consecutiveNumber}`,
        `备注 / 说明 · #${asset.consecutiveNumber}`
      )}
      subtitle={`${asset.serial} · ${asset.brand} ${asset.exactModel}`}
      maxWidth="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
          >
            {tr('Cancelar', 'Cancel', '取消')}
          </button>
          <button
            type="submit"
            form="quick-comment-form"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-[#2563EB] hover:bg-[#3B82F6] text-white rounded-lg disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving
              ? tr('Guardando...', 'Saving...', '保存中...')
              : tr('Guardar comentario', 'Save comment', '保存备注')}
          </button>
        </>
      }
    >
      <form id="quick-comment-form" onSubmit={handleSave} className="space-y-4">
        {asset.technicalDescription && (
          <div className="p-3 rounded-lg bg-[#0B1324] border border-[#334155] text-xs space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
              {tr('Descripción técnica / origen (solo lectura)', 'Technical description / origin (read-only)', '技术说明 / 来源（只读）')}
            </div>
            <p className="text-[#CBD5E1]">{asset.technicalDescription}</p>
          </div>
        )}

        {asset.roujiComment && (
          <div className="p-3 rounded-lg bg-[#0B1324]/70 border border-[#334155] text-xs space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
              {tr('Comentario Rouji (referencia)', 'Rouji comment (reference)', 'Rouji 备注（参考）')}
            </div>
            <p className="text-[#CBD5E1]">{asset.roujiComment}</p>
          </div>
        )}

        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-[#F1F5F9] mb-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
            {tr('COMENTARIOS / OBSERVACIONES', 'COMMENTS / OBSERVATIONS', '备注 / 说明')}
          </label>
          <textarea
            rows={4}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={tr(
              'Escriba observaciones operativas del equipo (puede dejarlo vacío para limpiar)...',
              'Enter operational observations (leave blank to clear)...',
              '输入设备运营备注（留空可清除）...'
            )}
            className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
          />
          <p className="text-[11px] text-[#94A3B8] mt-1">
            {tr(
              'Este campo no modifica la descripción técnica ni el origen. Cada cambio guarda el texto anterior y el nuevo en el historial.',
              'This field does not modify technical specs or origin. Every change logs both previous and new text in history.',
              '此字段不会修改技术规格或来源。每次变更均会在历史记录中保存前后内容。'
            )}
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#94A3B8] mb-1">
            {tr('Motivo del cambio (opcional)', 'Reason for change (optional)', '变更原因（可选）')}
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={tr('Ej: Nota tras revisión física...', 'e.g. Note after physical check...', '例如：盘点核查后补充说明...')}
            className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>

        {error && (
          <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}
