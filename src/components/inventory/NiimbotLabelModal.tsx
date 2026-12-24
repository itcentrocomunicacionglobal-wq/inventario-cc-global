import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Bluetooth, BluetoothConnected, BluetoothOff, Printer, Unplug } from 'lucide-react';
import type { LaptopAsset } from '../../types';
import { Modal } from '../ui/Modal';
import { logLabelPrintBatch } from '../../services/leaderAndDocService';
import { buildNiimbotBarcodePayload } from '../../services/niimbotPrinterService';
import { useNiimbotPrinter } from '../../hooks/useNiimbotPrinter';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';

interface NiimbotLabelModalProps {
  open: boolean;
  assets: LaptopAsset[];
  onClose: () => void;
}

const PRINT_PAGE_STYLE_ID = 'niimbot-print-page-style';

function injectNiimbotPageRule() {
  if (typeof document === 'undefined') return;
  let styleEl = document.getElementById(PRINT_PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PRINT_PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = '@page { size: 50mm 30mm; margin: 0 !important; }';
}

function removeNiimbotPageRule() {
  if (typeof document === 'undefined') return;
  const styleEl = document.getElementById(PRINT_PAGE_STYLE_ID);
  if (styleEl) styleEl.remove();
}

/**
 * Generates a crisp high-contrast horizontal Code 128 linear barcode
 * matching the physical 50 x 30 mm NIIMBOT reference label:
 * wide dominant black bars on pure white background with balanced margins.
 */
export function Code128Barcode({
  value,
  forPrint = false,
}: {
  value: string;
  forPrint?: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        displayValue: false,
        lineColor: '#000000',
        background: '#FFFFFF',
        width: 2,
        height: forPrint ? 76 : 72,
        margin: 0,
      });
    } catch {
      while (svgRef.current.firstChild) {
        svgRef.current.removeChild(svgRef.current.firstChild);
      }
    }
  }, [value, forPrint]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={`Code 128: ${value}`}
      className="w-full h-full block"
      preserveAspectRatio="none"
    />
  );
}

/**
 * Exact physical 50 x 30 mm NIIMBOT label card (5 cm x 3 cm).
 * Prints EXCLUSIVELY:
 *   Code 128 linear barcode encoding "<SERIAL>  <CONSECUTIVO>" (exact two spaces)
 *   Single-line human-readable text "<SERIAL>  <CONSECUTIVO>" (exact two spaces)
 * No words "SERIAL" or "CONSECUTIVO", no brand, model, description, collaborator, or company name.
 */
export function NiimbotLabelCard({
  asset,
  forPrint = false,
}: {
  asset: LaptopAsset;
  forPrint?: boolean;
}) {
  const payload = buildNiimbotBarcodePayload(asset);

  return (
    <div
      className={
        forPrint
          ? 'niimbot-label-print niimbot-label-surface box-border flex flex-col items-center justify-between'
          : 'niimbot-label-surface w-[50mm] h-[30mm] px-[2.5mm] py-[2mm] rounded-[2mm] border border-[#334155]/70 shadow-sm flex flex-col items-center justify-between box-border overflow-hidden shrink-0'
      }
    >
      <div className="w-full flex-1 min-h-0 flex items-center justify-center">
        <Code128Barcode value={payload} forPrint={forPrint} />
      </div>

      <div
        className="w-full pt-[1mm] text-center font-mono font-semibold text-black whitespace-pre overflow-hidden text-ellipsis tracking-[0.02em] leading-none"
        style={{ fontSize: '7.5pt' }}
      >
        {payload}
      </div>
    </div>
  );
}

export function NiimbotLabelModal({ open, assets, onClose }: NiimbotLabelModalProps) {
  const toast = useToast();
  const { t } = useLanguage();
  const printer = useNiimbotPrinter();
  const [sendingBt, setSendingBt] = useState(false);

  useEffect(() => {
    const onAfterPrint = () => removeNiimbotPageRule();
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      removeNiimbotPageRule();
    };
  }, []);

  const handleBrowserPrint = async () => {
    const valid = assets.filter((a) => a.serial.trim() && a.consecutiveNumber > 0);
    if (valid.length === 0) {
      toast.error(t.labels.noValidLabels);
      return;
    }
    try {
      await logLabelPrintBatch(
        valid.map((a) => ({
          assetId: a.id,
          assetSerial: a.serial,
          assetConsecutive: a.consecutiveNumber,
          quantity: 1,
        }))
      );
      toast.info(t.labels.browserPrintToast);
      injectNiimbotPageRule();
      window.setTimeout(() => {
        window.print();
        window.setTimeout(removeNiimbotPageRule, 1500);
      }, 150);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.labels.printLogError);
    }
  };

  const handleBluetoothConnect = async () => {
    try {
      const state = await printer.connect();
      if (state.status === 'connected') {
        toast.info(state.lastMessage || formatMessage(t.labels.btStatusConnected, { device: state.deviceName || 'NIIMBOT' }));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.labels.connectError);
    }
  };

  const handleBluetoothDisconnect = async () => {
    await printer.disconnect();
    toast.info(t.labels.disconnectedToast);
  };

  const handleBluetoothPrint = async () => {
    setSendingBt(true);
    try {
      const res = await printer.printLabels(assets);
      if (res.ok) {
        await logLabelPrintBatch(
          assets
            .filter((a) => a.serial.trim() && a.consecutiveNumber > 0)
            .map((a) => ({
              assetId: a.id,
              assetSerial: a.serial,
              assetConsecutive: a.consecutiveNumber,
              quantity: 1,
            }))
        );
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } finally {
      setSendingBt(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={formatMessage(t.labels.modalTitle, { count: assets.length })}
        subtitle={t.labels.modalSubtitle}
        maxWidth="4xl"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {!printer.isConnected ? (
                <button
                  type="button"
                  disabled={!printer.isSupported || printer.isConnecting}
                  onClick={handleBluetoothConnect}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
                >
                  <Bluetooth className="w-3.5 h-3.5 text-sky-400" />
                  {printer.isConnecting ? t.labels.searchingBtn : t.labels.connectShort}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleBluetoothDisconnect}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#94A3B8] border border-[#334155] rounded-lg"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                    {t.labels.disconnectBtn}
                  </button>
                  <button
                    type="button"
                    disabled={sendingBt || assets.length === 0}
                    onClick={handleBluetoothPrint}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg disabled:opacity-50"
                  >
                    <BluetoothConnected className="w-3.5 h-3.5" />
                    {sendingBt ? t.labels.sendingBtn : t.labels.printBtBtn}
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#162442]"
              >
                {t.common.close}
              </button>
              <button
                type="button"
                onClick={handleBrowserPrint}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-white rounded-lg"
              >
                <Printer className="w-4 h-4" />
                {t.labels.browserPrintBtn}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#0B1324] border border-[#334155] text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {printer.isConnected ? (
                <BluetoothConnected className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : !printer.isSupported ? (
                <BluetoothOff className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Bluetooth className="w-4 h-4 text-[#94A3B8] shrink-0" />
              )}
              <span className="text-[#F1F5F9] truncate">
                {printer.isConnected
                  ? formatMessage(t.labels.btStatusConnected, { device: printer.deviceName || 'NIIMBOT' })
                  : !printer.isSupported
                  ? t.labels.btStatusUnsupported
                  : t.labels.btStatusDisconnected}
              </span>
            </div>
            <span className="text-[11px] text-[#94A3B8] shrink-0">
              50 × 30 mm (5 × 3 cm) · Code 128
            </span>
          </div>

          {(printer.lastError || printer.lastMessage) && (
            <div
              className={`px-3.5 py-2 rounded-lg text-xs border ${
                printer.lastError
                  ? 'bg-rose-950/30 border-rose-500/40 text-rose-200'
                  : 'bg-sky-950/30 border-sky-500/40 text-sky-200'
              }`}
            >
              {printer.lastError || printer.lastMessage}
            </div>
          )}

          {/* True physical 50 x 30 mm label preview */}
          <div className="flex flex-wrap gap-4 justify-center bg-[#0B1324] border border-[#334155] rounded-xl p-6 max-h-[55vh] overflow-y-auto">
            {assets.map((asset) => (
              <NiimbotLabelCard key={asset.id} asset={asset} />
            ))}
          </div>

          <p className="text-xs text-[#94A3B8]">{t.labels.browserNote}</p>
        </div>
      </Modal>

      {/* Print-Only Exact 50 x 30 mm Labels */}
      {open && (
        <div className="hidden print-only">
          {assets.map((asset) => (
            <NiimbotLabelCard
              key={`print-${asset.id}`}
              asset={asset}
              forPrint
            />
          ))}
        </div>
      )}
    </>
  );
}
