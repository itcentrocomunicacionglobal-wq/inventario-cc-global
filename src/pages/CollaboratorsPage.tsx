import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useNavigate } from 'react-router-dom';
import {
  Crown,
  Download,
  FileCheck2,
  FileMinus2,
  History,
  Home,
  Laptop,
  Search,
  Signature,
  Users,
} from 'lucide-react';
import type { CollaboratorRecord, LaptopAsset } from '../types';
import { listCollaborators } from '../services/assignmentService';
import { exportCollaboratorsToExcel } from '../services/excelExportService';
import { isValidCedula, normalizeCedula, normalizeText } from '../services/validationService';
import { useInventory } from '../contexts/InventoryContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { EmptyState } from '../components/ui/EmptyState';

interface CollaboratorRow {
  key: string;
  fullName: string;
  cedula: string;
  department: string;
  position: string;
  employmentStatus: 'ACTIVO' | 'BAJA' | 'RENUNCIA';
  assets: LaptopAsset[];
  hasTelework: boolean;
  isLeader: boolean;
}

type FilterMode = 'TODOS' | 'CON_EQUIPO' | 'TELETRABAJO' | 'LIDERES' | 'BAJAS';

export default function CollaboratorsPage() {
  const { activeAssets, setFilters, resetFilters } = useInventory();
  const { t, tr, language } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();

  const [savedCollaborators, setSavedCollaborators] = useState<CollaboratorRecord[]>([]);
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('TODOS');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    listCollaborators()
      .then((rows) => {
        if (active) setSavedCollaborators(rows);
      })
      .catch(() => {
        if (active) setSavedCollaborators([]);
      });
    return () => {
      active = false;
    };
  }, [activeAssets]);

  const rows = useMemo<CollaboratorRow[]>(() => {
    const map = new Map<string, CollaboratorRow>();

    const makeKey = (cedula: string, fullName: string) => {
      const cleanCed = normalizeCedula(cedula).replace(/[^0-9A-Z]/g, '');
      if (cleanCed) return `CED:${cleanCed}`;
      return `NOM:${normalizeText(fullName)}`;
    };

    for (const c of savedCollaborators) {
      if (!c.fullName?.trim()) continue;
      const key = makeKey(c.cedula, c.fullName);
      map.set(key, {
        key,
        fullName: c.fullName,
        cedula: c.cedula || '',
        department: c.department || '',
        position: c.position || '',
        employmentStatus: c.employmentStatus,
        assets: [],
        hasTelework: false,
        isLeader: false,
      });
    }

    for (const asset of activeAssets) {
      if (asset.primaryStatus !== 'ASIGNADO' || !asset.assignedUser?.fullName?.trim()) {
        continue;
      }
      const u = asset.assignedUser;
      const key = makeKey(u.cedula || '', u.fullName);
      const existing = map.get(key);
      if (existing) {
        existing.assets.push(asset);
        if (!existing.cedula && u.cedula) existing.cedula = u.cedula;
        if (!existing.department && u.department) existing.department = u.department;
        if (!existing.position && u.position) existing.position = u.position;
        if (asset.telework?.isActive) existing.hasTelework = true;
        if (asset.isLeader) existing.isLeader = true;
      } else {
        map.set(key, {
          key,
          fullName: u.fullName,
          cedula: u.cedula || '',
          department: u.department || '',
          position: u.position || '',
          employmentStatus: 'ACTIVO',
          assets: [asset],
          hasTelework: Boolean(asset.telework?.isActive),
          isLeader: asset.isLeader,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.fullName.localeCompare(b.fullName, 'es')
    );
  }, [activeAssets, savedCollaborators]);

  const counts = useMemo(
    () => ({
      total: rows.length,
      withAsset: rows.filter((r) => r.assets.length > 0).length,
      telework: rows.filter((r) => r.hasTelework).length,
      leaders: rows.filter((r) => r.isLeader).length,
      separated: rows.filter((r) => r.employmentStatus !== 'ACTIVO').length,
    }),
    [rows]
  );

  const filtered = useMemo(() => {
    const nq = normalizeText(query);
    return rows.filter((r) => {
      if (filterMode === 'CON_EQUIPO' && r.assets.length === 0) return false;
      if (filterMode === 'TELETRABAJO' && !r.hasTelework) return false;
      if (filterMode === 'LIDERES' && !r.isLeader) return false;
      if (filterMode === 'BAJAS' && r.employmentStatus === 'ACTIVO') return false;
      if (!nq) return true;
      const assetsText = r.assets
        .map((a) => `${a.serial} ${a.consecutiveNumber} ${a.brand} ${a.exactModel}`)
        .join(' ');
      return normalizeText(
        `${r.fullName} ${r.cedula} ${r.department} ${r.position} ${assetsText}`
      ).includes(nq);
    });
  }, [rows, query, filterMode]);

  const selectedRow = useMemo(
    () => filtered.find((r) => r.key === selectedKey) || null,
    [filtered, selectedKey]
  );

  const openInInventory = (row: CollaboratorRow) => {
    resetFilters();
    setFilters((prev) => ({
      ...prev,
      statusFilter: row.assets.length > 0 ? 'ASIGNADO' : 'TODOS',
      nameQuery: row.fullName,
    }));
    navigate('/inventario');
  };

  const openDoc = (type: 'ACTA_ENTREGA' | 'ACTA_DEVOLUCION' | 'HOJA_CONTROL_FIRMAS', assetId?: string) => {
    const params = new URLSearchParams({ tipo: type });
    if (assetId) params.set('asset', assetId);
    navigate(`/documentos?${params.toString()}`);
  };

  const filterButtons: { id: FilterMode; label: string; count: number }[] = [
    { id: 'TODOS', label: tr('Todos', 'All', '全部'), count: counts.total },
    { id: 'CON_EQUIPO', label: tr('Con equipo', 'With asset', '已配设备'), count: counts.withAsset },
    { id: 'TELETRABAJO', label: tr('Teletrabajo', 'Telework', '远程办公'), count: counts.telework },
    { id: 'LIDERES', label: tr('Líderes', 'Leaders', '组长/主管'), count: counts.leaders },
    { id: 'BAJAS', label: tr('Bajas / Renuncias', 'Offboarded / Resigned', '离职 / 辞职'), count: counts.separated },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Colaboradores', 'Employees', '员工名录')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Consulta rápida de equipos asignados, serial, consecutivo, teletrabajo, condición de líder, historial y generación de actas.',
              'Quick view of assigned assets, serial number, consecutive number, telework, leader status, history, and handover forms.',
              '快速查看已分配设备、序列号、顺序号、远程办公、组长标识、历史记录及单据生成。'
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={exporting || filtered.length === 0}
          onClick={async () => {
            setExporting(true);
            try {
              const exportRows = filtered.map((r) => {
                const matchCollab = savedCollaborators.find(
                  (c) =>
                    (c.cedula && r.cedula && normalizeCedula(c.cedula) === normalizeCedula(r.cedula)) ||
                    normalizeText(c.fullName) === normalizeText(r.fullName)
                );
                return {
                  fullName: r.fullName,
                  cedula: r.cedula,
                  department: r.department,
                  position: r.position,
                  employmentStatus: r.employmentStatus,
                  assetsCount: r.assets.length,
                  assetsSummary: r.assets.map((a) => `#${a.consecutiveNumber} ${a.serial}`).join(' | '),
                  hasPhoto: Boolean(matchCollab?.photoUrl?.trim() || r.assets.some((a) => a.assignedUser?.photoUrl?.trim())),
                  hasValidCedula: isValidCedula(r.cedula),
                  hasTelework: r.hasTelework,
                  isLeader: r.isLeader,
                };
              });
              const file = await exportCollaboratorsToExcel(exportRows, language, filterMode);
              toast.success(tr(`Excel generado: ${file} (${exportRows.length} colaboradores).`, `Excel generated: ${file} (${exportRows.length} employees).`, `已生成 Excel：${file}（${exportRows.length} 名员工）。`));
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
      </div>

      {/* Search + Quick Filters */}
      <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(
              'Buscar colaborador por nombre, cédula, departamento, serial o consecutivo...',
              'Search employee by name, ID, department, serial, or consecutive...',
              '按姓名、身份证号、部门、序列号或顺序号搜索员工...'
            )}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-9 pr-3 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilterMode(btn.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                filterMode === btn.id
                  ? 'bg-[#2563EB] text-[#F1F5F9] border-[#2563EB]'
                  : 'bg-[#0B1324] text-[#94A3B8] border-[#334155] hover:text-[#F1F5F9]'
              }`}
            >
              {btn.label} <span className="font-mono ml-1 opacity-80">{btn.count}</span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={tr('Sin colaboradores que mostrar', 'No employees to display', '暂无可显示的员工')}
          description={
            rows.length === 0
              ? tr(
                  'No hay colaboradores registrados ni equipos asignados todavía.',
                  'No employees registered or assets assigned yet.',
                  '目前尚无登记员工或已分配设备。'
                )
              : tr(
                  'Ajuste el filtro o el término de búsqueda para ver resultados.',
                  'Adjust the filter or search term to see results.',
                  '请调整筛选条件或搜索关键词以查看结果。'
                )
          }
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {/* Directory Table */}
          <div className={`${selectedRow ? 'xl:col-span-2' : 'xl:col-span-3'} bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden`}>
            <div className="px-4 py-3 border-b border-[#334155] flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
              <Users className="w-4 h-4 text-[#3B82F6]" />
              {tr(
                `Mostrando ${Math.min(filtered.length, 150)} de ${filtered.length} colaboradores`,
                `Showing ${Math.min(filtered.length, 150)} of ${filtered.length} employees`,
                `显示 ${Math.min(filtered.length, 150)} / ${filtered.length} 名员工`
              )}
            </div>
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">{tr('Colaborador', 'Employee', '员工')}</th>
                    <th className="py-2.5 px-3 font-medium">{tr('Departamento', 'Department', '部门')}</th>
                    <th className="py-2.5 px-3 font-medium">{`${t.inventory.cols.consecutive} / ${t.inventory.cols.serial}`}</th>
                    <th className="py-2.5 px-3 font-medium">{tr('Condición', 'Condition', '状态/标识')}</th>
                    <th className="py-2.5 px-4 font-medium text-right">{tr('Acciones rápidas', 'Quick actions', '快捷操作')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334155]/60">
                  {filtered.slice(0, 150).map((row) => {
                    const primaryAsset = row.assets[0];
                    const isSelected = selectedKey === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() => setSelectedKey(row.key)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#162442]' : 'hover:bg-[#162442]/45'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-[#F1F5F9]">{row.fullName}</div>
                          <div className="text-[11px] text-[#94A3B8] font-mono">
                            {row.cedula || tr('Sin cédula', 'No ID', '无身份证号')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[#94A3B8]">
                          <div>{row.department || '—'}</div>
                          {row.position && (
                            <div className="text-[11px] text-[#64748B]">{row.position}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.assets.length === 0 ? (
                            <span className="text-[#64748B]">{tr('Sin equipo asignado', 'No asset assigned', '未分配设备')}</span>
                          ) : (
                            <div className="space-y-1">
                              {row.assets.map((a) => (
                                <div key={a.id} className="font-mono text-[#F1F5F9]">
                                  <span className="text-sky-400">#{a.consecutiveNumber}</span>{' '}
                                  <span>{a.serial}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {row.employmentStatus !== 'ACTIVO' && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-medium">
                                {row.employmentStatus === 'BAJA'
                                  ? tr('BAJA', 'OFFBOARDED', '离职')
                                  : tr('RENUNCIA', 'RESIGNED', '辞职')}
                              </span>
                            )}
                            {row.hasTelework && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-medium">
                                <Home className="w-3 h-3" /> {tr('Teletrabajo', 'Telework', '远程办公')}
                              </span>
                            )}
                            {row.isLeader && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[10px] font-medium">
                                <Crown className="w-3 h-3" /> {tr('Líder', 'Leader', '组长')}
                              </span>
                            )}
                            {row.employmentStatus === 'ACTIVO' && !row.hasTelework && !row.isLeader && (
                              <span className="text-[#64748B]">{tr('Estándar', 'Standard', '普通')}</span>
                            )}
                          </div>
                        </td>
                        <td
                          className="py-2.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            {primaryAsset && (
                              <>
                                <button
                                  type="button"
                                  title={tr('Acta de entrega', 'Delivery certificate', '交付单')}
                                  onClick={() => openDoc('ACTA_ENTREGA', primaryAsset.id)}
                                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0B1324]"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title={tr('Acta de devolución', 'Return certificate', '归还单')}
                                  onClick={() => openDoc('ACTA_DEVOLUCION', primaryAsset.id)}
                                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0B1324]"
                                >
                                  <FileMinus2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              title={tr('Consultar historial', 'View history', '查看历史')}
                              onClick={() =>
                                navigate(
                                  `/historial?q=${encodeURIComponent(
                                    primaryAsset?.serial || row.fullName
                                  )}`
                                )
                              }
                              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0B1324]"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Focused Detail Panel */}
          {selectedRow && (
            <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#F1F5F9] truncate">
                    {selectedRow.fullName}
                  </h2>
                  <p className="text-xs text-[#94A3B8] font-mono mt-0.5">
                    {selectedRow.cedula || tr('Sin cédula registrada', 'No ID registered', '未登记身份证号')}
                  </p>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    {selectedRow.department || tr('Sin departamento', 'No department', '无部门')}
                    {selectedRow.position ? ` · ${selectedRow.position}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedKey(null)}
                  className="text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
                >
                  {t.common.close}
                </button>
              </div>

              <div className="border-t border-[#334155] pt-3 space-y-2">
                <div className="text-xs font-semibold text-[#F1F5F9]">
                  {tr(
                    `Equipos asignados (${selectedRow.assets.length})`,
                    `Assigned assets (${selectedRow.assets.length})`,
                    `已分配设备（${selectedRow.assets.length}）`
                  )}
                </div>
                {selectedRow.assets.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">
                    {tr(
                      'Este colaborador no tiene laptops asignadas actualmente.',
                      'This employee currently has no assigned laptops.',
                      '该员工目前没有分配的笔记本电脑。'
                    )}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedRow.assets.map((a) => (
                      <div
                        key={a.id}
                        className="p-3 rounded-lg bg-[#0B1324] border border-[#334155] space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-bold text-sky-400">
                            #{a.consecutiveNumber}
                          </span>
                          <span className="font-mono text-[#F1F5F9]">{a.serial}</span>
                        </div>
                        <div className="text-xs text-[#94A3B8] truncate">
                          {a.brand} {a.exactModel}
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                          <span className="text-[#94A3B8]">
                            {tr('Teletrabajo:', 'Telework:', '远程办公：')}{' '}
                            <strong className={a.telework?.isActive ? 'text-sky-300' : 'text-[#64748B]'}>
                              {a.telework?.isActive ? t.common.yes : t.common.no}
                            </strong>
                          </span>
                          <span className="text-[#334155]">·</span>
                          <span className="text-[#94A3B8]">
                            {tr('Líder:', 'Leader:', '组长：')}{' '}
                            <strong className={a.isLeader ? 'text-indigo-300' : 'text-[#64748B]'}>
                              {a.isLeader ? t.common.yes : t.common.no}
                            </strong>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-[#334155] pt-3 space-y-2">
                <div className="text-xs font-semibold text-[#F1F5F9]">
                  {tr('Acciones frecuentes', 'Common actions', '常用操作')}
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => openInInventory(selectedRow)}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
                  >
                    <Laptop className="w-3.5 h-3.5" />
                    {tr('Ver en inventario general', 'View in general inventory', '在总库存中查看')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDoc('ACTA_ENTREGA', selectedRow.assets[0]?.id)}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    {tr('Generar acta de entrega', 'Generate delivery form', '生成交付单')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDoc('ACTA_DEVOLUCION', selectedRow.assets[0]?.id)}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                  >
                    <FileMinus2 className="w-3.5 h-3.5" />
                    {tr('Generar acta de devolución', 'Generate return form', '生成归还单')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openDoc('HOJA_CONTROL_FIRMAS', selectedRow.assets[0]?.id)}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
                  >
                    <Signature className="w-3.5 h-3.5" />
                    {tr('Consultar hoja de firmas', 'View signature control sheet', '查看签字控制表')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/historial?q=${encodeURIComponent(
                          selectedRow.assets[0]?.serial || selectedRow.fullName
                        )}`
                      )
                    }
                    className="inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-[#0B1324] hover:bg-[#162442] text-[#94A3B8] hover:text-[#F1F5F9] border border-[#334155] rounded-lg"
                  >
                    <History className="w-3.5 h-3.5" />
                    {tr('Consultar historial', 'View history', '查看历史')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
