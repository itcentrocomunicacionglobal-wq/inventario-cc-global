import React, { useEffect, useState } from 'react';
import type { LaptopAsset, PrimaryStatus } from '../../types';
import { createAsset, updateAssetDescriptive } from '../../services/inventoryService';
import { useInventory } from '../../contexts/InventoryContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { Modal } from '../ui/Modal';

interface LaptopFormModalProps {
  open: boolean;
  assetToEdit: LaptopAsset | null;
  onClose: () => void;
}

export function LaptopFormModal({ open, assetToEdit, onClose }: LaptopFormModalProps) {
  const { refreshAll } = useInventory();
  const { t, tr } = useLanguage();
  const toast = useToast();

  const [serial, setSerial] = useState('');
  const [brand, setBrand] = useState('');
  const [exactModel, setExactModel] = useState('');
  const [technicalDescription, setTechnicalDescription] = useState('');
  const [primaryStatus, setPrimaryStatus] = useState<PrimaryStatus>('DISPONIBLE');
  const [location, setLocation] = useState('Bodega IT');
  const [ipAddress, setIpAddress] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [price, setPrice] = useState('');
  const [roujiComment, setRoujiComment] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [isSilentEdit, setIsSilentEdit] = useState(true);
  const [editReason, setEditReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (assetToEdit) {
      setSerial(assetToEdit.serial);
      setBrand(assetToEdit.brand);
      setExactModel(assetToEdit.exactModel);
      setTechnicalDescription(assetToEdit.technicalDescription || '');
      setPrimaryStatus(assetToEdit.primaryStatus);
      setLocation(assetToEdit.location || '');
      setIpAddress(assetToEdit.ipAddress || '');
      setPurchaseDate(assetToEdit.purchaseDate || '');
      setPrice(assetToEdit.price || '');
      setRoujiComment(assetToEdit.roujiComment || '');
      setInternalNotes(assetToEdit.internalNotes || '');
      setIsSilentEdit(true);
      setEditReason('');
    } else {
      setSerial('');
      setBrand('Dell');
      setExactModel('');
      setTechnicalDescription('');
      setPrimaryStatus('DISPONIBLE');
      setLocation('Bodega IT');
      setIpAddress('');
      setPurchaseDate('');
      setPrice('');
      setRoujiComment('');
      setInternalNotes('');
      setEditReason('');
    }
  }, [open, assetToEdit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (assetToEdit) {
        await updateAssetDescriptive(assetToEdit.id, {
          brand,
          exactModel,
          technicalDescription,
          location,
          ipAddress,
          purchaseDate,
          price,
          roujiComment,
          internalNotes,
          isSilentEdit,
          editReason,
        });
        toast.success(
          tr(
            `Ficha actualizada para ${assetToEdit.serial}.`,
            `Record updated for ${assetToEdit.serial}.`,
            `已更新 ${assetToEdit.serial} 的设备档案。`
          )
        );
      } else {
        const created = await createAsset({
          serial,
          brand,
          exactModel,
          technicalDescription,
          primaryStatus,
          location,
          ipAddress,
          purchaseDate,
          price,
          roujiComment,
          internalNotes,
        });
        toast.success(
          tr(
            `Equipo #${created.consecutiveNumber} (${created.serial}) registrado.`,
            `Asset #${created.consecutiveNumber} (${created.serial}) registered.`,
            `已登记设备 #${created.consecutiveNumber}（${created.serial}）。`
          )
        );
      }
      await refreshAll();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr('No se pudo guardar el equipo.', 'Could not save the asset.', '无法保存设备。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        assetToEdit
          ? tr(
              `Editar ficha técnica #${assetToEdit.consecutiveNumber} (${assetToEdit.serial})`,
              `Edit asset record #${assetToEdit.consecutiveNumber} (${assetToEdit.serial})`,
              `编辑设备档案 #${assetToEdit.consecutiveNumber}（${assetToEdit.serial}）`
            )
          : tr('Registrar nuevo equipo', 'Register new asset', '登记新设备')
      }
      subtitle={
        assetToEdit
          ? tr(
              'La edición común no altera el estado principal ni la asignación actual. Use Asignaciones o Mantenimiento para movimientos operativos.',
              'Standard editing does not change the primary status or current assignment. Use Assignments or Maintenance for operational movements.',
              '常规编辑不会更改主要状态或当前分配。运营变动请前往“分配管理”或“内部维修”。'
            )
          : tr(
              'El consecutivo se asigna automáticamente de forma secuencial.',
              'The consecutive number is assigned automatically in sequence.',
              '顺序号将按顺序自动分配。'
            )
      }
      maxWidth="2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            form="laptop-form"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
          >
            {submitting
              ? t.common.saving
              : assetToEdit
              ? t.common.saveChanges
              : tr('Registrar equipo', 'Register asset', '登记设备')}
          </button>
        </>
      }
    >
      <form id="laptop-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Número de serie *', 'Serial number *', '序列号 *')}
            </label>
            <input
              type="text"
              required
              disabled={Boolean(assetToEdit)}
              value={serial}
              onChange={(e) => setSerial(e.target.value.toUpperCase())}
              placeholder={tr('EJ: 5CG7520998', 'E.G.: 5CG7520998', '例如：5CG7520998')}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm font-mono text-[#F1F5F9] disabled:opacity-60 focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Marca *', 'Brand *', '品牌 *')}
            </label>
            <input
              type="text"
              required
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Dell, HP, Lenovo..."
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Modelo exacto *', 'Exact model *', '精确型号 *')}
            </label>
            <input
              type="text"
              required
              value={exactModel}
              onChange={(e) => setExactModel(e.target.value)}
              placeholder={tr(
                'Ej: Dell Inc. Latitude 5580 Intel(R) Core(TM) i5-6300U',
                'e.g.: Dell Inc. Latitude 5580 Intel(R) Core(TM) i5-6300U',
                '例如：Dell Inc. Latitude 5580 Intel(R) Core(TM) i5-6300U'
              )}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Descripción técnica / origen', 'Technical description / origin', '技术说明 / 来源')}
            </label>
            <textarea
              rows={2}
              value={technicalDescription}
              onChange={(e) => setTechnicalDescription(e.target.value)}
              placeholder={tr(
                'Procesador, fecha de compra u otra referencia técnica...',
                'Processor, purchase note, or other technical reference...',
                '处理器、购买批次或其他技术参考...'
              )}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          {!assetToEdit && (
            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                {tr('Estado inicial', 'Initial status', '初始状态')}
              </label>
              <select
                value={primaryStatus}
                onChange={(e) => setPrimaryStatus(e.target.value as PrimaryStatus)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="DISPONIBLE">{t.status.DISPONIBLE}</option>
                <option value="MANTENIMIENTO_INTERIOR">{t.status.MANTENIMIENTO_INTERIOR}</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Ubicación', 'Location', '位置')}
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={tr('Bodega IT, Sala 106...', 'IT Warehouse, Room 106...', 'IT 仓库、106 室...')}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Dirección IP', 'IP address', 'IP 地址')}
            </label>
            <input
              type="text"
              value={ipAddress}
              onChange={(e) => setIpAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm font-mono text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Fecha de compra', 'Purchase date', '购买日期')}
            </label>
            <input
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('Comentario Rouji', 'Rouji comment', 'Rouji 备注')}
            </label>
            <textarea
              rows={2}
              value={roujiComment}
              onChange={(e) => setRoujiComment(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#94A3B8] mb-1">
              {tr('COMENTARIOS / OBSERVACIONES', 'COMMENTS / OBSERVATIONS', '备注 / 说明')}
            </label>
            <textarea
              rows={2}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              placeholder={tr(
                'Observaciones operativas (separadas de la descripción técnica). Los cambios se registran en el historial.',
                'Operational observations (separate from technical specs). Changes are logged in history.',
                '运营备注（与技术规格分开）。变更将记录在历史中。'
              )}
              className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          {assetToEdit && (
            <div className="sm:col-span-2 p-3 rounded-lg bg-[#0B1324] border border-[#334155] space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs text-[#F1F5F9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSilentEdit}
                  onChange={(e) => setIsSilentEdit(e.target.checked)}
                  className="rounded border-[#334155] bg-[#111C33] text-[#2563EB]"
                />
                {tr(
                  'Registrar como edición silenciosa (corrección descriptiva con trazabilidad en auditoría)',
                  'Record as silent edit (descriptive correction with audit trail)',
                  '记录为静默编辑（仅更正描述信息，保留审计轨迹）'
                )}
              </label>
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder={tr(
                  'Motivo de la corrección (opcional)',
                  'Reason for correction (optional)',
                  '更正原因（可选）'
                )}
                className="w-full px-3 py-1.5 rounded-lg bg-[#111C33] border border-[#334155] text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          )}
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
