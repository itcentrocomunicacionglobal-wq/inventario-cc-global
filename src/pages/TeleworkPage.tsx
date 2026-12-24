import { useEffect, useMemo, useRef, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Crown,
  Download,
  Edit3,
  Home,
  Laptop,
  Plus,
  PowerOff,
  Printer,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { Language, LaptopAsset, TeleworkAuthorizationType } from '../types';
import type { TeleworkHistoryRecord } from '../types/extended';
import {
  activateOrRenewTelework,
  autoExpireOverdueTeleworks,
  deactivateTelework,
  getTeleworkAlertStatus,
  listTeleworkHistory,
} from '../services/teleworkService';
import { exportTeleworkToExcel } from '../services/excelExportService';
import {
  formatNicaraguaDate,
  formatNicaraguaDateTime,
  getCurrentManaguaDateTimeLocal,
  getMinutesUntilManagua,
  toManaguaDateTimeLocal,
} from '../services/clockService';
import { isValidCedula } from '../services/validationService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

function formatTeleworkBoundary(value: string | undefined, language: Language): string {
  if (!value) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return formatNicaraguaDate(value.trim(), language);
  }
  return formatNicaraguaDateTime(value, language);
}

type HistoryFilter = 'TODOS' | 'ESTANDAR' | 'LIDER';

export default function TeleworkPage() {
  const { activeAssets, refreshAll } = useInventory();
  const { session, hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const canManage = hasRole(['SUPER_ADMIN', 'RRHH']);

  const actionLabel = (action: string) => {
    switch (action) {
      case 'ACTIVACION': return tr('Activación', 'Activation', '启用');
      case 'RENOVACION': return tr('Renovación', 'Renewal', '续期');
      case 'MODIFICACION': return tr('Modificación', 'Modification', '修改');
      case 'DESACTIVACION': return tr('Finalización', 'Deactivation', '终止');
      case 'EXPIRACION_AUTOMATICA': return tr('Expiración automática', 'Auto-expiration', '自动到期');
      default: return action;
    }
  };

  const [tab, setTab] = useState<'ACTIVOS' | 'HISTORIAL'>('ACTIVOS');
  const [activeFilter, setActiveFilter] = useState<HistoryFilter>('TODOS');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('TODOS');
  const [history, setHistory] = useState<TeleworkHistoryRecord[]>([]);
  const [now, setNow] = useState<Date>(() => new Date());

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [formAction, setFormAction] = useState<'ACTIVACION' | 'RENOVACION' | 'MODIFICACION'>('ACTIVACION');
  const [formType, setFormType] = useState<TeleworkAuthorizationType>('ESTANDAR');
  const [deactivateTarget, setDeactivateTarget] = useState<LaptopAsset | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const [form, setForm] = useState({
    assetId: '',
    startDate: getCurrentManaguaDateTimeLocal(),
    endDate: '',
    isIndefinite: false,
    outsideRouji: false,
    extFullName: '',
    extCedula: '',
    extDepartment: '',
    extPosition: '',
    authorizationReference: '',
    observations: '',
  });

  const [deactForm, setDeactForm] = useState({
    reason: 'Retorno a oficina',
    effectiveDate: getCurrentManaguaDateTimeLocal(),
    observations: '',
  });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const loadHistory = async () => {
    try {
      setHistory(await listTeleworkHistory());
    } catch {
      // ignore
    }
  };

  // Run automatic expiration on mount and every 30 seconds
  useEffect(() => {
    let active = true;
    const checkExpiry = async () => {
      setNow(new Date());
      try {
        const count = await autoExpireOverdueTeleworks();
        if (active && count > 0) {
          await refreshAll();
          await loadHistory();
          toast.info(
            tr(
              `${count} autorización(es) de teletrabajo expiraron automáticamente según hora America/Managua.`,
              `${count} telework authorization(s) expired automatically per America/Managua time.`,
              `${count} 条远程办公授权已按马那瓜时间自动到期。`
            )
          );
        }
      } catch {
        // ignore background check error
      }
    };

    void loadHistory();
    void checkExpiry();
    const id = window.setInterval(() => void checkExpiry(), 30000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  const activeTeleworkAssets = useMemo(
    () => activeAssets.filter((a) => a.telework?.isActive),
    [activeAssets]
  );

  useEffect(() => {
    const assetId = searchParams.get('asset');
    if (assetId && activeTeleworkAssets.length > 0) {
      const found = activeTeleworkAssets.find((a) => a.id === assetId);
      if (found) {
        setTab('ACTIVOS');
        setActiveFilter('TODOS');
        openEditOrRenew(found, 'RENOVACION');
        setSearchParams({}, { replace: true });
      }
    }
  }, [activeTeleworkAssets, searchParams, setSearchParams]);

  const filteredActive = useMemo(() => {
    if (activeFilter === 'TODOS') return activeTeleworkAssets;
    return activeTeleworkAssets.filter((a) => {
      const t = a.telework.authorizationType || (a.isLeader ? 'LIDER' : 'ESTANDAR');
      return t === activeFilter;
    });
  }, [activeTeleworkAssets, activeFilter]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'TODOS') return history;
    return history.filter((h) => (h.authorizationType || 'ESTANDAR') === historyFilter);
  }, [history, historyFilter]);

  const standardHistoryCount = useMemo(
    () => history.filter((h) => (h.authorizationType || 'ESTANDAR') === 'ESTANDAR').length,
    [history]
  );
  const leaderHistoryCount = useMemo(
    () => history.filter((h) => h.authorizationType === 'LIDER').length,
    [history]
  );

  const eligibleAssets = useMemo(() => {
    return activeAssets.filter((a) => {
      if (a.telework?.isActive) return false;
      if (form.outsideRouji) {
        return a.primaryStatus !== 'MANTENIMIENTO_INTERIOR';
      }
      if (a.primaryStatus !== 'ASIGNADO' || !a.assignedUser) {
        return false;
      }
      if (formType === 'LIDER') {
        return a.isLeader === true;
      }
      return true;
    });
  }, [activeAssets, formType, form.outsideRouji]);

  const selectedAsset = useMemo(
    () => activeAssets.find((a) => a.id === form.assetId) || null,
    [activeAssets, form.assetId]
  );

  const alerts = useMemo(() => {
    const out = { VENCIDA: 0, MENOS_1_HORA: 0, '7_DIAS': 0, '15_DIAS': 0, '30_DIAS': 0 };
    for (const a of activeTeleworkAssets) {
      const s = getTeleworkAlertStatus(a.telework.endDate, a.telework.isIndefinite, now);
      if (
        s === 'VENCIDA' ||
        s === 'MENOS_1_HORA' ||
        s === '7_DIAS' ||
        s === '15_DIAS' ||
        s === '30_DIAS'
      ) {
        out[s]++;
      }
    }
    return out;
  }, [activeTeleworkAssets, now]);

  const openCreateForm = (type: TeleworkAuthorizationType) => {
    setMenuOpen(false);
    setFormType(type);
    setFormAction('ACTIVACION');
    setForm({
      assetId: '',
      startDate: getCurrentManaguaDateTimeLocal(),
      endDate: '',
      isIndefinite: type === 'LIDER',
      outsideRouji: false,
      extFullName: '',
      extCedula: '',
      extDepartment: '',
      extPosition: '',
      authorizationReference: '',
      observations: '',
    });
    setFormOpen(true);
  };

  const openEditOrRenew = (
    asset: LaptopAsset,
    action: 'RENOVACION' | 'MODIFICACION'
  ) => {
    const inferredType: TeleworkAuthorizationType =
      asset.telework.authorizationType || 'ESTANDAR';
    const ext = asset.telework.externalCollaborator;
    setFormType(inferredType);
    setFormAction(action);
    setForm({
      assetId: asset.id,
      startDate: toManaguaDateTimeLocal(asset.telework.startDate) || getCurrentManaguaDateTimeLocal(),
      endDate: toManaguaDateTimeLocal(asset.telework.endDate),
      isIndefinite: Boolean(asset.telework.isIndefinite),
      outsideRouji: Boolean(ext),
      extFullName: ext?.fullName || '',
      extCedula: ext?.cedula || '',
      extDepartment: ext?.department || '',
      extPosition: ext?.position || '',
      authorizationReference: asset.telework.authorizationReference || '',
      observations: asset.telework.notes || '',
    });
    setFormOpen(true);
  };

  const handleSave = async () => {
    if (!form.assetId) {
      toast.error(tr('Seleccione un equipo antes de guardar la autorización.', 'Select equipment before saving authorization.', '保存授权前请先选择设备。'));
      return;
    }
    if (form.outsideRouji && !isValidCedula(form.extCedula)) {
      toast.error(tr('La cédula debe cumplir el formato válido 000-000000-0000A.', 'ID number must follow 000-000000-0000A format.', '证件号格式须为 000-000000-0000A。'));
      return;
    }
    setSubmitting(true);
    try {
      await activateOrRenewTelework({
        assetId: form.assetId,
        startDate: form.startDate,
        endDate: form.isIndefinite ? '' : form.endDate,
        isIndefinite: formType === 'LIDER' && form.isIndefinite,
        outsideRouji: form.outsideRouji,
        externalCollaborator: form.outsideRouji
          ? {
              fullName: form.extFullName,
              cedula: form.extCedula,
              department: form.extDepartment,
              position: form.extPosition,
            }
          : undefined,
        authorizationReference: form.authorizationReference,
        observations: form.observations,
        authorizationType: formType,
        action: formAction,
      });
      await refreshAll();
      await loadHistory();
      const label =
        formType === 'LIDER'
          ? tr('teletrabajo para líderes', 'leader telework', '主管远程办公')
          : tr('teletrabajo', 'telework', '远程办公');
      toast.success(
        tr(
          `Autorización de ${label} (${actionLabel(formAction)}) guardada correctamente.`,
          `Authorization for ${label} (${actionLabel(formAction)}) saved successfully.`,
          `${label}授权（${actionLabel(formAction)}）已保存。`
        )
      );
      setFormOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al guardar autorización.', 'Error saving authorization.', '保存授权失败。'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setSubmitting(true);
    try {
      await deactivateTelework({ assetId: deactivateTarget.id, ...deactForm });
      await refreshAll();
      await loadHistory();
      toast.success(tr('Autorización de teletrabajo finalizada.', 'Telework authorization ended.', '远程办公授权已终止。'));
      setDeactivateTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('No se pudo finalizar teletrabajo.', 'Could not end telework.', '无法终止远程办公。'));
    } finally {
      setSubmitting(false);
    }
  };

  const buildPrintUrl = (a: LaptopAsset) => {
    const ext = a.telework.externalCollaborator;
    const params = new URLSearchParams({
      tipo: 'ACTA_TELETRABAJO',
      asset: a.id,
      twType: a.telework.authorizationType || (a.isLeader ? 'LIDER' : 'ESTANDAR'),
      indefinite: a.telework.isIndefinite ? '1' : '0',
      name: ext?.fullName || a.assignedUser?.fullName || '',
      cedula: ext?.cedula || a.assignedUser?.cedula || '',
      dept: ext?.department || a.telework.department || a.assignedUser?.department || '',
      position: ext?.position || a.assignedUser?.position || '',
      start: a.telework.startDate || '',
      end: a.telework.endDate || '',
      ref: a.telework.authorizationReference || '',
      obs: a.telework.notes || '',
    });
    return `/documentos?${params.toString()}`;
  };

  const totalAlerts =
    alerts.VENCIDA + alerts.MENOS_1_HORA + alerts['7_DIAS'] + alerts['15_DIAS'] + alerts['30_DIAS'];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">{tr('Teletrabajo', 'Telework', '远程办公')}</h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Control con fecha y hora exacta (America/Managua), expiración automática, colaboradores fuera de Rouji y talón recortable imprimible.',
              'Control with exact date and time (America/Managua), automatic expiration, non-Rouji collaborators, and printable tear-off slip.',
              '支持精确日期与时间控制（马那瓜时间）、自动过期、非Rouji员工及可打印撕取回执联。'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/colaboradores"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors"
          >
            <Users className="w-3.5 h-3.5" />
            {tr('Colaboradores', 'Collaborators', '员工名册')}
          </Link>
          <button
            type="button"
            disabled={exporting || (filteredActive.length === 0 && filteredHistory.length === 0)}
            onClick={async () => {
              setExporting(true);
              try {
                const file = await exportTeleworkToExcel(filteredActive, filteredHistory, language, activeFilter);
                toast.success(tr(`Excel generado: ${file} (${filteredActive.length} activos).`, `Excel generated: ${file} (${filteredActive.length} active).`, `已生成 Excel：${file}（${filteredActive.length} 条有效）。`));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : tr('Error al exportar Excel.', 'Error exporting Excel.', '导出 Excel 失败。'));
              } finally {
                setExporting(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          {canManage && (
            <Link
              to="/lideres"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors"
            >
              <Crown className="w-3.5 h-3.5 text-amber-300" />
              {tr('Gestionar líderes', 'Manage leaders', '管理主管')}
            </Link>
          )}
          {canManage && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                {tr('Agregar nueva alta de teletrabajo', 'Add new telework authorization', '新增远程办公授权')}
                <ChevronDown className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[#111C33] border border-[#334155] shadow-xl p-1.5 z-30">
                  <button
                    type="button"
                    onClick={() => openCreateForm('ESTANDAR')}
                    className="w-full text-left flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-[#162442] transition-colors"
                  >
                    <Home className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-[#F1F5F9]">
                        {tr('Crear teletrabajo', 'Create telework', '创建远程办公')}
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5">
                        {tr(
                          'Con fecha/hora exacta de inicio y vencimiento o colaborador fuera de Rouji.',
                          'With exact start and expiration date/time or non-Rouji collaborator.',
                          '包含精确起止日期时间，或支持非Rouji员工登记。'
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateForm('LIDER')}
                    className="w-full text-left flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-[#162442] transition-colors"
                  >
                    <Crown className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-[#F1F5F9]">
                        {tr('Crear teletrabajo para líderes', 'Create telework for leaders', '创建主管远程办公')}
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5">
                        {tr(
                          'Verifica condición de líder y permite autorización indefinida con talón recortable.',
                          'Verifies leader status and allows indefinite authorization with a tear-off slip.',
                          '验证主管身份，支持无限期授权并打印撕取回执联。'
                        )}
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Expiry Alerts */}
      {totalAlerts > 0 && (
        <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-4 flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2 text-amber-300 font-semibold">
            <AlertTriangle className="w-4 h-4" />
            {tr('Alertas de vigencia (America/Managua)', 'Validity alerts (America/Managua)', '有效期预警（马那瓜时间）')}
          </div>
          <div className="flex flex-wrap gap-4 font-mono tabular-nums text-[#F1F5F9]">
            <span>{tr('Vencidas', 'Expired', '已过期')}: <strong className="text-rose-400">{alerts.VENCIDA}</strong></span>
            <span>{tr('< 1 hora', '< 1 hour', '< 1小时')}: <strong className="text-amber-300">{alerts.MENOS_1_HORA}</strong></span>
            <span>{tr('≤ 7 días', '≤ 7 days', '≤ 7天')}: <strong className="text-orange-400">{alerts['7_DIAS']}</strong></span>
            <span>{tr('≤ 15 días', '≤ 15 days', '≤ 15天')}: <strong className="text-amber-300">{alerts['15_DIAS']}</strong></span>
            <span>{tr('≤ 30 días', '≤ 30 days', '≤ 30天')}: <strong className="text-sky-300">{alerts['30_DIAS']}</strong></span>
          </div>
        </div>
      )}

      {/* Main Tabs + Type Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#334155] pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('ACTIVOS')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'ACTIVOS'
                ? 'bg-[#2563EB] text-[#F1F5F9]'
                : 'bg-[#111C33] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
            }`}
          >
            {tr('Teletrabajos activos', 'Active telework', '有效远程办公')} ({activeTeleworkAssets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('HISTORIAL')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'HISTORIAL'
                ? 'bg-[#2563EB] text-[#F1F5F9]'
                : 'bg-[#111C33] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
            }`}
          >
            {tr('Historial', 'History', '历史记录')} ({history.length})
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {tab === 'ACTIVOS'
            ? (
                [
                  { id: 'TODOS', label: tr('Todos', 'All', '全部') },
                  { id: 'ESTANDAR', label: tr('Estándar', 'Standard', '标准') },
                  { id: 'LIDER', label: tr('Líderes', 'Leaders', '主管') },
                ] as { id: HistoryFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md border font-medium ${
                    activeFilter === f.id
                      ? 'bg-[#162442] text-[#F1F5F9] border-[#3B82F6]'
                      : 'bg-[#0B1324] text-[#94A3B8] border-[#334155] hover:text-[#F1F5F9]'
                  }`}
                >
                  {f.label}
                </button>
              ))
            : (
                [
                  { id: 'TODOS', label: `${tr('Todo', 'All', '全部')} (${history.length})` },
                  { id: 'ESTANDAR', label: `${tr('Estándar', 'Standard', '标准')} (${standardHistoryCount})` },
                  { id: 'LIDER', label: `${tr('Líderes', 'Leaders', '主管')} (${leaderHistoryCount})` },
                ] as { id: HistoryFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md border font-medium ${
                    historyFilter === f.id
                      ? 'bg-[#162442] text-[#F1F5F9] border-[#3B82F6]'
                      : 'bg-[#0B1324] text-[#94A3B8] border-[#334155] hover:text-[#F1F5F9]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
        </div>
      </div>

      {/* Active Authorizations */}
      {tab === 'ACTIVOS' ? (
        filteredActive.length === 0 ? (
          <EmptyState
            title={tr('Sin autorizaciones activas', 'No active authorizations', '暂无有效授权')}
            description={tr(
              'No hay equipos con teletrabajo activo para el filtro seleccionado.',
              'No devices have active telework matching the selected filter.',
              '当前筛选条件下没有处于远程办公状态的设备。'
            )}
          />
        ) : (
          <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                  <tr>
                    <th className="py-3 px-4 font-medium">{tr('Tipo', 'Type', '类型')}</th>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                    <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                    <th className="py-3 px-4 font-medium">{tr('Colaborador', 'Collaborator', '员工')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Departamento', 'Department', '部门')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Vigencia (America/Managua)', 'Validity (America/Managua)', '有效期（马那瓜时间）')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Referencia', 'Reference', '授权编号')}</th>
                    <th className="py-3 px-4 font-medium">{tr('Estado', 'Status', '状态')}</th>
                    <th className="py-3 px-4 font-medium text-right">{tr('Acciones', 'Actions', '操作')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334155]/60">
                  {filteredActive.map((a) => {
                    const st = getTeleworkAlertStatus(a.telework.endDate, a.telework.isIndefinite, now);
                    const minsLeft = getMinutesUntilManagua(a.telework.endDate, now);
                    const isLeaderType =
                      a.telework.authorizationType === 'LIDER' ||
                      (!a.telework.authorizationType && a.isLeader);
                    const ext = a.telework.externalCollaborator;
                    const displayName = ext?.fullName || a.assignedUser?.fullName || '—';
                    const displayCedula = ext?.cedula || a.assignedUser?.cedula || '—';
                    return (
                      <tr key={a.id} className="hover:bg-[#162442]/50">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {isLeaderType ? (
                            <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                              <Crown className="w-3.5 h-3.5" /> {tr('Líder', 'Leader', '主管')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-teal-400 font-medium">
                              <Home className="w-3.5 h-3.5" /> {tr('Estándar', 'Standard', '标准')}
                            </span>
                          )}
                          {ext && (
                            <div className="text-[10px] text-sky-400 mt-0.5">{tr('Fuera de Rouji', 'Outside Rouji', '非Rouji员工')}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[#F1F5F9] whitespace-nowrap">
                          {a.consecutiveNumber}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[#F1F5F9] whitespace-nowrap">
                          {a.serial}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="text-[#F1F5F9] font-medium">{displayName}</div>
                          <div className="text-[11px] text-[#94A3B8] font-mono">{displayCedula}</div>
                        </td>
                        <td className="py-2.5 px-4 text-[#94A3B8]">
                          {ext?.department || a.telework.department || a.assignedUser?.department || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[#F1F5F9] whitespace-nowrap">
                          <div>{formatTeleworkBoundary(a.telework.startDate, language)}</div>
                          <div className="text-[11px] text-[#94A3B8]">
                            →{' '}
                            {a.telework.isIndefinite
                              ? tr('Indefinida (Líder)', 'Indefinite (Leader)', '无限期（主管）')
                              : a.telework.endDate
                              ? formatTeleworkBoundary(a.telework.endDate, language)
                              : tr('Sin vencimiento', 'No expiration', '无截止日期')}
                          </div>
                          {a.telework.timePending && (
                            <div className="text-[10px] font-sans text-amber-300/90 mt-0.5">
                              {tr('Hora exacta pendiente', 'Exact time pending', '具体时间待补充')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-[#94A3B8]">
                          {a.telework.authorizationReference || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-semibold whitespace-nowrap">
                          {st === 'INDEFINIDA' && <span className="text-amber-300">{tr('Indefinida', 'Indefinite', '无限期')}</span>}
                          {st === 'VENCIDA' && <span className="text-rose-400">{tr('Vencida', 'Expired', '已过期')}</span>}
                          {st === 'MENOS_1_HORA' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/50 text-amber-300 text-[11px]">
                              <Clock className="w-3 h-3" />
                              {minsLeft !== null
                                ? tr(`Vence en ${Math.max(1, minsLeft)} min`, `Expires in ${Math.max(1, minsLeft)} min`, `${Math.max(1, minsLeft)} 分钟后到期`)
                                : tr('< 1 hora', '< 1 hour', '< 1小时')}
                            </span>
                          )}
                          {st === '7_DIAS' && <span className="text-orange-400">{tr('≤ 7 días', '≤ 7 days', '≤ 7天')}</span>}
                          {st === '15_DIAS' && <span className="text-amber-300">{tr('≤ 15 días', '≤ 15 days', '≤ 15天')}</span>}
                          {st === '30_DIAS' && <span className="text-sky-300">{tr('≤ 30 días', '≤ 30 days', '≤ 30天')}</span>}
                          {(st === 'VIGENTE' || st === 'SIN_FECHA') && (
                            <span className="text-emerald-400">{tr('Vigente', 'Active', '有效')}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                          <Link
                            to={buildPrintUrl(a)}
                            title={tr('Imprimir hoja de entrega y talón recortable', 'Print delivery sheet and tear-off slip', '打印交接单及可撕取回执联')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-emerald-400 border border-[#334155] rounded-lg"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            {tr('Talón', 'Slip', '回执联')}
                          </Link>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditOrRenew(a, 'MODIFICACION')}
                                title={tr('Modificar autorización', 'Modify authorization', '修改授权')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                {tr('Modificar', 'Modify', '修改')}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditOrRenew(a, 'RENOVACION')}
                                title={tr('Renovar autorización', 'Renew authorization', '续期授权')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-sky-400 border border-[#334155] rounded-lg"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                {tr('Renovar', 'Renew', '续期')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeactivateTarget(a)}
                                title={tr('Finalizar autorización', 'End authorization', '终止授权')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-rose-400 border border-[#334155] rounded-lg"
                              >
                                <PowerOff className="w-3.5 h-3.5" />
                                {tr('Finalizar', 'End', '终止')}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredHistory.length === 0 ? (
        <EmptyState
          title={tr('Sin historial para este filtro', 'No history for this filter', '当前筛选暂无历史记录')}
          description={tr(
            'Los movimientos de activación, renovación, modificación, finalización y expiración automática aparecerán aquí.',
            'Activation, renewal, modification, termination, and automatic expiration movements will appear here.',
            '激活、续期、修改、终止及自动过期的操作记录将显示在此处。'
          )}
        />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-3 px-4 font-medium">{tr('Fecha registro', 'Recorded date', '记录日期')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Tipo', 'Type', '类型')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Acción', 'Action', '操作')}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                  <th className="py-3 px-4 font-medium">{tr('Colaborador', 'Collaborator', '员工')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Vigencia', 'Validity', '有效期')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Referencia', 'Reference', '授权编号')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Responsable', 'Responsible', '负责人')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filteredHistory.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {formatNicaraguaDateTime(h.timestamp, language)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {h.authorizationType === 'LIDER' ? (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                          <Crown className="w-3.5 h-3.5" /> {tr('Líder', 'Leader', '主管')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-teal-400">
                          <Home className="w-3.5 h-3.5" /> {tr('Estándar', 'Standard', '标准')}
                        </span>
                      )}
                      {h.outsideRouji && (
                        <div className="text-[10px] text-sky-400">{tr('Fuera de Rouji', 'Outside Rouji', '非Rouji员工')}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-sky-400">
                      {actionLabel(h.action)}
                      {h.expiredAutomatically && (
                        <div className="text-[10px] text-amber-300">{tr('Auto-expirada', 'Auto-expired', '自动过期')}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#F1F5F9] whitespace-nowrap">
                      {h.assetConsecutive}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#F1F5F9] whitespace-nowrap">
                      {h.assetSerial}
                    </td>
                    <td className="py-2.5 px-4 text-[#F1F5F9]">
                      <div>{h.employeeName}</div>
                      {h.employeeCedula && (
                        <div className="text-[10px] font-mono text-[#94A3B8]">{h.employeeCedula}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#94A3B8] whitespace-nowrap">
                      {formatTeleworkBoundary(h.startDate, language)} →{' '}
                      {h.isIndefinite
                        ? tr('Indefinida', 'Indefinite', '无限期')
                        : h.endDate
                        ? formatTeleworkBoundary(h.endDate, language)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-[#94A3B8]">{h.authorizationReference || '—'}</td>
                    <td className="py-2.5 px-4 text-[#94A3B8]">{h.actor.fullName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Activate / Renew / Modify Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={
          formAction === 'ACTIVACION'
            ? formType === 'LIDER'
              ? tr('Crear Teletrabajo para Líderes', 'Create Telework for Leaders', '创建主管远程办公')
              : tr('Crear Teletrabajo', 'Create Telework', '创建远程办公')
            : formAction === 'MODIFICACION'
            ? tr(
                `Modificar Autorización (${formType === 'LIDER' ? 'Líder' : 'Estándar'})`,
                `Modify Authorization (${formType === 'LIDER' ? 'Leader' : 'Standard'})`,
                `修改授权（${formType === 'LIDER' ? '主管' : '标准'}）`
              )
            : tr(
                `Renovar Autorización (${formType === 'LIDER' ? 'Líder' : 'Estándar'})`,
                `Renew Authorization (${formType === 'LIDER' ? 'Leader' : 'Standard'})`,
                `续期授权（${formType === 'LIDER' ? '主管' : '标准'}）`
              )
        }
        subtitle={tr(
          `Operador responsable: ${session?.fullName || '—'} (${session?.role || ''}) · Hora oficial America/Managua`,
          `Responsible operator: ${session?.fullName || '—'} (${session?.role || ''}) · Official America/Managua time`,
          `经办人：${session?.fullName || '—'}（${session?.role || ''}）· 马那瓜官方时间`
        )}
        maxWidth="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting || !form.assetId}
              onClick={handleSave}
              className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting
                ? tr('Guardando...', 'Saving...', '保存中...')
                : tr('Guardar autorización', 'Save authorization', '保存授权')}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {formType === 'LIDER' && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#0B1324] border border-amber-500/40 text-xs text-amber-300">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {tr(
                  'Los líderes pueden contar con autorización indefinida y su talón recortable correspondiente.',
                  'Leaders may have an indefinite authorization and its corresponding tear-off slip.',
                  '主管可获无限期授权并打印对应的撕取回执联。'
                )}
              </span>
            </div>
          )}

          {formAction === 'ACTIVACION' && (
            <label className="flex items-center gap-2 text-xs text-[#F1F5F9] cursor-pointer">
              <input
                type="checkbox"
                checked={form.outsideRouji}
                onChange={(e) =>
                  setForm({ ...form, outsideRouji: e.target.checked, assetId: '' })
                }
                className="accent-[#2563EB]"
              />
              {tr(
                'Registrar colaborador fuera de Rouji (ingreso manual validado)',
                'Register collaborator outside Rouji (validated manual entry)',
                '登记非Rouji员工（经校验的手动录入）'
              )}
            </label>
          )}

          {formAction === 'ACTIVACION' && (
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                {form.outsideRouji
                  ? tr('Equipo para vincular *', 'Device to link *', '关联设备 *')
                  : formType === 'LIDER'
                  ? tr('Colaborador líder y equipo asignado *', 'Leader collaborator and assigned device *', '主管及已分配设备 *')
                  : tr('Colaborador y equipo asignado *', 'Collaborator and assigned device *', '员工及已分配设备 *')}
              </label>
              <select
                value={form.assetId}
                onChange={(e) => setForm({ ...form, assetId: e.target.value })}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              >
                <option value="">
                  {form.outsideRouji
                    ? tr('— Seleccione laptop —', '— Select laptop —', '— 请选择笔记本 —')
                    : formType === 'LIDER'
                    ? tr('— Seleccione líder con equipo asignado —', '— Select leader with assigned device —', '— 请选择已配设备的主管 —')
                    : tr('— Seleccione laptop asignada —', '— Select assigned laptop —', '— 请选择已分配笔记本 —')}
                </option>
                {eligibleAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.consecutiveNumber} · {a.serial} ·{' '}
                    {a.assignedUser?.fullName || t.status[a.primaryStatus]}
                    {a.isLeader ? tr(' [LÍDER]', ' [LEADER]', ' [主管]') : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.outsideRouji && (
            <div className="p-3.5 rounded-xl bg-[#0B1324] border border-sky-500/40 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2 text-sky-300 font-semibold">
                {tr('Datos del colaborador fuera de Rouji', 'Collaborator details outside Rouji', '非Rouji员工信息')}
              </div>
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">{tr('Nombre completo *', 'Full name *', '姓名 *')}</label>
                <input
                  value={form.extFullName}
                  onChange={(e) => setForm({ ...form, extFullName: e.target.value })}
                  className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">
                  {tr('Cédula (000-000000-0000A) *', 'National ID (000-000000-0000A) *', '身份证号 (000-000000-0000A) *')}
                </label>
                <input
                  value={form.extCedula}
                  onChange={(e) =>
                    setForm({ ...form, extCedula: e.target.value.toUpperCase() })
                  }
                  placeholder="001-010190-0000A"
                  className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 font-mono text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">{tr('Departamento *', 'Department *', '部门 *')}</label>
                <input
                  value={form.extDepartment}
                  onChange={(e) => setForm({ ...form, extDepartment: e.target.value })}
                  className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#94A3B8] mb-1">{tr('Cargo (opcional)', 'Position (optional)', '职位（可选）')}</label>
                <input
                  value={form.extPosition}
                  onChange={(e) => setForm({ ...form, extPosition: e.target.value })}
                  className="w-full rounded-lg bg-[#111C33] border border-[#334155] px-3 py-2 text-[#F1F5F9]"
                />
              </div>
            </div>
          )}

          {/* Read-only verified collaborator & equipment details */}
          {selectedAsset && !form.outsideRouji && (
            <div className="p-3.5 rounded-xl bg-[#0B1324] border border-[#334155] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[#64748B] text-[11px]">{tr('Colaborador', 'Collaborator', '员工')}</div>
                <div className="font-semibold text-[#F1F5F9] mt-0.5">
                  {selectedAsset.assignedUser?.fullName || '—'}
                </div>
                <div className="font-mono text-[#94A3B8]">
                  {tr('Cédula', 'ID', '证件号')}: {selectedAsset.assignedUser?.cedula || '—'}
                </div>
                <div className="text-[#94A3B8]">
                  {tr('Depto', 'Dept', '部门')}: {selectedAsset.assignedUser?.department || '—'}
                </div>
              </div>
              <div>
                <div className="text-[#64748B] text-[11px] flex items-center gap-1">
                  <Laptop className="w-3.5 h-3.5" /> {tr('Equipo asignado', 'Assigned device', '已分配设备')}
                </div>
                <div className="font-mono font-semibold text-sky-400 mt-0.5">
                  {selectedAsset.consecutiveNumber} · {selectedAsset.serial}
                </div>
                <div className="text-[#CBD5E1]">
                  {selectedAsset.brand} {selectedAsset.exactModel}
                </div>
                {selectedAsset.isLeader && (
                  <div className="inline-flex items-center gap-1 text-amber-300 font-semibold mt-0.5">
                    <Crown className="w-3 h-3" /> {tr('Condición de líder verificada', 'Leader status verified', '已验证主管身份')}
                  </div>
                )}
              </div>
            </div>
          )}

          {formType === 'LIDER' && (
            <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isIndefinite}
                onChange={(e) => setForm({ ...form, isIndefinite: e.target.checked })}
                className="accent-amber-500"
              />
              {tr(
                'Permiso indefinido para líder (imprime talón recortable de autorización indefinida)',
                'Indefinite permission for leader (prints indefinite authorization tear-off slip)',
                '主管无限期许可（打印无限期授权撕取回执联）'
              )}
            </label>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                {tr('Fecha y hora de inicio (Managua) *', 'Start date and time (Managua) *', '开始日期与时间（马那瓜） *')}
              </label>
              <input
                type="datetime-local"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                {tr('Fecha y hora de vencimiento (Managua)', 'Expiration date and time (Managua)', '截止日期与时间（马那瓜）')}
              </label>
              <input
                type="datetime-local"
                disabled={formType === 'LIDER' && form.isIndefinite}
                value={formType === 'LIDER' && form.isIndefinite ? '' : form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9] disabled:opacity-40"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#94A3B8] mb-1">
                {tr('Referencia de autorización RRHH', 'HR authorization reference', '人力资源授权编号')}
              </label>
              <input
                value={form.authorizationReference}
                onChange={(e) =>
                  setForm({ ...form, authorizationReference: e.target.value })
                }
                placeholder={tr('Ej. RRHH-TEL-2026-001', 'e.g. HR-TW-2026-001', '例如：RRHH-TEL-2026-001')}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Notes', '备注')}</label>
              <textarea
                rows={2}
                value={form.observations}
                onChange={(e) => setForm({ ...form, observations: e.target.value })}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Deactivate Modal */}
      <Modal
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title={tr(
          `Finalizar teletrabajo — ${deactivateTarget?.consecutiveNumber || ''}`,
          `End telework — ${deactivateTarget?.consecutiveNumber || ''}`,
          `终止远程办公 — ${deactivateTarget?.consecutiveNumber || ''}`
        )}
        maxWidth="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeactivateTarget(null)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleDeactivate}
              className="px-4 py-2 text-sm font-medium bg-rose-600 hover:bg-rose-500 text-[#F1F5F9] rounded-lg"
            >
              {tr('Finalizar teletrabajo', 'End telework', '终止远程办公')}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo *', 'Reason *', '原因 *')}</label>
            <input
              value={deactForm.reason}
              onChange={(e) => setDeactForm({ ...deactForm, reason: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">
              {tr('Fecha y hora efectiva (Managua)', 'Effective date and time (Managua)', '生效日期与时间（马那瓜）')}
            </label>
            <input
              type="datetime-local"
              value={deactForm.effectiveDate}
              onChange={(e) =>
                setDeactForm({ ...deactForm, effectiveDate: e.target.value })
              }
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Notes', '备注')}</label>
            <textarea
              rows={2}
              value={deactForm.observations}
              onChange={(e) =>
                setDeactForm({ ...deactForm, observations: e.target.value })
              }
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
