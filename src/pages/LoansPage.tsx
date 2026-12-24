import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { Download, Eye, Plus, RotateCcw, Search, X } from 'lucide-react';
import type { LoanRecord } from '../types';
import { createLoan, getLoanTimingState, returnLoan } from '../services/loanService';
import { exportLoansToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime, getNicaraguaISODate } from '../services/clockService';
import { normalizeText } from '../services/validationService';
import { LoanInfoPopoverButton } from '../components/ui/StatusText';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

type LoanFilterTab = 'ACTIVO' | 'POR_VENCER' | 'VENCIDO' | 'DEVUELTO' | 'TODOS';

export default function LoansPage() {
  const { activeAssets, loans, refreshAll } = useInventory();
  const { hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canManage = hasRole(['SUPER_ADMIN', 'IT']);

  const [tab, setTab] = useState<LoanFilterTab>('ACTIVO');
  const [searchDraft, setSearchDraft] = useState({ serial: '', consecutive: '', borrower: '' });
  const [search, setSearch] = useState({ serial: '', consecutive: '', borrower: '' });
  const [createOpen, setCreateOpen] = useState(false);
  const [returnTarget, setReturnTarget] = useState<LoanRecord | null>(null);
  const [detailTarget, setDetailTarget] = useState<LoanRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setSearch(searchDraft), 150);
    return () => window.clearTimeout(id);
  }, [searchDraft]);

  useEffect(() => {
    const loanId = searchParams.get('loan');
    if (loanId && loans.length > 0) {
      const found = loans.find((l) => l.id === loanId);
      if (found) {
        setTab('TODOS');
        setDetailTarget(found);
        setSearchParams({}, { replace: true });
      }
    }
  }, [loans, searchParams, setSearchParams]);

  const [createForm, setCreateForm] = useState({
    assetId: '',
    borrowerName: '',
    borrowerCedula: '',
    borrowerDepartment: '',
    isExternal: false,
    reason: '',
    expectedReturnDate: getNicaraguaISODate(),
    accessories: 'Cargador',
    physicalConditionOnLoan: 'Bueno / Funcional',
    notes: '',
  });

  const [returnForm, setReturnForm] = useState({
    returnedByName: '',
    physicalConditionOnReturn: 'Bueno / Funcional',
    accessoriesReturned: 'Cargador',
    incidentsOnReturn: '',
    returnNotes: '',
    sendToMaintenance: false,
  });

  const loanableAssets = useMemo(
    () =>
      activeAssets.filter(
        (a) => !a.isLoaned && !a.isLost && a.primaryStatus !== 'MANTENIMIENTO_INTERIOR'
      ),
    [activeAssets]
  );

  const counts = useMemo(() => {
    let active = 0;
    let dueSoon = 0;
    let overdue = 0;
    let returned = 0;
    for (const l of loans) {
      const state = getLoanTimingState(l);
      if (state === 'DEVUELTO') returned++;
      else {
        active++;
        if (state === 'POR_VENCER') dueSoon++;
        if (state === 'VENCIDO') overdue++;
      }
    }
    return { active, dueSoon, overdue, returned, all: loans.length };
  }, [loans]);

  const filtered = useMemo(() => {
    const qSerial = search.serial.trim().toUpperCase();
    const qConsec = search.consecutive.trim();
    const qBorrower = normalizeText(search.borrower);
    return loans.filter((l) => {
      const st = getLoanTimingState(l);
      if (tab !== 'TODOS') {
        if (tab === 'ACTIVO' && st === 'DEVUELTO') return false;
        if (tab !== 'ACTIVO' && st !== tab) return false;
      }
      if (qSerial && !l.assetSerial.toUpperCase().includes(qSerial)) return false;
      if (qConsec && !String(l.assetConsecutive).includes(qConsec)) return false;
      if (qBorrower && !normalizeText(`${l.borrowerName} ${l.borrowerCedula}`).includes(qBorrower)) {
        return false;
      }
      return true;
    });
  }, [loans, tab, search]);

  const handleCreate = async () => {
    setSubmitting(true);
    try {
      await createLoan(createForm);
      await refreshAll();
      toast.success(
        tr(
          'Préstamo registrado. El estado principal del equipo no fue alterado.',
          'Loan recorded. The equipment primary status was not changed.',
          '借用已登记，设备主状态未改变。'
        )
      );
      setCreateOpen(false);
      setCreateForm({
        assetId: '',
        borrowerName: '',
        borrowerCedula: '',
        borrowerDepartment: '',
        isExternal: false,
        reason: '',
        expectedReturnDate: getNicaraguaISODate(),
        accessories: tr('Cargador', 'Charger', '充电器'),
        physicalConditionOnLoan: tr('Bueno / Funcional', 'Good / Functional', '良好 / 正常'),
        notes: '',
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('No se pudo registrar el préstamo.', 'Could not register the loan.', '无法登记借用。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturn = async () => {
    if (!returnTarget) return;
    setSubmitting(true);
    try {
      await returnLoan({
        loanId: returnTarget.id,
        returnedByName: returnForm.returnedByName || returnTarget.borrowerName,
        physicalConditionOnReturn: returnForm.physicalConditionOnReturn,
        accessoriesReturned: returnForm.accessoriesReturned,
        incidentsOnReturn: returnForm.incidentsOnReturn,
        returnNotes: returnForm.returnNotes,
        sendToMaintenance: returnForm.sendToMaintenance,
      });
      await refreshAll();
      toast.success(
        returnForm.sendToMaintenance
          ? tr(
              'Devolución registrada y equipo enviado a mantenimiento interior.',
              'Return recorded and equipment sent to internal maintenance.',
              '归还已登记，设备已转入内部维修。'
            )
          : tr(
              'Devolución registrada correctamente.',
              'Return recorded successfully.',
              '归还登记成功。'
            )
      );
      setReturnTarget(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al registrar devolución.', 'Error recording return.', '登记归还时出错。')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderTimingLabel = (loan: LoanRecord) => {
    const st = getLoanTimingState(loan);
    if (st === 'DEVUELTO') {
      return <span className="text-emerald-400 font-semibold">{tr('Devuelto', 'Returned', '已归还')}</span>;
    }
    if (st === 'VENCIDO') {
      return <span className="text-rose-400 font-semibold">{tr('Vencido', 'Overdue', '已逾期')}</span>;
    }
    if (st === 'POR_VENCER') {
      return <span className="text-amber-400 font-semibold">{tr('Por vencer', 'Due soon', '即将到期')}</span>;
    }
    return <span className="text-sky-400 font-semibold">{tr('Activo', 'Active', '进行中')}</span>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Préstamos Temporales', 'Temporary Loans', '临时借用')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Control independiente de préstamos. Registrar un préstamo no cambia el estado principal del equipo.',
              'Independent loan tracking. Recording a loan does not change the equipment primary status.',
              '独立的借用管理。登记借用不会改变设备主状态。'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting || filtered.length === 0}
            onClick={async () => {
              setExporting(true);
              try {
                const file = await exportLoansToExcel(filtered, language, tab);
                toast.success(tr(`Excel generado: ${file} (${filtered.length} registros).`, `Excel generated: ${file} (${filtered.length} rows).`, `已生成 Excel：${file}（${filtered.length} 条）。`));
              } catch (err) {
                toast.error(err instanceof Error ? err.message : tr('Error al exportar Excel.', 'Error exporting Excel.', '导出 Excel 失败。'));
              } finally {
                setExporting(false);
              }
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {tr('Nuevo préstamo', 'New loan', '新增借用')}
            </button>
          )}
        </div>
      </div>

      <div className="bg-[#111C33] border border-[#334155] rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchDraft.serial}
            onChange={(e) => setSearchDraft({ ...searchDraft, serial: e.target.value.toUpperCase() })}
            placeholder={tr('Buscar por Serial...', 'Search by Serial...', '按序列号搜索...')}
            aria-label={tr('Buscar préstamo por serial', 'Search loan by serial', '按序列号搜索借用')}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-8 pr-3 py-1.5 text-xs font-mono text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            inputMode="numeric"
            value={searchDraft.consecutive}
            onChange={(e) =>
              setSearchDraft({ ...searchDraft, consecutive: e.target.value.replace(/[^0-9]/g, '') })
            }
            placeholder={tr('Buscar por Consecutivo...', 'Search by Consecutive...', '按资产编号搜索...')}
            aria-label={tr('Buscar préstamo por consecutivo', 'Search loan by consecutive', '按资产编号搜索借用')}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-8 pr-3 py-1.5 text-xs font-mono text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchDraft.borrower}
            onChange={(e) => setSearchDraft({ ...searchDraft, borrower: e.target.value })}
            placeholder={tr('Buscar por prestatario...', 'Search by borrower...', '按借用人搜索...')}
            aria-label={tr('Buscar préstamo por prestatario', 'Search loan by borrower', '按借用人搜索借用')}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-8 pr-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>
        <button
          type="button"
          disabled={!searchDraft.serial && !searchDraft.consecutive && !searchDraft.borrower}
          onClick={() => {
            setSearchDraft({ serial: '', consecutive: '', borrower: '' });
            setSearch({ serial: '', consecutive: '', borrower: '' });
          }}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-40"
        >
          <X className="w-3.5 h-3.5" />
          {t.common.clearFilters}
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#334155] pb-3">
        {(
          [
            ['ACTIVO', `${tr('Activos', 'Active', '进行中')} (${counts.active})`],
            ['POR_VENCER', `${tr('Por vencer', 'Due soon', '即将到期')} (${counts.dueSoon})`],
            ['VENCIDO', `${tr('Vencidos', 'Overdue', '已逾期')} (${counts.overdue})`],
            ['DEVUELTO', `${tr('Devueltos', 'Returned', '已归还')} (${counts.returned})`],
            ['TODOS', `${tr('Todos', 'All', '全部')} (${counts.all})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === k
                ? 'bg-[#2563EB] text-[#F1F5F9]'
                : 'bg-[#111C33] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={tr('Sin préstamos en esta vista', 'No loans in this view', '当前视图无借用记录')}
          description={tr(
            'No existen préstamos registrados que coincidan con el filtro seleccionado.',
            'No registered loans match the selected filter.',
            '没有符合所选筛选条件的借用记录。'
          )}
          actionLabel={canManage ? tr('Registrar primer préstamo', 'Register first loan', '登记首条借用') : undefined}
          onAction={canManage ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.consecutive}</th>
                  <th className="py-3 px-4 font-medium">{t.inventory.cols.serial}</th>
                  <th className="py-3 px-4 font-medium">{tr('Receptor', 'Borrower', '借用人')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Depto / Tipo', 'Dept / Type', '部门 / 类型')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Entrega', 'Loan date', '借出时间')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Devolución prevista', 'Expected return', '预计归还')}</th>
                  <th className="py-3 px-4 font-medium">{tr('Estado', 'Status', '状态')}</th>
                  <th className="py-3 px-4 font-medium text-right">{tr('Acciones', 'Actions', '操作')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filtered.map((loan) => (
                  <tr key={loan.id} className="hover:bg-[#162442]/50">
                    <td className="py-2.5 px-4 font-mono font-bold text-[#F1F5F9]">
                      <div className="flex items-center gap-1.5">
                        {(() => {
                          const linkedAsset = activeAssets.find((a) => a.id === loan.assetId);
                          return linkedAsset && loan.status === 'ACTIVO' ? (
                            <LoanInfoPopoverButton asset={linkedAsset} />
                          ) : null;
                        })()}
                        <span>{loan.assetConsecutive}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-mono text-[#F1F5F9]">{loan.assetSerial}</div>
                      <div className="text-[#94A3B8] truncate max-w-[180px]">{loan.assetModel}</div>
                      {loan.titularSerial && (
                        <div className="text-[11px] font-mono text-indigo-300">
                          {tr('Respaldo de:', 'Backup for:', '备用对应：')} {loan.titularSerial}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[#F1F5F9] font-medium">
                      {loan.borrowerName}
                      {loan.borrowerCedula && (
                        <div className="text-[11px] font-mono text-[#94A3B8]">{loan.borrowerCedula}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[#94A3B8]">
                      <div>
                        {loan.borrowerDepartment} {loan.isExternal ? tr('(Externo)', '(External)', '（外部）') : ''}
                      </div>
                      {loan.reason && (
                        <div className="text-[11px] text-[#64748B] truncate max-w-[180px]">{loan.reason}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[#94A3B8] tabular-nums">
                      {formatNicaraguaDateTime(loan.loanDate, language)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#F1F5F9]">{loan.expectedReturnDate}</td>
                    <td className="py-2.5 px-4">{renderTimingLabel(loan)}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setDetailTarget(loan)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {tr('Ver', 'View', '查看')}
                      </button>
                      {canManage && loan.status === 'ACTIVO' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReturnTarget(loan);
                            setReturnForm({
                              returnedByName: loan.borrowerName,
                              physicalConditionOnReturn: tr('Bueno / Funcional', 'Good / Functional', '良好 / 正常'),
                              accessoriesReturned: loan.accessories,
                              incidentsOnReturn: '',
                              returnNotes: '',
                              sendToMaintenance: false,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-[#F1F5F9] rounded-lg"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {tr('Devolver', 'Return', '归还')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Loan Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={tr('Registrar Préstamo Temporal', 'Register Temporary Loan', '登记临时借用')}
        maxWidth="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCreate}
              className="px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Guardando...', 'Saving...', '保存中...') : tr('Confirmar préstamo', 'Confirm loan', '确认借用')}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Equipo *', 'Equipment *', '设备 *')}</label>
            <select
              value={createForm.assetId}
              onChange={(e) => setCreateForm({ ...createForm, assetId: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              <option value="">{tr('— Seleccione laptop —', '— Select laptop —', '— 请选择笔记本电脑 —')}</option>
              {loanableAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.consecutiveNumber} · {a.serial} · {a.brand} {a.exactModel} ({t.status[a.primaryStatus]})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Persona que recibe *', 'Borrower name *', '领用人姓名 *')}</label>
            <input
              value={createForm.borrowerName}
              onChange={(e) => setCreateForm({ ...createForm, borrowerName: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Cédula (opcional)', 'ID number (optional)', '证件号（选填）')}</label>
            <input
              value={createForm.borrowerCedula}
              onChange={(e) => setCreateForm({ ...createForm, borrowerCedula: e.target.value.toUpperCase() })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm font-mono text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Departamento / Empresa', 'Department / Company', '部门 / 公司')}</label>
            <input
              value={createForm.borrowerDepartment}
              onChange={(e) => setCreateForm({ ...createForm, borrowerDepartment: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Fecha prevista devolución *', 'Expected return date *', '预计归还日期 *')}</label>
            <input
              type="date"
              value={createForm.expectedReturnDate}
              onChange={(e) => setCreateForm({ ...createForm, expectedReturnDate: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Accesorios entregados', 'Accessories included', '随附配件')}</label>
            <input
              value={createForm.accessories}
              onChange={(e) => setCreateForm({ ...createForm, accessories: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Estado físico al entregar', 'Physical condition at handover', '借出时外观状态')}</label>
            <input
              value={createForm.physicalConditionOnLoan}
              onChange={(e) => setCreateForm({ ...createForm, physicalConditionOnLoan: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Motivo del préstamo', 'Loan reason', '借用原因')}</label>
            <input
              value={createForm.reason}
              onChange={(e) => setCreateForm({ ...createForm, reason: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#F1F5F9] cursor-pointer">
            <input
              type="checkbox"
              checked={createForm.isExternal}
              onChange={(e) => setCreateForm({ ...createForm, isExternal: e.target.checked })}
              className="accent-[#2563EB]"
            />
            {tr('Es préstamo a persona o entidad externa', 'Loan to an external person or entity', '外部人员或机构借用')}
          </label>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Notas', 'Notes', '备注')}</label>
            <textarea
              rows={2}
              value={createForm.notes}
              onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
        </div>
      </Modal>

      {/* Return Modal */}
      <Modal
        open={Boolean(returnTarget)}
        onClose={() => setReturnTarget(null)}
        title={`${tr('Registrar Devolución', 'Register Return', '登记归还')} — ${returnTarget?.assetConsecutive || ''} (${returnTarget?.assetSerial || ''})`}
        maxWidth="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReturnTarget(null)}
              className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleReturn}
              className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              {submitting ? tr('Registrando...', 'Saving...', '登记中...') : tr('Confirmar devolución', 'Confirm return', '确认归还')}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Quién devuelve el equipo *', 'Returned by *', '归还人 *')}</label>
            <input
              value={returnForm.returnedByName}
              onChange={(e) => setReturnForm({ ...returnForm, returnedByName: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Estado físico recibido *', 'Condition upon return *', '归还时外观状态 *')}</label>
            <input
              value={returnForm.physicalConditionOnReturn}
              onChange={(e) => setReturnForm({ ...returnForm, physicalConditionOnReturn: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Accesorios devueltos', 'Accessories returned', '已归还配件')}</label>
            <input
              value={returnForm.accessoriesReturned}
              onChange={(e) => setReturnForm({ ...returnForm, accessoriesReturned: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">{tr('Incidencias o daños detectados', 'Incidents or damage found', '发现的问题或损坏')}</label>
            <textarea
              rows={2}
              value={returnForm.incidentsOnReturn}
              onChange={(e) => setReturnForm({ ...returnForm, incidentsOnReturn: e.target.value })}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#F1F5F9] cursor-pointer">
            <input
              type="checkbox"
              checked={returnForm.sendToMaintenance}
              onChange={(e) => setReturnForm({ ...returnForm, sendToMaintenance: e.target.checked })}
              className="accent-amber-500"
            />
            {tr(
              'Enviar equipo a mantenimiento interior por daños o revisión técnica',
              'Send equipment to internal maintenance for damage or inspection',
              '因损坏或技术检测转入内部维修'
            )}
          </label>
        </div>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={`${tr('Detalle de Préstamo', 'Loan Detail', '借用详情')} — ${detailTarget?.assetSerial || ''}`}
        maxWidth="lg"
      >
        {detailTarget && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div><span className="text-[#94A3B8]">{t.inventory.cols.consecutive}:</span> <span className="font-mono text-[#F1F5F9]">{detailTarget.assetConsecutive}</span></div>
            <div><span className="text-[#94A3B8]">{tr('Estado', 'Status', '状态')}:</span> {renderTimingLabel(detailTarget)}</div>
            <div><span className="text-[#94A3B8]">{tr('Receptor', 'Borrower', '借用人')}:</span> <span className="text-[#F1F5F9]">{detailTarget.borrowerName}</span></div>
            <div><span className="text-[#94A3B8]">{tr('Cédula', 'ID number', '证件号')}:</span> <span className="font-mono text-[#F1F5F9]">{detailTarget.borrowerCedula || '—'}</span></div>
            <div><span className="text-[#94A3B8]">{tr('Departamento', 'Department', '部门')}:</span> <span className="text-[#F1F5F9]">{detailTarget.borrowerDepartment}</span></div>
            <div><span className="text-[#94A3B8]">{tr('Entregado por', 'Handed over by', '借出操作人')}:</span> <span className="text-[#F1F5F9]">{detailTarget.deliveredBy.fullName}</span></div>
            <div><span className="text-[#94A3B8]">{tr('Fecha entrega', 'Loan date', '借出时间')}:</span> <span className="text-[#F1F5F9]">{formatNicaraguaDateTime(detailTarget.loanDate, language)}</span></div>
            <div><span className="text-[#94A3B8]">{tr('Devolución prevista', 'Expected return', '预计归还')}:</span> <span className="font-mono text-[#F1F5F9]">{detailTarget.expectedReturnDate}</span></div>
            <div className="sm:col-span-2"><span className="text-[#94A3B8]">{tr('Motivo', 'Reason', '原因')}:</span> <span className="text-[#F1F5F9]">{detailTarget.reason || '—'}</span></div>
            <div className="sm:col-span-2"><span className="text-[#94A3B8]">{tr('Accesorios', 'Accessories', '配件')}:</span> <span className="text-[#F1F5F9]">{detailTarget.accessories || '—'}</span></div>
            <div className="sm:col-span-2"><span className="text-[#94A3B8]">{tr('Notas', 'Notes', '备注')}:</span> <span className="text-[#F1F5F9]">{detailTarget.notes || '—'}</span></div>
            {detailTarget.status === 'DEVUELTO' && (
              <>
                <div className="sm:col-span-2 border-t border-[#334155] pt-3 mt-1 font-semibold text-emerald-400">
                  {tr('Información de devolución', 'Return information', '归还信息')}
                </div>
                <div><span className="text-[#94A3B8]">{tr('Fecha devolución', 'Return date', '归还时间')}:</span> <span className="text-[#F1F5F9]">{detailTarget.returnedAt ? formatNicaraguaDateTime(detailTarget.returnedAt, language) : '—'}</span></div>
                <div><span className="text-[#94A3B8]">{tr('Devuelto por', 'Returned by', '归还人')}:</span> <span className="text-[#F1F5F9]">{detailTarget.returnedByName}</span></div>
                <div><span className="text-[#94A3B8]">{tr('Recibido por', 'Received by', '接收人')}:</span> <span className="text-[#F1F5F9]">{detailTarget.receivedBy?.fullName || '—'}</span></div>
                <div><span className="text-[#94A3B8]">{tr('Estado físico', 'Physical condition', '外观状态')}:</span> <span className="text-[#F1F5F9]">{detailTarget.physicalConditionOnReturn}</span></div>
                {detailTarget.incidentsOnReturn && (
                  <div className="sm:col-span-2 text-rose-400">{tr('Incidencias', 'Incidents', '异常记录')}: {detailTarget.incidentsOnReturn}</div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
