import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Laptop,
  Search,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { CollaboratorRecord, LaptopAsset } from '../../types';
import { assignLaptop, listCollaborators } from '../../services/assignmentService';
import { formatNicaraguaDateTime } from '../../services/clockService';
import { isValidCedula, normalizeCedula, normalizeText } from '../../services/validationService';
import { useAuth } from '../../contexts/AuthContext';
import { useInventory } from '../../contexts/InventoryContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { Modal } from '../ui/Modal';

interface QuickAssignModalProps {
  open: boolean;
  asset: LaptopAsset | null;
  onClose: () => void;
  onSuccess?: (updated: LaptopAsset) => void;
}

const ASSIGNMENT_TYPES = [
  'Nueva asignación',
  'Reasignación',
  'Ingreso de personal',
  'Asignación temporal',
  'Sustitución operativa',
];

export function QuickAssignModal({
  open,
  asset,
  onClose,
  onSuccess,
}: QuickAssignModalProps) {
  const { session } = useAuth();
  const { refreshAll } = useInventory();
  const { tr, language } = useLanguage();
  const toast = useToast();

  const [collaborators, setCollaborators] = useState<CollaboratorRecord[]>([]);
  const [collabQuery, setCollabQuery] = useState('');
  const [selectedCollabId, setSelectedCollabId] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [cedula, setCedula] = useState('');
  const [department, setDepartment] = useState('');
  const [position, setPosition] = useState('Operador');
  const [assignmentType, setAssignmentType] = useState('Nueva asignación');
  const [observations, setObservations] = useState('');
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep('form');
    setError('');
    setCollabQuery('');
    setSelectedCollabId(null);
    setFullName('');
    setCedula('');
    setDepartment('');
    setPosition('Operador');
    setAssignmentType('Nueva asignación');
    setObservations('');
    void listCollaborators()
      .then(setCollaborators)
      .catch(() => setCollaborators([]));
  }, [open, asset?.id]);

  const matchingCollaborators = useMemo(() => {
    const q = normalizeText(collabQuery);
    const active = collaborators.filter((c) => c.employmentStatus === 'ACTIVO');
    if (!q) return active.slice(0, 6);
    return active
      .filter(
        (c) =>
          normalizeText(c.fullName).includes(q) ||
          normalizeText(c.cedula).includes(q) ||
          normalizeText(c.department).includes(q)
      )
      .slice(0, 8);
  }, [collaborators, collabQuery]);

  if (!asset) return null;

  const isEligible =
    asset.primaryStatus === 'DISPONIBLE' && !asset.isLoaned && !asset.isLost && !asset.deletedAt;

  const handleSelectCollaborator = (c: CollaboratorRecord) => {
    setSelectedCollabId(c.id);
    setFullName(c.fullName);
    setCedula(c.cedula || '');
    setDepartment(c.department || '');
    setPosition(c.position || 'Operador');
    setCollabQuery('');
    setError('');
  };

  const handleProceedConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isEligible) {
      setError(
        tr(
          'Solo se pueden asignar equipos en estado DISPONIBLE sin préstamo ni reporte de pérdida.',
          'Only AVAILABLE assets without an active loan or lost report can be assigned.',
          '仅可分配处于“可用”状态且无借用或遗失记录的设备。'
        )
      );
      return;
    }
    if (!fullName.trim()) {
      setError(tr('El nombre del colaborador es obligatorio.', 'Collaborator name is required.', '必须填写员工姓名。'));
      return;
    }
    const normCed = normalizeCedula(cedula);
    if (!isValidCedula(normCed)) {
      setError(
        tr(
          'La cédula debe tener el formato exacto 000-000000-0000A.',
          'National ID must match the exact format 000-000000-0000A.',
          '身份证号格式必须为 000-000000-0000A。'
        )
      );
      return;
    }
    if (!department.trim()) {
      setError(tr('El departamento es obligatorio.', 'Department is required.', '必须填写部门。'));
      return;
    }
    setCedula(normCed);
    setStep('confirm');
  };

  const handleConfirmAssign = async () => {
    setSubmitting(true);
    setError('');
    try {
      const updated = await assignLaptop({
        assetId: asset.id,
        fullName: fullName.trim(),
        cedula: normalizeCedula(cedula),
        department: department.trim(),
        position: position.trim() || 'Operador',
        assignmentType,
        reason: observations.trim(),
      });
      await refreshAll();
      toast.success(
        tr(
          `Equipo #${asset.consecutiveNumber} (${asset.serial}) asignado a ${fullName.trim()}.`,
          `Asset #${asset.consecutiveNumber} (${asset.serial}) assigned to ${fullName.trim()}.`,
          `设备 #${asset.consecutiveNumber}（${asset.serial}）已分配给 ${fullName.trim()}。`
        )
      );
      onSuccess?.(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('No se pudo asignar el equipo.', 'Could not assign asset.', '无法分配设备。'));
      setStep('form');
    } finally {
      setSubmitting(false);
    }
  };

  const nowStr = formatNicaraguaDateTime(new Date(), language);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        step === 'confirm'
          ? tr('Confirmar asignación de equipo', 'Confirm asset assignment', '确认设备分配')
          : tr(
              `Asignar equipo #${asset.consecutiveNumber}`,
              `Assign asset #${asset.consecutiveNumber}`,
              `分配设备 #${asset.consecutiveNumber}`
            )
      }
      subtitle={`${asset.serial} · ${asset.brand} ${asset.exactModel}`}
      maxWidth="2xl"
      footer={
        step === 'confirm' ? (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setStep('form')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
            >
              <ArrowLeft className="w-4 h-4" />
              {tr('Volver a editar', 'Back to edit', '返回编辑')}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirmAssign}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting
                ? tr('Asignando...', 'Assigning...', '正在分配...')
                : tr('Confirmar y asignar', 'Confirm & assign', '确认并分配')}
            </button>
          </>
        ) : (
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
              form="quick-assign-form"
              disabled={!isEligible}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-[#2563EB] hover:bg-[#3B82F6] text-white rounded-lg disabled:opacity-50"
            >
              {tr('Revisar resumen', 'Review summary', '核对摘要')}
              <ArrowRight className="w-4 h-4" />
            </button>
          </>
        )
      }
    >
      {/* Asset summary bar */}
      <div className="mb-4 p-3 rounded-xl bg-[#0B1324] border border-[#334155] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#162442] border border-[#334155] flex items-center justify-center shrink-0">
            <Laptop className="w-4 h-4 text-sky-400" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-mono font-bold text-[#F1F5F9]">
              #{asset.consecutiveNumber} · {asset.serial}
            </div>
            <div className="text-xs text-[#94A3B8] truncate">
              {asset.brand} — {asset.exactModel}
            </div>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
            isEligible
              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
          }`}
        >
          {isEligible
            ? tr('DISPONIBLE', 'AVAILABLE', '可用')
            : asset.isLost
            ? tr('PERDIDA', 'LOST', '遗失')
            : asset.isLoaned
            ? tr('EN PRÉSTAMO', 'LOANED', '借出中')
            : asset.primaryStatus}
        </span>
      </div>

      {!isEligible && (
        <div className="mb-4 p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300">
          {tr(
            'Este equipo no cumple las reglas para asignación directa. Solo los equipos en estado DISPONIBLE sin préstamo ni pérdida pueden asignarse.',
            'This asset is not eligible for direct assignment. Only AVAILABLE assets without loans or loss reports can be assigned.',
            '该设备不符合直接分配条件。仅可分配无借用或遗失记录的可用设备。'
          )}
        </div>
      )}

      {step === 'confirm' ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
              <UserCheck className="w-4 h-4" />
              {tr(
                'Verifique los datos antes de confirmar la asignación',
                'Verify the details before confirming assignment',
                '请在确认分配前核对以下信息'
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[#F1F5F9]">
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Colaborador', 'Collaborator', '员工')}</div>
                <div className="font-semibold">{fullName.trim()}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Cédula', 'National ID', '身份证号')}</div>
                <div className="font-mono font-semibold">{normalizeCedula(cedula)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Departamento', 'Department', '部门')}</div>
                <div>{department.trim()}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Cargo', 'Position', '职位')}</div>
                <div>{position.trim() || 'Operador'}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Tipo de asignación', 'Assignment type', '分配类型')}</div>
                <div>{assignmentType}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Fecha / hora (Managua)', 'Date / time (Managua)', '日期 / 时间')}</div>
                <div className="tabular-nums">{nowStr}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Responsable', 'Operator', '经办人')}</div>
                <div>{session?.fullName || 'Operador'} ({session?.role || 'IT'})</div>
              </div>
              <div>
                <div className="text-[11px] text-[#94A3B8]">{tr('Nuevo estado', 'New status', '新状态')}</div>
                <div className="font-semibold text-emerald-300">{tr('ASIGNADO', 'ASSIGNED', '已分配')}</div>
              </div>
            </div>
            {observations.trim() && (
              <div className="pt-2 border-t border-emerald-500/20">
                <div className="text-[11px] text-[#94A3B8]">{tr('Observaciones', 'Observations', '备注')}</div>
                <div className="text-[#F1F5F9]">{observations.trim()}</div>
              </div>
            )}
            <p className="text-[11px] text-[#94A3B8]">
              {tr(
                'Si el colaborador no tiene fotografía o cédula válida en su expediente, el sistema conservará o generará las tareas pendientes en la campanita central.',
                'If the collaborator is missing a photo or valid ID in their dossier, the system will keep or generate the corresponding pending tasks in the bell.',
                '如果员工档案缺少照片或有效证件号，系统将在通知中心保留或自动生成待办任务。'
              )}
            </p>
          </div>
          {error && (
            <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
        </div>
      ) : (
        <form id="quick-assign-form" onSubmit={handleProceedConfirm} className="space-y-4">
          {/* Existing collaborator autocomplete */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#94A3B8]">
              {tr(
                'Buscar colaborador existente (evita duplicados)',
                'Search existing collaborator (prevents duplicates)',
                '搜索现有员工（避免重复建档）'
              )}
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={collabQuery}
                onChange={(e) => setCollabQuery(e.target.value)}
                placeholder={tr(
                  'Buscar por nombre, cédula o departamento...',
                  'Search by name, ID, or department...',
                  '按姓名、身份证号或部门搜索...'
                )}
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
            {matchingCollaborators.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                {matchingCollaborators.map((c) => {
                  const selected = selectedCollabId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectCollaborator(c)}
                      className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                        selected
                          ? 'bg-[#2563EB]/20 border-[#3B82F6] text-[#F1F5F9]'
                          : 'bg-[#0B1324] border-[#334155] text-[#CBD5E1] hover:border-[#3B82F6]/60'
                      }`}
                    >
                      <div className="font-semibold truncate flex items-center gap-1.5">
                        <UserPlus className="w-3 h-3 text-sky-400 shrink-0" />
                        <span className="truncate">{c.fullName}</span>
                      </div>
                      <div className="text-[10px] text-[#94A3B8] font-mono truncate">
                        {c.cedula || tr('Sin cédula', 'No ID', '无证件号')} · {c.department || '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#334155]/60">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                {tr('Nombre completo del colaborador *', 'Collaborator full name *', '员工全名 *')}
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  setSelectedCollabId(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                {tr('Cédula (000-000000-0000A) *', 'National ID (000-000000-0000A) *', '身份证号 (000-000000-0000A) *')}
              </label>
              <input
                type="text"
                required
                value={cedula}
                onChange={(e) => setCedula(e.target.value.toUpperCase())}
                placeholder="001-010190-0001A"
                className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm font-mono text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                {tr('Departamento *', 'Department *', '部门 *')}
              </label>
              <input
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={tr('Operaciones, Ventas, IT...', 'Operations, Sales, IT...', '运营、销售、IT...')}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                {tr('Cargo', 'Position', '职位')}
              </label>
              <input
                type="text"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                {tr('Tipo de asignación', 'Assignment type', '分配类型')}
              </label>
              <select
                value={assignmentType}
                onChange={(e) => setAssignmentType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              >
                {ASSIGNMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                {tr('Observaciones', 'Observations', '备注')}
              </label>
              <textarea
                rows={2}
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                placeholder={tr(
                  'Accesorios entregados, estado físico u observaciones...',
                  'Delivered accessories, condition, or notes...',
                  '随附配件、外观状态或其他说明...'
                )}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1324] border border-[#334155] text-sm text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8] bg-[#0B1324]/70 border border-[#334155] rounded-lg px-3 py-2">
            <span>{tr('Fecha/hora:', 'Date/time:', '日期/时间:')} <strong className="text-[#F1F5F9] tabular-nums">{nowStr}</strong></span>
            <span>{tr('Operador:', 'Operator:', '操作员:')} <strong className="text-[#F1F5F9]">{session?.fullName || 'Operador'}</strong></span>
          </div>

          {error && (
            <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/40 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
