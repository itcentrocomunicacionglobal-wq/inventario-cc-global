import { useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useSearchParams } from 'react-router-dom';
import { Download, FileSpreadsheet } from 'lucide-react';
import { computeMissingPhotoAlert, type LaptopAsset } from '../types';
import { exportInventoryToExcel, exportStatsReportToExcel } from '../services/excelExportService';
import { useInventory } from '../contexts/InventoryContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';

interface ReportPreset {
  id: string;
  title: string;
  description: string;
  contextLabel: string;
  filter: (a: LaptopAsset) => boolean;
}

export default function ReportsPage() {
  const { activeAssets, stats } = useInventory();
  const { tr, language } = useLanguage();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [busyId, setBusyId] = useState<string | null>(null);
  const isExportView = searchParams.get('vista') === 'exportar';

  const presets: ReportPreset[] = [
    {
      id: 'all',
      title: tr('Inventario General Completo', 'Full General Inventory', '完整总库存'),
      description: tr(
        'Todos los equipos activos con hoja principal y hoja de resumen.',
        'All active assets with main sheet and summary sheet.',
        '全部在用设备，包含主明细表与汇总表。'
      ),
      contextLabel: 'General',
      filter: () => true,
    },
    {
      id: 'assigned',
      title: tr('Equipos Asignados', 'Assigned Assets', '已分配设备'),
      description: tr(
        'Laptops actualmente asignadas a colaboradores.',
        'Laptops currently assigned to employees.',
        '当前已分配给员工的笔记本电脑。'
      ),
      contextLabel: 'Asignados',
      filter: (a) => a.primaryStatus === 'ASIGNADO',
    },
    {
      id: 'available',
      title: tr('Equipos Disponibles', 'Available Assets', '可用设备'),
      description: tr(
        'Stock operativo disponible en bodega IT.',
        'Operational stock available in IT warehouse.',
        'IT 仓库内可供分配的库存设备。'
      ),
      contextLabel: 'Disponibles',
      filter: (a) => a.primaryStatus === 'DISPONIBLE',
    },
    {
      id: 'maintenance',
      title: tr('Mantenimiento Interior', 'Internal Maintenance', '内部维修'),
      description: tr(
        'Equipos en taller técnico o pendientes de reparación.',
        'Assets in the technical workshop or pending repair.',
        '正在技术车间检修或待维修的设备。'
      ),
      contextLabel: 'Mantenimiento',
      filter: (a) => a.primaryStatus === 'MANTENIMIENTO_INTERIOR',
    },
    {
      id: 'loaned',
      title: tr('En Préstamo Temporal', 'Temporarily Loaned', '临时借用中'),
      description: tr(
        'Equipos con indicador de préstamo activo.',
        'Assets with an active temporary loan indicator.',
        '当前处于临时借用状态的设备。'
      ),
      contextLabel: 'Prestamos',
      filter: (a) => a.isLoaned,
    },
    {
      id: 'warranty',
      title: tr('Con Garantía Activa', 'Active Warranty', '保修有效'),
      description: tr(
        'Equipos cubiertos por garantía de proveedor o fábrica.',
        'Assets covered by vendor or factory warranty.',
        '受供应商或原厂保修覆盖的设备。'
      ),
      contextLabel: 'Garantias',
      filter: (a) => a.isWarranty,
    },
    {
      id: 'lost',
      title: tr('Reportados como Perdidos', 'Reported as Lost', '已报失设备'),
      description: tr(
        'Equipos con indicador de pérdida activo.',
        'Assets with an active lost indicator.',
        '当前标记为遗失的设备。'
      ),
      contextLabel: 'Perdidos',
      filter: (a) => a.isLost,
    },
    {
      id: 'telework',
      title: tr('En Teletrabajo', 'Telework Authorized', '远程办公中'),
      description: tr(
        'Equipos con autorización de teletrabajo vigente.',
        'Assets with an active telework authorization.',
        '当前具备有效远程办公授权的设备。'
      ),
      contextLabel: 'Teletrabajo',
      filter: (a) => Boolean(a.telework?.isActive),
    },
    {
      id: 'leaders',
      title: tr('Equipos de Líderes', 'Leader Assets', '组长/主管设备'),
      description: tr(
        'Laptops asignadas a líderes de operación o gerencia.',
        'Laptops assigned to operations leaders or management.',
        '分配给运营组长或管理层的笔记本电脑。'
      ),
      contextLabel: 'Lideres',
      filter: (a) => a.isLeader,
    },
    {
      id: 'photo',
      title: tr('Alerta Falta Foto', 'Missing Photo Alert', '缺少照片提醒'),
      description: tr(
        'Equipos asignados pendientes de fotografía del asociado.',
        'Assigned assets missing an employee handover photo.',
        '已分配但尚未上传员工手持照片的设备。'
      ),
      contextLabel: 'Falta_Foto',
      filter: (a) => computeMissingPhotoAlert(a),
    },
  ];

  const handleRun = async (preset: ReportPreset) => {
    setBusyId(preset.id);
    try {
      const subset = activeAssets.filter(preset.filter);
      const fileName = await exportInventoryToExcel(subset, preset.contextLabel, language);
      toast.success(
        tr(
          `Archivo "${fileName}" generado (${subset.length} registros).`,
          `File "${fileName}" generated (${subset.length} records).`,
          `已生成文件“${fileName}”（共 ${subset.length} 条记录）。`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al exportar Excel.', 'Error exporting Excel.', '导出 Excel 失败。')
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {isExportView
                ? tr('Exportación Excel (.xlsx)', 'Excel Export (.xlsx)', 'Excel 导出（.xlsx）')
                : tr('Estadísticas y Reportes', 'Statistics and Reports', '统计与报表')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Cada archivo .xlsx incluye pestaña de Inventario con filtros automáticos y pestaña Resumen con fecha America/Managua.',
              'Each .xlsx file includes an Inventory tab with auto-filters and a Summary tab with America/Managua timestamp.',
              '每个 .xlsx 文件均包含带自动筛选的库存工作表与含 America/Managua 时间戳的汇总表。'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyId === 'stats' || activeAssets.length === 0}
            onClick={async () => {
              setBusyId('stats');
              try {
                const fileName = await exportStatsReportToExcel(activeAssets, stats, language);
                toast.success(
                  tr(
                    `Reporte estadístico "${fileName}" generado.`,
                    `Statistics report "${fileName}" generated.`,
                    `已生成统计报告“${fileName}”。`
                  )
                );
              } catch (err) {
                toast.error(err instanceof Error ? err.message : tr('Error al exportar Excel.', 'Error exporting Excel.', '导出 Excel 失败。'));
              } finally {
                setBusyId(null);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors disabled:opacity-40"
          >
            <FileSpreadsheet className="w-4 h-4 text-sky-400" />
            {busyId === 'stats'
              ? tr('Generando...', 'Generating...', '生成中...')
              : tr('Resumen estadístico (.xlsx)', 'Statistics summary (.xlsx)', '统计汇总（.xlsx）')}
          </button>
          <button
            type="button"
            disabled={busyId === 'all' || activeAssets.length === 0}
            onClick={() => handleRun(presets[0])}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg transition-colors disabled:opacity-40"
          >
            <Download className="w-4 h-4" />
            {busyId === 'all'
              ? tr('Generando...', 'Generating...', '生成中...')
              : tr('Exportar general (.xlsx)', 'Export all (.xlsx)', '导出总库存（.xlsx）')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {presets.map((preset) => {
          const count = activeAssets.filter(preset.filter).length;
          return (
            <div
              key={preset.id}
              className="bg-[#111C33] border border-[#334155] rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#F1F5F9]">{preset.title}</h2>
                  <span className="font-mono text-sm font-bold text-sky-400 tabular-nums">{count}</span>
                </div>
                <p className="text-xs text-[#94A3B8] mt-1.5 leading-relaxed">{preset.description}</p>
              </div>
              <button
                type="button"
                disabled={busyId === preset.id || count === 0}
                onClick={() => handleRun(preset)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg transition-colors disabled:opacity-40"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {busyId === preset.id
                  ? tr('Generando...', 'Generating...', '生成中...')
                  : tr('Descargar .xlsx', 'Download .xlsx', '下载 .xlsx')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
