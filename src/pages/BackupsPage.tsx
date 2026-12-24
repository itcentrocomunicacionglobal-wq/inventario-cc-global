import { useRef, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { AlertTriangle, DatabaseBackup, Download, Upload } from 'lucide-react';
import {
  generateBackupFile,
  generateSqlBackupFile,
  parseAndValidateBackupFile,
  restoreBackupPayload,
  type BackupPayload,
} from '../services/backupService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

export default function BackupsPage() {
  const { refreshAll, activeAssets, historyEvents } = useInventory();
  const { hasRole } = useAuth();
  const { language, tr } = useLanguage();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const canBackup = hasRole(['SUPER_ADMIN', 'IT']);
  const isSuper = hasRole(['SUPER_ADMIN']);

  const [pendingPayload, setPendingPayload] = useState<BackupPayload | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleDownload = async () => {
    setBusy(true);
    try {
      const res = await generateBackupFile();
      await refreshAll();
      toast.success(
        tr(
          `Respaldo "${res.fileName}" descargado correctamente.`,
          `Backup "${res.fileName}" downloaded successfully.`,
          `备份文件“${res.fileName}”下载成功。`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al generar respaldo.', 'Error generating backup.', '生成备份失败。')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSql = async () => {
    setBusy(true);
    try {
      const res = await generateSqlBackupFile();
      await refreshAll();
      toast.success(
        tr(
          `Respaldo SQL "${res.fileName}" descargado correctamente.`,
          `SQL backup "${res.fileName}" downloaded successfully.`,
          `SQL 备份“${res.fileName}”下载成功。`
        )
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Error al generar respaldo SQL.', 'Error generating SQL backup.', '生成 SQL 备份失败。')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSelectFile = async (file: File) => {
    try {
      const payload = await parseAndValidateBackupFile(file);
      setPendingPayload(payload);
      toast.info(
        tr(
          `Respaldo válido detectado (esquema v${payload.schemaVersion}, ${payload.counts.assets || 0} equipos).`,
          `Valid backup detected (schema v${payload.schemaVersion}, ${payload.counts.assets || 0} assets).`,
          `检测到有效备份（结构 v${payload.schemaVersion}，共 ${payload.counts.assets || 0} 台设备）。`
        )
      );
    } catch (err) {
      setPendingPayload(null);
      toast.error(
        err instanceof Error
          ? err.message
          : tr('Archivo de respaldo inválido.', 'Invalid backup file.', '备份文件无效。')
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingPayload) return;
    await restoreBackupPayload(pendingPayload);
    await refreshAll();
    setPendingPayload(null);
    toast.success(
      tr(
        'Respaldo restaurado correctamente en IndexedDB.',
        'Backup restored successfully to IndexedDB.',
        '备份已成功恢复至本地 IndexedDB。'
      )
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">
            {tr('Respaldos y Restauración', 'Backups and Restore', '备份与恢复')}
          </h1>
        </div>
        <p className="text-sm text-[#94A3B8] mt-1">
          {tr(
            'Exportación local en JSON (esquema v2.0) y SQL compatible con MySQL. Nunca incluye contraseñas, sales ni tokens de sesión.',
            'Local export in JSON (schema v2.0) and MySQL-compatible SQL. Never includes passwords, salts, or session tokens.',
            '支持本地导出 JSON（结构 v2.0）与兼容 MySQL 的 SQL 文件，绝不包含密码、盐值或会话令牌。'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111C33] border border-[#334155] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <DatabaseBackup className="w-5 h-5 text-[#3B82F6]" />
            <h2 className="text-base font-semibold text-[#F1F5F9]">
              {tr('Generar respaldo local', 'Generate local backup', '生成本地备份')}
            </h2>
          </div>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            {tr(
              'Descarga un archivo .json (para restauración local) o .sql (listo para importar en MySQL/VS Code) con todas las colecciones operativas: equipos, historial, colaboradores, préstamos, garantías, mantenimiento, incidencias, teletrabajo, líderes, documentos, conteos, auditorías y tareas.',
              'Downloads a .json file (for local restore) or .sql file (ready to import into MySQL/VS Code) with all operational collections: assets, history, employees, loans, warranties, maintenance, incidents, telework, leaders, documents, counts, audits, and tasks.',
              '下载 .json（用于本地恢复）或 .sql（可直接导入 MySQL/VS Code）文件，包含所有运营数据集合：设备、历史、员工、借用、保修、维修、异常、远程办公、组长、单据、盘点、审计和任务。'
            )}
          </p>
          <div className="text-xs font-mono text-[#94A3B8] bg-[#0B1324] border border-[#334155] rounded-lg p-3 space-y-1">
            <div>
              {tr('Equipos activos actuales: ', 'Current active assets: ', '当前在用设备：')}
              <span className="text-[#F1F5F9]">{activeAssets.length}</span>
            </div>
            <div>
              {tr('Eventos de historial: ', 'History events: ', '历史事件数：')}
              <span className="text-[#F1F5F9]">{historyEvents.length}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={!canBackup || busy}
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {busy
                ? tr('Generando...', 'Generating...', '生成中...')
                : tr('Descargar respaldo JSON', 'Download JSON backup', '下载 JSON 备份')}
            </button>
            <button
              type="button"
              disabled={!canBackup || busy}
              onClick={handleDownloadSql}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              {tr('Descargar respaldo SQL (.sql)', 'Download SQL backup (.sql)', '下载 SQL 备份（.sql）')}
            </button>
          </div>
          <p className="text-[11px] text-[#94A3B8]">
            {tr(
              'Nota: la restauración interactiva en este navegador utiliza archivos .json. El archivo .sql está preparado para migración e importación directa en MySQL desde Visual Studio Code.',
              'Note: interactive browser restore uses .json files. The .sql file is prepared for direct migration and import into MySQL from Visual Studio Code.',
              '提示：浏览器内交互式恢复使用 .json 文件；.sql 文件用于迁移并在 Visual Studio Code 中直接导入 MySQL。'
            )}
          </p>
        </div>

        <div className="bg-[#111C33] border border-[#334155] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Upload className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-semibold text-[#F1F5F9]">
              {tr('Restaurar desde archivo JSON', 'Restore from JSON file', '从 JSON 文件恢复')}
            </h2>
          </div>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            {tr(
              'Exclusivo para SUPER_ADMIN. Reemplaza las colecciones operativas con el contenido del respaldo seleccionado sin alterar las cuentas de usuario existentes.',
              'SUPER_ADMIN only. Replaces operational collections with the selected backup without altering existing user accounts.',
              '仅限超级管理员（SUPER_ADMIN）。使用所选备份覆盖运营数据集合，不会更改现有用户账户。'
            )}
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSelectFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={!isSuper}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {tr('Seleccionar respaldo (.json)', 'Select backup (.json)', '选择备份文件（.json）')}
          </button>

          {pendingPayload && (
            <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-4 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-amber-300">
                <AlertTriangle className="w-4 h-4" />
                {tr('Vista previa del respaldo', 'Backup preview', '备份预览')}
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[#F1F5F9] font-mono">
                <span>{tr('Esquema: ', 'Schema: ', '结构：')}v{pendingPayload.schemaVersion}</span>
                <span>{tr('Creado por: ', 'Created by: ', '创建人：')}{pendingPayload.createdBy}</span>
                <span>{tr('Equipos: ', 'Assets: ', '设备：')}{pendingPayload.counts.assets || 0}</span>
                <span>{tr('Historial: ', 'History: ', '历史：')}{pendingPayload.counts.history || 0}</span>
                <span>{tr('Préstamos: ', 'Loans: ', '借用：')}{pendingPayload.counts.loans || 0}</span>
                <span>{tr('Garantías: ', 'Warranties: ', '保修：')}{pendingPayload.counts.warranties || 0}</span>
                <span>{tr('Mantenimiento: ', 'Maintenance: ', '维修：')}{pendingPayload.counts.maintenance || 0}</span>
                <span>{tr('Incidencias: ', 'Incidents: ', '异常：')}{pendingPayload.counts.incidents || 0}</span>
              </div>
              {pendingPayload.createdAt && (
                <div className="text-[#94A3B8]">
                  {tr('Fecha: ', 'Date: ', '日期：')}{formatNicaraguaDateTime(pendingPayload.createdAt, language)}
                </div>
              )}
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-[#F1F5F9] font-medium rounded-lg"
              >
                {tr('Restaurar respaldo ahora', 'Restore backup now', '立即恢复备份')}
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirmRestore}
        title={tr('Confirmar restauración de respaldo', 'Confirm backup restore', '确认恢复备份')}
        description={tr(
          `Esta acción reemplazará los datos operativos actuales con el respaldo ${pendingPayload?.backupId || ''}. Recomendamos descargar primero un respaldo actual.`,
          `This action will replace current operational data with backup ${pendingPayload?.backupId || ''}. We recommend downloading a current backup first.`,
          `此操作将使用备份 ${pendingPayload?.backupId || ''} 替换当前运营数据，建议先下载当前备份。`
        )}
        confirmLabel={tr('Sí, restaurar', 'Yes, restore', '确认恢复')}
        destructive
      />
    </div>
  );
}
