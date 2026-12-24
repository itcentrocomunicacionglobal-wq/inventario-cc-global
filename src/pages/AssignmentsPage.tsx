import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, Download, FileCheck2, FileText, Search, Signature, UserMinus, UserPlus, Undo2 } from 'lucide-react';
import type { CollaboratorRecord, LaptopAsset } from '../types';
import {
  assignLaptop,
  listCollaborators,
  quickEquipmentChange,
  registerCollaboratorSeparation,
  releaseLaptop,
} from '../services/assignmentService';
import { logGeneratedDocument } from '../services/leaderAndDocService';
import { exportInventoryToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime, getNicaraguaISODate } from '../services/clockService';
import { isValidCedula, normalizeCedula, normalizeText } from '../services/validationService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

type TabKey = 'DISPONIBLES' | 'ASIGNADOS' | 'BAJAS';

export default function AssignmentsPage() {
  const { activeAssets, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [lastDocumentLink, setLastDocumentLink] = useState<{
    label: string;
    code: string;
    url: string;
  } | null>(null);

  const canManage = hasRole(['SUPER_ADMIN', 'IT']);
  const canRelease = hasRole(['SUPER_ADMIN', 'IT', 'RRHH']);

  const [tab, setTab] = useState<TabKey>('ASIGNADOS');
  const [query, setQuery] = useState('');
  const [collaborators, setCollaborators] = useState<CollaboratorRecord[]>([]);

  // Assign modal
  const [assignTarget, setAssignTarget] = useState<LaptopAsset | null>(null);
  const [assignForm, setAssignForm] = useState({
    fullName: '',
    cedula: '',
    department: '',
    position: 'Operador',
    assignmentType: 'Nueva asignación',
    reason: '',
  });

  // Release modal
  const [releaseTarget, setReleaseTarget] = useState<LaptopAsset | null>(null);
  const [releaseForm, setReleaseForm] = useState({
    reason: 'Renuncia',
    physicalCondition: 'Bueno / Funcional',
    observations: '',
    receivedConfirmed: false,
  });

  // Quick Swap modal
  const [swapTarget, setSwapTarget] = useState<LaptopAsset | null>(null);
  const [swapStep, setSwapStep] = useState<'form' | 'confirm'>('form');
  const [swapForm, setSwapForm] = useState({
    newAssetId: '',
    reason: 'Falla técnica',
    oldPhysicalCondition: 'Bueno / Funcional',
    oldGoesToMaintenance: false,
    observations: '',
  });
  const [exporting, setExporting] = useState(false);

  // Separation form
  const [sepForm, setSepForm] = useState({
    collaboratorName: '',
    cedula: '',
    department: '',
    type: 'RENUNCIA' as 'BAJA' | 'RENUNCIA',
    effectiveDate: getNicaraguaISODate(),
    reason: '',
    observations: '',
  });

  const [submitting, setSubmitting] = useState(false);

  const loadCollabs = async () => {
    try {
      setCollaborators(await listCollaborators());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadCollabs();
  }, []);

  // Support deep links ?swap=<id>, ?release=<id>, and ?assign=<id>
  useEffect(() => {
    const swapId = searchParams.get('swap');
    const releaseId = searchParams.get('release');
    const assignId = searchParams.get('assign');
    if (swapId) {
      const found = activeAssets.find((a) => a.id === swapId && a.primaryStatus === 'ASIGNADO');
      if (found) {
        setTab('ASIGNADOS');
        setSwapStep('form');
        setSwapTarget(found);
        setSearchParams({}, { replace: true });
      }
    } else if (releaseId) {
      const found = activeAssets.find((a) => a.id === releaseId && a.primaryStatus === 'ASIGNADO');
      if (found) {
        setTab('ASIGNADOS');
        setReleaseTarget(found);
        setSearchParams({}, { replace: true });
      }
    } else if (assignId) {
      const found = activeAssets.find(
        (a) => a.id === assignId && a.primaryStatus === 'DISPONIBLE' && !a.isLoaned && !a.isLost
      );
      if (found) {
        setTab('DISPONIBLES');
        setAssignTarget(found);
        setSearchParams({}, { replace: true });
      }
    }
  }, [activeAssets, searchParams, setSearchParams]);

  const availableLaptops = useMemo(
    () =>
      activeAssets.filter(
        (a) => a.primaryStatus === 'DISPONIBLE' && !a.isLoaned && !a.isLost
      ),
    [activeAssets]
  );

  const assignedLaptops = useMemo(
    () => activeAssets.filter((a) => a.primaryStatus === 'ASIGNADO' && a.assignedUser),
    [activeAssets]
  );

  const nq = normalizeText(query);

  const filteredAvailable = useMemo(
    () =>
      availableLaptops.filter(
        (a) =>
          !nq ||
          normalizeText(`${a.consecutiveNumber} ${a.serial} ${a.brand} ${a.exactModel}`).includes(nq)
      ),
    [availableLaptops, nq]
  );

  const filteredAssigned = useMemo(
    () =>
      assignedLaptops.filter(
        (a) =>
          !nq ||
          normalizeText(
            `${a.consecutiveNumber} ${a.serial} ${a.brand} ${a.exactModel} ${a.assignedUser?.fullName} ${a.assignedUser?.cedula} ${a.assignedUser?.department}`
          ).includes(nq)
      ),
    [assignedLaptops, nq]
  );

  const separatedCollaborators = useMemo(
    () => collaborators.filter((c) => c.employmentStatus !== 'ACTIVO'),
    [collaborators]
  );

  const handleAssignSubmit = async () => {
    if (!assignTarget) return;
    const assignedSnapshot = { ...assignForm };
    setSubmitting(true);
    try {
      await assignLaptop({ assetId: assignTarget.id, ...assignForm });
      const docRec = await logGeneratedDocument({
        type: 'ACTA_ENTREGA',
        assetId: assignTarget.id,
        assetSerial: assignTarget.serial,
        assetConsecutive: assignTarget.consecutiveNumber,
        collaboratorName: assignedSnapshot.fullName,
        collaboratorCedula: assignedSnapshot.cedula,
        notes: assignedSnapshot.reason || assignedSnapshot.assignmentType,
      });
      const urlParams = new URLSearchParams({
        tipo: 'ACTA_ENTREGA',
        asset: assignTarget.id,
        name: assignedSnapshot.fullName,
        cedula: assignedSnapshot.cedula,
        dept: assignedSnapshot.department,
        position: assignedSnapshot.position,
        obs: assignedSnapshot.reason || assignedSnapshot.assignmentType,
      });
      setLastDocumentLink({
        label: tr('Imprimir Acta de Entrega', 'Print Handover Report', '打印交接单'),
        code: docRec.documentCode,
        url: `/documentos?${urlParams.toString()}`,
      });
      await refreshAll();
      await loadCollabs();
      toast.success(
        tr(
          `Equipo ${assignTarget.consecutiveNumber} asignado. Acta ${docRec.documentCode} registrada.`,
          `Equipment ${assignTarget.consecutiveNumber} assigned. Report ${docRec.documentCode} recorded.`,
          `设备 ${assignTarget.consecutiveNumber} 已分配，单据 ${docRec.documentCode} 已登记。`
        )
      );
      setAssignTarget(null);
      setAssignForm({
        fullName: '',
        cedula: '',
        department: '',
        position: 'Operador',
        assignmentType: 'Nueva asignación',
        reason: '',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo completar la asignación.', 'Could not complete assignment.', '无法完成分配。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReleaseSubmit = async () => {
    if (!releaseTarget) return;
    const prevUser = releaseTarget.assignedUser;
    const releaseSnapshot = { ...releaseForm };
    setSubmitting(true);
    try {
      await releaseLaptop({ assetId: releaseTarget.id, ...releaseForm });
      const docRec = await logGeneratedDocument({
        type: 'ACTA_DEVOLUCION',
        assetId: releaseTarget.id,
        assetSerial: releaseTarget.serial,
        assetConsecutive: releaseTarget.consecutiveNumber,
        collaboratorName: prevUser?.fullName || '',
        collaboratorCedula: prevUser?.cedula || '',
        notes: `${releaseSnapshot.reason} · ${releaseSnapshot.physicalCondition}${releaseSnapshot.observations ? ` · ${releaseSnapshot.observations}` : ''}`,
      });
      const urlParams = new URLSearchParams({
        tipo: 'ACTA_DEVOLUCION',
        asset: releaseTarget.id,
        name: prevUser?.fullName || '',
        cedula: prevUser?.cedula || '',
        dept: prevUser?.department || '',
        position: prevUser?.position || '',
        cond: releaseSnapshot.physicalCondition,
        obs: `${releaseSnapshot.reason}${releaseSnapshot.observations ? ` — ${releaseSnapshot.observations}` : ''}`,
      });
      setLastDocumentLink({
        label: tr('Imprimir Acta de Devolución', 'Print Return Report', '打印归还单'),
        code: docRec.documentCode,
        url: `/documentos?${urlParams.toString()}`,
      });
      await refreshAll();
      toast.success(
        tr(
          `Equipo ${releaseTarget.consecutiveNumber} liberado. Acta ${docRec.documentCode} registrada.`,
          `Equipment ${releaseTarget.consecutiveNumber} released. Report ${docRec.documentCode} recorded.`,
          `设备 ${releaseTarget.consecutiveNumber} 已释放，单据 ${docRec.documentCode} 已登记。`
        )
      );
      setReleaseTarget(null);
      setReleaseForm({
        reason: 'Renuncia',
        physicalCondition: 'Bueno / Funcional',
        observations: '',
        receivedConfirmed: false,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo liberar el equipo.', 'Could not release equipment.', '无法释放设备。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwapSubmit = async () => {
    if (!swapTarget || !swapForm.newAssetId) {
      toast.error(tr('Seleccione el equipo de reemplazo disponible.', 'Select an available replacement laptop.', '请选择可用的替换设备。'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await quickEquipmentChange({ oldAssetId: swapTarget.id, ...swapForm });
      await refreshAll();
      toast.success(
        tr(
          `Cambio rápido completado: ${res.oldAsset.consecutiveNumber} → ${res.newAsset.consecutiveNumber}.`,
          `Quick swap completed: ${res.oldAsset.consecutiveNumber} → ${res.newAsset.consecutiveNumber}.`,
          `快速更换已完成：${res.oldAsset.consecutiveNumber} → ${res.newAsset.consecutiveNumber}。`
        )
      );
      setSwapTarget(null);
      setSwapStep('form');
      setSwapForm({
        newAssetId: '',
        reason: 'Falla técnica',
        oldPhysicalCondition: 'Bueno / Funcional',
        oldGoesToMaintenance: false,
        observations: '',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error en cambio rápido.', 'Quick swap error.', '快速更换失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportAssignments = async () => {
    const list = tab === 'DISPONIBLES' ? filteredAvailable : filteredAssigned;
    if (list.length === 0) return;
    setExporting(true);
    try {
      const label = tab === 'DISPONIBLES' ? 'Asignaciones_Disponibles' : 'Asignaciones_Activas';
      const file = await exportInventoryToExcel(list, label, language);
      toast.success(tr(`Excel generado: ${file} (${list.length} registros).`, `Excel generated: ${file} (${list.length} rows).`, `已生成 Excel：${file}（${list.length} 条）。`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo exportar Excel.', 'Could not export Excel.', '无法导出 Excel。'));
    } finally {
      setExporting(false);
    }
  };

  const handleSeparationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sepForm.collaboratorName.trim() || !sepForm.reason.trim()) {
      toast.error(tr('Complete nombre del colaborador y motivo.', 'Enter employee name and reason.', '请填写员工姓名和原因。'));
      return;
    }
    setSubmitting(true);
    try {
      await registerCollaboratorSeparation(sepForm);
      await refreshAll();
      await loadCollabs();
      toast.success(
        tr(
          `${sepForm.type} registrada para ${sepForm.collaboratorName}.`,
          `${sepForm.type} registered for ${sepForm.collaboratorName}.`,
          `已为 ${sepForm.collaboratorName} 登记离职记录。`
        )
      );
      setSepForm({
        collaboratorName: '',
        cedula: '',
        department: '',
        type: 'RENUNCIA',
        effectiveDate: getNicaraguaISODate(),
        reason: '',
        observations: '',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo registrar la baja.', 'Could not register separation.', '无法登记离职。'));
    } finally {
      setSubmitting(false);
    }
  };

  const cedulaFormatted = normalizeCedula(assignForm.cedula);
  const cedulaOk = !assignForm.cedula || isValidCedula(cedulaFormatted);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Asignaciones y Movimientos', 'Assignments & Movements', '分配与调拨')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Asignación formal con validación de cédula (000-000000-0000A), cambio rápido atómico, liberación y generación directa de actas.',
              'Formal assignment with ID validation (000-000000-0000A), atomic quick swap, release, and direct report generation.',
              '支持证件格式校验（000-000000-0000A）的正式分配、快速更换、归还释放及单据直出。'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab !== 'BAJAS' && (
            <button
              type="button"
              disabled={exporting || (tab === 'DISPONIBLES' ? filteredAvailable.length === 0 : filteredAssigned.length === 0)}
              onClick={handleExportAssignments}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {t.common.exportExcel}
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/documentos?tipo=HOJA_CONTROL_FIRMAS')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors whitespace-nowrap"
        >
          <Signature className="w-4 h-4 text-[#3B82F6]" />
          {tr('Hoja de control de firmas', 'Signature control sheet', '签字控制表')}
        </button>
        </div>
      </div>

      {lastDocumentLink && (
        <div className="rounded-xl bg-[#111C33] border border-[#3B82F6]/50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[#F1F5F9]">
            <FileCheck2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {tr('Documento registrado en la hoja de firmas:', 'Document logged in signature sheet:', '单据已记录至签字控制表：')}{' '}
              <strong className="font-mono text-sky-400">{lastDocumentLink.code}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(lastDocumentLink.url)}
              className="px-3 py-1.5 font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
            >
              {lastDocumentLink.label}
            </button>
            <button
              type="button"
              onClick={() => setLastDocumentLink(null)}
              className="px-2 py-1.5 text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              {tr('Ocultar', 'Dismiss', '隐藏')}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#334155] pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('ASIGNADOS')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'ASIGNADOS'
                ? 'bg-[#2563EB] text-[#F1F5F9]'
                : 'bg-[#111C33] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
            }`}
          >
            {tr('Asignados', 'Assigned', '已分配')} ({assignedLaptops.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('DISPONIBLES')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'DISPONIBLES'
                ? 'bg-[#2563EB] text-[#F1F5F9]'
                : 'bg-[#111C33] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
            }`}
          >
            {tr('Disponibles para asignar', 'Available to assign', '待分配可用')} ({availableLaptops.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('BAJAS')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'BAJAS'
                ? 'bg-[#2563EB] text-[#F1F5F9]'
                : 'bg-[#111C33] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
            }`}
          >
            {tr('Bajas y Renuncias', 'Separations & Resignations', '离职与停用')} ({separatedCollaborators.length})
          </button>
        </div>

        {tab !== 'BAJAS' && (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('Buscar serial, colaborador, depto...', 'Search serial, employee, dept...', '搜索序列号、员工、部门...')}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-9 pr-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Assigned Tab */}
      {tab === 'ASIGNADOS' && (
        filteredAssigned.length === 0 ? (
          <EmptyState
            title={tr('Sin equipos asignados', 'No assigned equipment', '暂无已分配设备')}
            description={tr('No hay laptops asignadas que coincidan con la búsqueda actual.', 'No assigned laptops match the current search.', '没有符合当前搜索条件的已分配设备。')}
          />
        ) : (
          <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                  <tr>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.model}</th>
                    <th className="py-3 px-4 font-medium">{tr('Colaborador', 'Employee', '员工')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Cédula', 'ID number', '证件号')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Departamento', 'Department', '部门')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Fecha asignación', 'Assigned date', '分配时间')}</th>
                    <th className="py-3 px-4 font-medium text-right">{tr('Acciones', 'Actions', '操作')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334155]/60">
                  {filteredAssigned.slice(0, 100).map((a) => (
                    <tr key={a.id} className="hover:bg-[#162442]/50">
                      <td className="py-2.5 px-4 font-mono font-bold text-[#F1F5F9]">{a.consecutiveNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{a.serial}</td>
                      <td className="py-2.5 px-4 text-[#F1F5F9] max-w-[200px] truncate" title={a.exactModel}>
                        {a.brand} {a.exactModel}
                      </td>
                      <td className="py-2.5 px-4 text-[#F1F5F9] font-medium">{a.assignedUser?.fullName}</td>
                      <td className="py-2.5 px-4 font-mono text-[#94A3B8]">{a.assignedUser?.cedula || '—'}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8]">{a.assignedUser?.department || '—'}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums">
                        {a.assignedUser?.assignedAt ? formatNicaraguaDateTime(a.assignedUser.assignedAt, language) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/documentos?tipo=ACTA_ENTREGA&asset=${a.id}`)}
                          title={tr('Acta de entrega', 'Handover report', '交接单')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {tr('Acta', 'Report', '单据')}
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setSwapTarget(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-sky-400 border border-[#334155] rounded-lg"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            {tr('Cambio rápido', 'Quick swap', '快速更换')}
                          </button>
                        )}
                        {canRelease && (
                          <button
                            type="button"
                            onClick={() => setReleaseTarget(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-amber-300 border border-[#334155] rounded-lg"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            {tr('Liberar', 'Release', '释放')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredAssigned.length > 100 && (
              <p className="text-xs text-[#94A3B8] px-4 py-2.5 border-t border-[#334155]">
                {tr(
                  `Mostrando 100 de ${filteredAssigned.length} equipos asignados. Refine con el buscador.`,
                  `Showing 100 of ${filteredAssigned.length} assigned items. Refine with search.`,
                  `当前显示 100 / ${filteredAssigned.length} 台已分配设备，请使用搜索缩小范围。`
                )}
              </p>
            )}
          </div>
        )
      )}

      {/* Available Tab */}
      {tab === 'DISPONIBLES' && (
        filteredAvailable.length === 0 ? (
          <EmptyState
            title={tr('Sin equipos disponibles', 'No available equipment', '暂无可用设备')}
            description={tr('No hay laptops en estado DISPONIBLE sin préstamo ni pérdida activa.', 'No laptops are currently available without an active loan or loss.', '当前没有未借出且未遗失的可用设备。')}
          />
        ) : (
          <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                  <tr>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                    <th className="py-3 px-4 font-medium">{tr('Marca / Modelo', 'Brand / Model', '品牌 / 型号')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Ubicación', 'Location', '位置')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Comentario', 'Comment', '备注')}</th>
                    <th className="py-3 px-4 font-medium text-right">{tr('Acción', 'Action', '操作')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334155]/60">
                  {filteredAvailable.map((a) => (
                    <tr key={a.id} className="hover:bg-[#162442]/50">
                      <td className="py-2.5 px-4 font-mono font-bold text-[#F1F5F9]">{a.consecutiveNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{a.serial}</td>
                      <td className="py-2.5 px-4 text-[#F1F5F9]">{a.brand} {a.exactModel}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8]">{a.location || tr('Bodega IT', 'IT Storage', 'IT 仓库')}</td>
                      <td className="py-2.5 px-4 text-[#94A3B8] max-w-[200px] truncate">{a.roujiComment || '—'}</td>
                      <td className="py-2.5 px-4 text-right">
                        {canManage ? (
                          <button
                            type="button"
                            onClick={() => setAssignTarget(a)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            {tr('Asignar', 'Assign', '分配')}
                          </button>
                        ) : (
                          <span className="text-[#64748B]">{tr('Solo lectura', 'Read only', '只读')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Bajas y Renuncias Tab */}
      {tab === 'BAJAS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSeparationSubmit} className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <UserMinus className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-[#F1F5F9]">{tr('Registrar Baja o Renuncia', 'Register Separation / Resignation', '登记离职或停用')}</h2>
            </div>
            <p className="text-xs text-[#94A3B8]">
              {tr(
                'El sistema bloquea automáticamente la baja si el colaborador aún mantiene equipos asignados. Libere primero cada laptop.',
                'The system automatically blocks separation if the employee still has assigned equipment. Release each laptop first.',
                '如果员工名下仍有已分配设备，系统将自动阻止办理离职，请先归还并释放设备。'
              )}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Nombre completo *', 'Full name *', '姓名 *')}</label>
                <input
                  required
                  value={sepForm.collaboratorName}
                  onChange={(e) => setSepForm({ ...sepForm, collaboratorName: e.target.value })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Cédula', 'ID number', '证件号')}</label>
                <input
                  value={sepForm.cedula}
                  onChange={(e) => setSepForm({ ...sepForm, cedula: e.target.value })}
                  placeholder="000-000000-0000A"
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs font-mono text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Departamento', 'Department', '部门')}</label>
                <input
                  value={sepForm.department}
                  onChange={(e) => setSepForm({ ...sepForm, department: e.target.value })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Tipo *', 'Type *', '类型 *')}</label>
                <select
                  value={sepForm.type}
                  onChange={(e) => setSepForm({ ...sepForm, type: e.target.value as 'BAJA' | 'RENUNCIA' })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
                >
                  <option value="RENUNCIA">{tr('Renuncia', 'Resignation', '辞职')}</option>
                  <option value="BAJA">{tr('Baja', 'Separation', '离职/辞退')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Fecha efectiva *', 'Effective date *', '生效日期 *')}</label>
                <input
                  type="date"
                  required
                  value={sepForm.effectiveDate}
                  onChange={(e) => setSepForm({ ...sepForm, effectiveDate: e.target.value })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo *', 'Reason *', '原因 *')}</label>
                <input
                  required
                  value={sepForm.reason}
                  onChange={(e) => setSepForm({ ...sepForm, reason: e.target.value })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Observations', '备注')}</label>
                <textarea
                  rows={2}
                  value={sepForm.observations}
                  onChange={(e) => setSepForm({ ...sepForm, observations: e.target.value })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting || !canRelease}
              className="w-full px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Validando...', 'Validating...', '校验中...') : tr('Registrar baja / renuncia', 'Register separation', '登记离职')}
            </button>
          </form>

          <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">{tr('Historial de Bajas y Renuncias', 'Separation History', '离职历史记录')}</h2>
            {separatedCollaborators.length === 0 ? (
              <EmptyState
                title={tr('Sin registros', 'No records', '暂无记录')}
                description={tr('Aún no se han registrado bajas o renuncias de colaboradores.', 'No employee separations have been registered yet.', '暂无员工离职记录。')}
              />
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto">
                {separatedCollaborators.map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-lg bg-[#0B1324] border border-[#334155] flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#F1F5F9]">{c.fullName}</div>
                      <div className="text-xs text-[#94A3B8] mt-0.5 font-mono">
                        {c.cedula || tr('Sin cédula', 'No ID', '无证件号')} · {c.department || '—'}
                      </div>
                      <div className="text-xs text-[#94A3B8] mt-1">
                        {tr('Motivo', 'Reason', '原因')}: {c.separationReason || '—'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-semibold text-amber-400">
                        {c.employmentStatus === 'RENUNCIA' ? tr('Renuncia', 'Resignation', '辞职') : tr('Baja', 'Separation', '离职')}
                      </span>
                      <div className="text-[11px] text-[#64748B] font-mono mt-0.5">
                        {c.separationDate || '—'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Assign Modal */}
      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={`${tr('Asignar Equipo', 'Assign Equipment', '分配设备')} ${assignTarget?.consecutiveNumber || ''} (${assignTarget?.serial || ''})`}
        subtitle={`${assignTarget?.brand || ''} ${assignTarget?.exactModel || ''}`}
        maxWidth="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssignTarget(null)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting || !cedulaOk}
              onClick={handleAssignSubmit}
              className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Asignando...', 'Assigning...', '分配中...') : tr('Confirmar asignación', 'Confirm assignment', '确认分配')}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Nombre completo del colaborador *', 'Employee full name *', '员工全名 *')}</label>
            <input
              value={assignForm.fullName}
              onChange={(e) => setAssignForm({ ...assignForm, fullName: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Cédula (000-000000-0000A) *', 'ID number (000-000000-0000A) *', '证件号 (000-000000-0000A) *')}</label>
            <input
              value={assignForm.cedula}
              onChange={(e) => setAssignForm({ ...assignForm, cedula: e.target.value.toUpperCase() })}
              placeholder="001-010190-0001A"
              className={`w-full rounded-lg bg-[#0B1324] border px-3 py-2 text-sm font-mono text-[#F1F5F9] ${
                cedulaOk ? 'border-[#334155]' : 'border-rose-500'
              }`}
            />
            {!cedulaOk && (
              <p className="text-[11px] text-rose-400 mt-1">
                {tr('Formato inválido. Use 000-000000-0000A.', 'Invalid format. Use 000-000000-0000A.', '格式无效，请使用 000-000000-0000A。')}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Departamento *', 'Department *', '部门 *')}</label>
            <input
              value={assignForm.department}
              onChange={(e) => setAssignForm({ ...assignForm, department: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Cargo', 'Position', '职位')}</label>
            <input
              value={assignForm.position}
              onChange={(e) => setAssignForm({ ...assignForm, position: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Tipo de asignación', 'Assignment type', '分配类型')}</label>
            <select
              value={assignForm.assignmentType}
              onChange={(e) => setAssignForm({ ...assignForm, assignmentType: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              <option value="Nueva asignación">{tr('Nueva asignación', 'New assignment', '新增分配')}</option>
              <option value="Reasignación">{tr('Reasignación', 'Reassignment', '重新分配')}</option>
              <option value="Sustitución">{tr('Sustitución', 'Replacement', '替换设备')}</option>
              <option value="Asignación a líder">{tr('Asignación a líder', 'Leader assignment', '主管分配')}</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo / Observaciones', 'Reason / Observations', '原因 / 备注')}</label>
            <textarea
              rows={2}
              value={assignForm.reason}
              onChange={(e) => setAssignForm({ ...assignForm, reason: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
        </div>
      </Modal>

      {/* Release Modal */}
      <Modal
        open={Boolean(releaseTarget)}
        onClose={() => setReleaseTarget(null)}
        title={`${tr('Liberar Equipo', 'Release Equipment', '释放设备')} ${releaseTarget?.consecutiveNumber || ''}`}
        subtitle={`${tr('Actualmente asignado a', 'Currently assigned to', '当前使用人：')} ${releaseTarget?.assignedUser?.fullName || ''}`}
        maxWidth="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReleaseTarget(null)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting || !releaseForm.receivedConfirmed}
              onClick={handleReleaseSubmit}
              className="px-4 py-2 text-sm font-medium bg-amber-600 hover:bg-amber-500 text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {tr('Confirmar liberación', 'Confirm release', '确认释放')}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo de liberación *', 'Release reason *', '释放原因 *')}</label>
            <select
              value={releaseForm.reason}
              onChange={(e) => setReleaseForm({ ...releaseForm, reason: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              <option value="Renuncia">{tr('Renuncia', 'Resignation', '辞职')}</option>
              <option value="Baja administrativa">{tr('Baja administrativa', 'Administrative separation', '行政离职')}</option>
              <option value="Cambio de equipo">{tr('Cambio de equipo', 'Equipment change', '更换设备')}</option>
              <option value="Fin de asignación">{tr('Fin de asignación', 'End of assignment', '分配结束')}</option>
              <option value="Devolución temporal">{tr('Devolución temporal', 'Temporary return', '临时归还')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Estado físico recibido *', 'Condition upon return *', '回收时外观状态 *')}</label>
            <input
              value={releaseForm.physicalCondition}
              onChange={(e) => setReleaseForm({ ...releaseForm, physicalCondition: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Observations', '备注')}</label>
            <textarea
              rows={2}
              value={releaseForm.observations}
              onChange={(e) => setReleaseForm({ ...releaseForm, observations: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <label className="flex items-start gap-2.5 text-xs text-[#F1F5F9] cursor-pointer">
            <input
              type="checkbox"
              checked={releaseForm.receivedConfirmed}
              onChange={(e) => setReleaseForm({ ...releaseForm, receivedConfirmed: e.target.checked })}
              className="mt-0.5 accent-[#2563EB]"
            />
            {tr(
              'Confirmo la recepción física del equipo y sus accesorios; el equipo pasará a DISPONIBLE y conservará su historial.',
              'I confirm physical receipt of the equipment and accessories; it will move to Available and keep its history.',
              '我确认已收到设备及配件实物；设备将恢复为可用并保留完整历史记录。'
            )}
          </label>
        </div>
      </Modal>

      {/* Quick Swap Modal */}
      <Modal
        open={Boolean(swapTarget)}
        onClose={() => {
          setSwapTarget(null);
          setSwapStep('form');
        }}
        title={
          swapStep === 'confirm'
            ? tr('Confirmar cambio rápido de equipo', 'Confirm quick equipment swap', '确认快速更换设备')
            : `${tr('Cambio rápido', 'Quick swap', '快速更换')} — ${swapTarget?.assignedUser?.fullName || ''}`
        }
        subtitle={`${tr('Equipo actual:', 'Current equipment:', '当前设备：')} #${swapTarget?.consecutiveNumber || ''} (${swapTarget?.serial || ''})`}
        maxWidth="lg"
        footer={
          swapStep === 'confirm' ? (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSwapStep('form')}
                className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
              >
                {tr('Volver', 'Back', '返回')}
              </button>
              <button
                type="button"
                disabled={submitting || !swapForm.newAssetId}
                onClick={handleSwapSubmit}
                className="px-4 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg disabled:opacity-50"
              >
                {submitting ? tr('Procesando...', 'Processing...', '处理中...') : tr('Confirmar y ejecutar cambio', 'Confirm & execute swap', '确认并执行更换')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setSwapTarget(null);
                  setSwapStep('form');
                }}
                className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={!swapForm.newAssetId || !swapForm.reason.trim()}
                onClick={() => setSwapStep('confirm')}
                className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
              >
                {tr('Revisar resumen', 'Review summary', '核对摘要')}
              </button>
            </>
          )
        }
      >
        {swapStep === 'confirm' ? (
          (() => {
            const replacement = availableLaptops.find((a) => a.id === swapForm.newAssetId);
            return (
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-blue-500/40 bg-blue-950/20 p-4 space-y-3">
                  <div className="font-semibold text-sm text-sky-300">
                    {tr('Resumen del cambio atómico', 'Atomic swap summary', '快速更换摘要')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[#F1F5F9]">
                    <div className="p-2.5 rounded-lg bg-[#0B1324] border border-[#334155]">
                      <div className="text-[10px] text-[#94A3B8] uppercase">{tr('Equipo saliente', 'Outgoing device', '换下设备')}</div>
                      <div className="font-mono font-semibold mt-0.5">#{swapTarget?.consecutiveNumber} · {swapTarget?.serial}</div>
                      <div className="text-[11px] mt-1 text-amber-300">
                        → {swapForm.oldGoesToMaintenance
                          ? tr('MANTENIMIENTO INTERIOR', 'INTERNAL MAINTENANCE', '内部维修')
                          : tr('DISPONIBLE', 'AVAILABLE', '可用')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0B1324] border border-[#334155]">
                      <div className="text-[10px] text-[#94A3B8] uppercase">{tr('Equipo entrante', 'Incoming device', '换上设备')}</div>
                      <div className="font-mono font-semibold mt-0.5">#{replacement?.consecutiveNumber} · {replacement?.serial}</div>
                      <div className="text-[11px] mt-1 text-emerald-300">
                        → {tr('ASIGNADO', 'ASSIGNED', '已分配')} ({swapTarget?.assignedUser?.fullName})
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#CBD5E1] pt-1">
                    <div><strong>{tr('Motivo:', 'Reason:', '原因:')}</strong> {swapForm.reason}</div>
                    <div><strong>{tr('Condición saliente:', 'Outgoing condition:', '换下状态:')}</strong> {swapForm.oldPhysicalCondition}</div>
                  </div>
                  {swapForm.observations && (
                    <div className="text-[#CBD5E1]"><strong>{tr('Observaciones:', 'Observations:', '备注:')}</strong> {swapForm.observations}</div>
                  )}
                  <p className="text-[11px] text-[#94A3B8]">
                    {tr(
                      'Ambos equipos conservarán su historial completo vinculados mediante el mismo identificador de operación.',
                      'Both devices keep their full audit history linked by the same operation ID.',
                      '两台设备均保留完整历史记录，并通过同一操作编号关联。'
                    )}
                  </p>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Equipo de reemplazo disponible *', 'Available replacement laptop *', '可用替换设备 *')}</label>
              <select
                value={swapForm.newAssetId}
                onChange={(e) => setSwapForm({ ...swapForm, newAssetId: e.target.value })}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              >
                <option value="">{tr('— Seleccione laptop disponible —', '— Select available laptop —', '— 请选择可用笔记本 —')}</option>
                {availableLaptops.filter((a) => a.id !== swapTarget?.id).map((a) => (
                  <option key={a.id} value={a.id}>
                    #{a.consecutiveNumber} · {a.serial} · {a.brand} {a.exactModel}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo del cambio *', 'Swap reason *', '更换原因 *')}</label>
                <input
                  value={swapForm.reason}
                  onChange={(e) => setSwapForm({ ...swapForm, reason: e.target.value })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">{tr('Estado físico equipo saliente', 'Outgoing device condition', '换下设备外观状态')}</label>
                <input
                  value={swapForm.oldPhysicalCondition}
                  onChange={(e) => setSwapForm({ ...swapForm, oldPhysicalCondition: e.target.value })}
                  className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#F1F5F9] cursor-pointer">
              <input
                type="checkbox"
                checked={swapForm.oldGoesToMaintenance}
                onChange={(e) => setSwapForm({ ...swapForm, oldGoesToMaintenance: e.target.checked })}
                className="accent-amber-500"
              />
              {tr(
                'Enviar equipo saliente a mantenimiento interior (si no se marca, vuelve a DISPONIBLE)',
                'Send outgoing device to internal maintenance (otherwise it returns to AVAILABLE)',
                '将换下设备转入内部维修（未勾选则返回“可用”）'
              )}
            </label>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Observations', '备注')}</label>
              <textarea
                rows={2}
                value={swapForm.observations}
                onChange={(e) => setSwapForm({ ...swapForm, observations: e.target.value })}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
