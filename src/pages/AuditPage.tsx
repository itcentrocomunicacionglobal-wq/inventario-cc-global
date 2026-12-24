import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useSearchParams } from 'react-router-dom';
import { Download, History, Search } from 'lucide-react';
import type { HistoryEventType } from '../types';
import { formatNicaraguaDateTime } from '../services/clockService';
import { normalizeText } from '../services/validationService';
import { exportHistoryToExcel } from '../services/excelExportService';
import { useInventory } from '../contexts/InventoryContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { EmptyState } from '../components/ui/EmptyState';

const EVENT_TYPES: HistoryEventType[] = [
  'ALTA',
  'ASIGNACION',
  'LIBERACION',
  'CAMBIO_EQUIPO',
  'BAJA_RENUNCIA',
  'PRESTAMO',
  'DEVOLUCION',
  'MANTENIMIENTO',
  'GARANTIA',
  'TELETRABAJO',
  'LIDER',
  'PERDIDA',
  'RECUPERACION',
  'FOTOGRAFIA',
  'CEDULA',
  'IMPORTACION',
  'RESTAURACION',
  'PAPELERA',
  'ELIMINACION_DEFINITIVA',
  'EDICION_SILENCIOSA',
  'EXPORTACION',
  'COMENTARIO',
  'USUARIO',
  'RESPALDO',
];

export default function AuditPage() {
  const { historyEvents } = useInventory();
  const { language, tr } = useLanguage();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [eventType, setEventType] = useState<'TODOS' | HistoryEventType>('TODOS');
  const [includeSilent, setIncludeSilent] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setQuery(q);
  }, [searchParams]);

  const filtered = useMemo(() => {
    const nq = normalizeText(query);
    return historyEvents.filter((e) => {
      if (!includeSilent && e.isSilentEdit) return false;
      if (eventType !== 'TODOS' && e.eventType !== eventType) return false;
      if (!nq) return true;
      return normalizeText(`${e.assetSerial || ''} ${e.assetConsecutive || ''} ${e.actorFullName} ${e.actorUsername} ${e.description} ${e.eventType}`).includes(nq);
    });
  }, [historyEvents, query, eventType, includeSilent]);

  const eventLabel = (type: HistoryEventType): string => {
    const map: Record<HistoryEventType, string> = {
      ALTA: tr('Alta', 'Created', '新增入库'),
      ASIGNACION: tr('Asignación', 'Assignment', '分配'),
      LIBERACION: tr('Liberación', 'Release', '释放'),
      CAMBIO_EQUIPO: tr('Cambio de equipo', 'Swap', '更换设备'),
      BAJA_RENUNCIA: tr('Baja / Renuncia', 'Offboarding / Resignation', '离职 / 辞职'),
      PRESTAMO: tr('Préstamo', 'Loan', '借用'),
      DEVOLUCION: tr('Devolución', 'Return', '归还'),
      MANTENIMIENTO: tr('Mantenimiento', 'Maintenance', '内部维修'),
      GARANTIA: tr('Garantía', 'Warranty', '保修'),
      TELETRABAJO: tr('Teletrabajo', 'Telework', '远程办公'),
      LIDER: tr('Líder', 'Leader', '组长/主管'),
      PERDIDA: tr('Pérdida', 'Lost', '遗失'),
      RECUPERACION: tr('Recuperación', 'Recovery', '找回'),
      FOTOGRAFIA: tr('Fotografía', 'Photo', '照片'),
      CEDULA: tr('Cédula', 'ID number', '证件号'),
      IMPORTACION: tr('Importación', 'Import', '导入'),
      RESTAURACION: tr('Restauración', 'Restore', '恢复'),
      PAPELERA: tr('Papelera', 'Trash', '回收站'),
      ELIMINACION_DEFINITIVA: tr('Eliminación definitiva', 'Permanent delete', '永久删除'),
      EDICION_SILENCIOSA: tr('Edición silenciosa', 'Silent edit', '静默编辑'),
      EXPORTACION: tr('Exportación', 'Export', '导出'),
      COMENTARIO: tr('Comentario', 'Comment', '备注'),
      USUARIO: tr('Usuario', 'User', '用户'),
      RESPALDO: tr('Respaldo', 'Backup', '备份'),
    };
    return map[type] || type;
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const name = await exportHistoryToExcel(filtered, language, eventType === 'TODOS' ? tr('Todos los eventos', 'All events', '全部事件') : eventLabel(eventType));
      toast.success(tr(`Excel exportado: ${name}`, `Excel exported: ${name}`, `已导出 Excel：${name}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Error al exportar Excel.', 'Excel export failed.', '导出 Excel 失败。'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Historial y Auditoría Global', 'Global History and Audit', '全局历史与审计')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Registro cronológico inmutable de operaciones en zona horaria America/Managua (sin contraseñas ni tokens).',
              'Immutable chronological log of operations in America/Managua timezone (no passwords or tokens).',
              '按 America/Managua 时区记录的不可变操作日志（不包含密码或令牌）。'
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={exporting || filtered.length === 0}
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          {tr('Exportar Excel', 'Export Excel', '导出 Excel')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 bg-[#111C33] border border-[#334155] rounded-xl p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr(
              'Buscar serial, consecutivo, actor, descripción...',
              'Search serial, consecutive, actor, description...',
              '搜索序列号、顺序号、操作人、描述...'
            )}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-9 pr-3 py-2 text-xs text-[#F1F5F9]"
          />
        </div>
        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value as typeof eventType)}
          className="rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
        >
          <option value="TODOS">{tr('Todos los eventos', 'All events', '全部事件')}</option>
          {EVENT_TYPES.map((et) => (
            <option key={et} value={et}>{eventLabel(et)}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs text-[#94A3B8] cursor-pointer">
          <input
            type="checkbox"
            checked={includeSilent}
            onChange={(e) => setIncludeSilent(e.target.checked)}
            className="accent-[#2563EB]"
          />
          {tr('Incluir ediciones silenciosas', 'Include silent edits', '包含静默编辑')}
        </label>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={tr('Sin eventos registrados', 'No events recorded', '暂无操作记录')}
          description={tr(
            'Las acciones realizadas en el sistema quedarán trazadas aquí.',
            'Actions performed in the system will be traced here.',
            '系统中的所有操作都会在此留痕。'
          )}
        />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#334155] flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
            <History className="w-4 h-4 text-[#3B82F6]" />
            {tr(
              `Mostrando ${Math.min(filtered.length, 300)} de ${filtered.length} eventos`,
              `Showing ${Math.min(filtered.length, 300)} of ${filtered.length} events`,
              `显示 ${Math.min(filtered.length, 300)} / ${filtered.length} 条事件`
            )}
          </div>
          <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-2.5 px-3">{tr('Fecha y Hora', 'Date & Time', '日期与时间')}</th>
                  <th className="py-2.5 px-3">{tr('Tipo', 'Type', '类型')}</th>
                  <th className="py-2.5 px-3">{tr('Equipo', 'Asset', '设备')}</th>
                  <th className="py-2.5 px-3">{tr('Descripción', 'Description', '描述')}</th>
                  <th className="py-2.5 px-3">{tr('Responsable', 'Responsible', '操作人')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filtered.slice(0, 300).map((e) => (
                  <tr key={e.id} className="hover:bg-[#162442]/40">
                    <td className="py-2 px-3 font-mono text-[#94A3B8] whitespace-nowrap">
                      {formatNicaraguaDateTime(e.timestamp, language)}
                    </td>
                    <td className="py-2 px-3 font-semibold text-sky-400 whitespace-nowrap">{eventLabel(e.eventType)}</td>
                    <td className="py-2 px-3 font-mono text-[#F1F5F9] whitespace-nowrap">
                      {e.assetSerial ? `#${e.assetConsecutive || ''} ${e.assetSerial}` : tr('Sistema', 'System', '系统')}
                    </td>
                    <td className="py-2 px-3 text-[#F1F5F9]">{e.description}</td>
                    <td className="py-2 px-3 text-[#94A3B8] whitespace-nowrap">{e.actorFullName} ({e.actorRole})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
