import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import {
  Barcode,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  Printer,
  Search,
  Unplug,
} from 'lucide-react';
import type { LaptopAsset } from '../types';
import type { LabelPrintLog } from '../types/extended';
import { listLabelPrintLogs, logLabelPrintBatch } from '../services/leaderAndDocService';
import { buildNiimbotBarcodePayload } from '../services/niimbotPrinterService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { normalizeText } from '../services/validationService';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMessage } from '../i18n/translations';
import { useNiimbotPrinter } from '../hooks/useNiimbotPrinter';
import { NiimbotLabelModal } from '../components/inventory/NiimbotLabelModal';
import { EmptyState } from '../components/ui/EmptyState';
import { PrimaryStatusLabel } from '../components/ui/StatusText';

export default function LabelsPage() {
  const { activeAssets } = useInventory();
  const { hasRole } = useAuth();
  const { t, language } = useLanguage();
  const toast = useToast();
  const printer = useNiimbotPrinter();
  const canPrint = hasRole(['SUPER_ADMIN', 'IT']);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ASIGNADO' | 'DISPONIBLE' | 'MANTENIMIENTO_INTERIOR'>('TODOS');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewAssets, setPreviewAssets] = useState<LaptopAsset[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [logs, setLogs] = useState<LabelPrintLog[]>([]);
  const [printingId, setPrintingId] = useState<string | null>(null);

  const loadLogs = async () => {
    try {
      setLogs(await listLabelPrintLogs());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadLogs();
  }, [modalOpen]);

  const filtered = useMemo(() => {
    const nq = normalizeText(query);
    return activeAssets.filter((a) => {
      if (statusFilter !== 'TODOS' && a.primaryStatus !== statusFilter) return false;
      if (!nq) return true;
      const combined = buildNiimbotBarcodePayload(a);
      return normalizeText(`${combined} ${a.consecutiveNumber} ${a.serial} ${a.brand} ${a.exactModel} ${a.assignedUser?.fullName}`).includes(nq);
    });
  }, [activeAssets, query, statusFilter]);

  const selectedAssets = useMemo(
    () => activeAssets.filter((a) => selectedIds.includes(a.id)),
    [activeAssets, selectedIds]
  );

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectVisibleBatch = () => {
    const ids = filtered.slice(0, 50).map((a) => a.id);
    setSelectedIds(ids);
  };

  const openPreview = (assets: LaptopAsset[]) => {
    setPreviewAssets(assets);
    setModalOpen(true);
  };

  const handleConnect = async () => {
    try {
      const state = await printer.connect();
      if (state.status === 'connected') {
        toast.info(state.lastMessage || formatMessage(t.labels.btStatusConnected, { device: state.deviceName || 'NIIMBOT' }));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.labels.connectError);
    }
  };

  const handleDisconnect = async () => {
    await printer.disconnect();
    toast.info(t.labels.disconnectedToast);
  };

  const handleQuickBluetoothPrint = async (asset: LaptopAsset) => {
    setPrintingId(asset.id);
    try {
      const res = await printer.printLabels([asset]);
      if (res.ok) {
        await logLabelPrintBatch([
          {
            assetId: asset.id,
            assetSerial: asset.serial,
            assetConsecutive: asset.consecutiveNumber,
            quantity: 1,
          },
        ]);
        await loadLogs();
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } finally {
      setPrintingId(null);
    }
  };

  if (!canPrint) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">{t.labels.title}</h1>
        </div>
        <EmptyState title={t.common.restrictedAccess} description={t.labels.restrictedDesc} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">{t.labels.title}</h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {formatMessage(t.labels.subtitle, { payload: 'SERIAL CONSECUTIVO' })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={selectVisibleBatch}
            className="px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
          >
            {t.labels.selectBatch}
          </button>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3.5 py-2 text-xs font-medium bg-[#111C33] text-[#94A3B8] border border-[#334155] rounded-lg"
            >
              {formatMessage(t.labels.clearCount, { count: selectedIds.length })}
            </button>
          )}
          <button
            type="button"
            disabled={selectedAssets.length === 0}
            onClick={() => openPreview(selectedAssets)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg disabled:opacity-50"
          >
            <Barcode className="w-4 h-4" />
            {formatMessage(t.labels.previewPrint, { count: selectedAssets.length })}
          </button>
        </div>
      </div>

      {/* Real Web Bluetooth Printer Connection Panel */}
      <div className="bg-[#111C33] border border-[#334155] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                printer.isConnected
                  ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-400'
                  : !printer.isSupported
                  ? 'bg-amber-950/40 border-amber-500/40 text-amber-400'
                  : 'bg-[#0B1324] border-[#334155] text-[#94A3B8]'
              }`}
            >
              {printer.isConnected ? (
                <BluetoothConnected className="w-4 h-4" />
              ) : !printer.isSupported ? (
                <BluetoothOff className="w-4 h-4" />
              ) : (
                <Bluetooth className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F1F5F9] truncate">
                {printer.isConnected
                  ? formatMessage(t.labels.printerConnected, { device: printer.deviceName || 'NIIMBOT' })
                  : !printer.isSupported
                  ? t.labels.btUnsupported
                  : t.labels.printerDisconnected}
              </div>
              <div className="text-xs text-[#94A3B8]">
                {printer.isConnected
                  ? printer.protocolDriverReady
                    ? t.labels.btReady
                    : t.labels.btPendingNote
                  : t.labels.btWindowsNote}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!printer.isConnected ? (
              <button
                type="button"
                disabled={!printer.isSupported || printer.isConnecting}
                onClick={handleConnect}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#3B82F6] text-white rounded-lg disabled:opacity-50"
              >
                <Bluetooth className="w-3.5 h-3.5" />
                {printer.isConnecting ? t.labels.searchingBtn : t.labels.connectBtn}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
              >
                <Unplug className="w-3.5 h-3.5" />
                {t.labels.disconnectBtn}
              </button>
            )}
          </div>
        </div>

        {(printer.lastError || printer.lastMessage) && (
          <div
            className={`px-3 py-2 rounded-lg text-xs border ${
              printer.lastError
                ? 'bg-rose-950/30 border-rose-500/40 text-rose-200'
                : 'bg-sky-950/30 border-sky-500/40 text-sky-200'
            }`}
          >
            {printer.lastError || printer.lastMessage}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.labels.searchPlaceholder}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-9 pr-3 py-2 text-xs text-[#F1F5F9]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-xs text-[#F1F5F9]"
        >
          <option value="TODOS">{t.labels.allStatuses}</option>
          <option value="ASIGNADO">{t.status.ASIGNADO}</option>
          <option value="DISPONIBLE">{t.status.DISPONIBLE}</option>
          <option value="MANTENIMIENTO_INTERIOR">{t.status.MANTENIMIENTO_INTERIOR}</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title={t.labels.emptyTitle} description={t.labels.emptyDesc} />
      ) : (
        <div className="bg-[#111C33] border border-[#334155] rounded-xl overflow-hidden">
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-[#0B1324] border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-2.5 px-4 w-10">{t.labels.cols.sel}</th>
                  <th className="py-2.5 px-4 font-medium">{t.labels.cols.consecutive}</th>
                  <th className="py-2.5 px-4 font-medium">{t.labels.cols.serial}</th>
                  <th className="py-2.5 px-4 font-medium">{t.labels.cols.code128}</th>
                  <th className="py-2.5 px-4 font-medium">{t.labels.cols.model}</th>
                  <th className="py-2.5 px-4 font-medium">{t.labels.cols.status}</th>
                  <th className="py-2.5 px-4 font-medium">{t.labels.cols.collaborator}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t.labels.cols.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {filtered.slice(0, 150).map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => toggleId(a.id)}
                    className="cursor-pointer hover:bg-[#162442]/50"
                  >
                    <td className="py-2 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(a.id)}
                        onChange={() => {}}
                        className="accent-[#2563EB]"
                      />
                    </td>
                    <td className="py-2 px-4 font-mono text-[#94A3B8] tabular-nums">#{String(a.consecutiveNumber).padStart(3, '0')}</td>
                    <td className="py-2 px-4 font-mono text-[#F1F5F9]">{a.serial}</td>
                    <td className="py-2 px-4 font-mono text-sky-300 whitespace-pre">{buildNiimbotBarcodePayload(a)}</td>
                    <td className="py-2 px-4 text-[#F1F5F9]">{a.brand} {a.exactModel}</td>
                    <td className="py-2 px-4"><PrimaryStatusLabel status={a.primaryStatus} /></td>
                    <td className="py-2 px-4 text-[#94A3B8]">{a.assignedUser?.fullName || '—'}</td>
                    <td
                      className="py-2 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openPreview([a])}
                          title={t.labels.previewTooltip}
                          className="p-1.5 rounded text-[#94A3B8] hover:text-[#3B82F6] hover:bg-[#0B1324]"
                        >
                          <Barcode className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!printer.isConnected || printingId === a.id}
                          onClick={() => void handleQuickBluetoothPrint(a)}
                          title={
                            printer.isConnected
                              ? formatMessage(t.inventory.printConnectedTooltip, { device: printer.deviceName || 'NIIMBOT' })
                              : t.inventory.printDisconnectedTooltip
                          }
                          className="p-1.5 rounded text-[#94A3B8] hover:text-emerald-400 hover:bg-[#0B1324] disabled:opacity-35 disabled:hover:text-[#94A3B8] disabled:hover:bg-transparent disabled:cursor-not-allowed"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Print History */}
      <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#F1F5F9]">
          {formatMessage(t.labels.historyTitle, { count: logs.length })}
        </h2>
        {logs.length === 0 ? (
          <p className="text-xs text-[#94A3B8]">{t.labels.noLogs}</p>
        ) : (
          <div className="overflow-x-auto max-h-60 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-2 pr-3">{t.labels.cols.date}</th>
                  <th className="py-2 px-3">{t.labels.cols.equipment}</th>
                  <th className="py-2 px-3">{t.labels.cols.reason}</th>
                  <th className="py-2 px-3">{t.labels.cols.qty}</th>
                  <th className="py-2 pl-3">{t.labels.cols.user}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {logs.slice(0, 40).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 text-[#94A3B8] tabular-nums">{formatNicaraguaDateTime(l.printedAt, language)}</td>
                    <td className="py-2 px-3 font-mono text-[#F1F5F9]">#{l.assetConsecutive} · {l.assetSerial}</td>
                    <td className="py-2 px-3 text-sky-400 font-medium">{l.reason}</td>
                    <td className="py-2 px-3 font-mono text-[#F1F5F9]">{l.quantity}</td>
                    <td className="py-2 pl-3 text-[#94A3B8]">{l.printedBy.fullName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <NiimbotLabelModal
        open={modalOpen}
        assets={previewAssets}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
