import { useEffect, useMemo, useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { useSearchParams } from 'react-router-dom';
import { Download, FileText, Printer, Search } from 'lucide-react';
import type { LaptopAsset } from '../types';
import type { DocumentType, GeneratedDocumentRecord } from '../types/extended';
import { listGeneratedDocuments, logGeneratedDocument } from '../services/leaderAndDocService';
import { exportDocumentsToExcel } from '../services/excelExportService';
import { formatNicaraguaDateTime } from '../services/clockService';
import { normalizeText } from '../services/validationService';
import { useInventory } from '../contexts/InventoryContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';

const VALID_DOC_TYPES: DocumentType[] = [
  'ACTA_ENTREGA',
  'ACTA_DEVOLUCION',
  'ACTA_TELETRABAJO',
  'HOJA_CONTROL_FIRMAS',
];

export default function DocumentsPage() {
  const { activeAssets } = useInventory();
  const { language, t, tr } = useLanguage();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const docTypeLabel = (type: DocumentType) => {
    switch (type) {
      case 'ACTA_ENTREGA': return tr('Acta de Entrega', 'Handover Report', '交接单');
      case 'ACTA_DEVOLUCION': return tr('Acta de Devolución', 'Return Report', '归还单');
      case 'ACTA_TELETRABAJO': return tr('Hoja de Teletrabajo', 'Telework Authorization', '远程办公单');
      case 'HOJA_CONTROL_FIRMAS': return tr('Hoja de Control de Firmas', 'Signature Control Sheet', '签字控制表');
    }
  };

  const [docType, setDocType] = useState<DocumentType>(() => {
    const param = searchParams.get('tipo') as DocumentType | null;
    return param && VALID_DOC_TYPES.includes(param) ? param : 'ACTA_ENTREGA';
  });
  const [selectedAssetId, setSelectedAssetId] = useState(() => searchParams.get('asset') || '');
  const [assetQuery, setAssetQuery] = useState('');
  const [sheetAssetIds, setSheetAssetIds] = useState<string[]>(() => {
    const assetParam = searchParams.get('asset');
    return assetParam ? [assetParam] : [];
  });
  const [accessories, setAccessories] = useState(() =>
    tr('Cargador original', 'Original charger', '原装充电器')
  );
  const [condition, setCondition] = useState(
    () => searchParams.get('cond') || tr('Buen estado físico y operativo', 'Good physical and working condition', '外观及运行状态良好')
  );
  const [notes, setNotes] = useState(() => searchParams.get('obs') || '');
  const [logs, setLogs] = useState<GeneratedDocumentRecord[]>([]);
  const [exporting, setExporting] = useState(false);

  const overrideCollaborator = useMemo(
    () => ({
      fullName: searchParams.get('name') || '',
      cedula: searchParams.get('cedula') || '',
      department: searchParams.get('dept') || '',
      position: searchParams.get('position') || '',
    }),
    [searchParams]
  );

  const teleworkMeta = useMemo(
    () => ({
      type: searchParams.get('twType') === 'LIDER' ? 'LIDER' : 'ESTANDAR',
      indefinite: searchParams.get('indefinite') === '1',
      start: searchParams.get('start') || '',
      end: searchParams.get('end') || '',
      ref: searchParams.get('ref') || '',
    }),
    [searchParams]
  );

  useEffect(() => {
    const param = searchParams.get('tipo') as DocumentType | null;
    if (param && VALID_DOC_TYPES.includes(param)) {
      setDocType(param);
    }
    const assetParam = searchParams.get('asset');
    if (assetParam) {
      setSelectedAssetId(assetParam);
      setSheetAssetIds((prev) => (prev.includes(assetParam) ? prev : [assetParam]));
    }
  }, [searchParams]);

  const handleDocTypeChange = (nextType: DocumentType) => {
    setDocType(nextType);
    const next = new URLSearchParams(searchParams);
    next.set('tipo', nextType);
    setSearchParams(next, { replace: true });
  };

  const loadLogs = async () => {
    try {
      setLogs(await listGeneratedDocuments());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const filteredAssets = useMemo(() => {
    const nq = normalizeText(assetQuery);
    if (!nq) return activeAssets;
    return activeAssets.filter((a) =>
      normalizeText(
        `${a.consecutiveNumber} ${a.serial} ${a.brand} ${a.exactModel} ${a.assignedUser?.fullName || ''} ${a.assignedUser?.cedula || ''}`
      ).includes(nq)
    );
  }, [activeAssets, assetQuery]);

  const selectedAsset: LaptopAsset | undefined = useMemo(
    () =>
      activeAssets.find((a) => a.id === selectedAssetId) ||
      filteredAssets[0] ||
      activeAssets[0],
    [activeAssets, filteredAssets, selectedAssetId]
  );

  const sheetAssets = useMemo(() => {
    if (sheetAssetIds.length === 0) return filteredAssets.slice(0, 5);
    return activeAssets.filter((a) => sheetAssetIds.includes(a.id));
  }, [activeAssets, filteredAssets, sheetAssetIds]);

  const toggleSheetAsset = (id: string) => {
    setSheetAssetIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 5 ? [...prev, id] : prev
    );
  };

  const handlePrint = async () => {
    if (!selectedAsset && docType !== 'HOJA_CONTROL_FIRMAS') {
      toast.error(tr('Seleccione un equipo antes de imprimir.', 'Select equipment before printing.', '打印前请选择设备。'));
      return;
    }
    try {
      const target = docType === 'HOJA_CONTROL_FIRMAS' ? sheetAssets[0] : selectedAsset;
      await logGeneratedDocument({
        type: docType,
        assetId: target?.id || '__SYSTEM__',
        assetSerial:
          docType === 'HOJA_CONTROL_FIRMAS'
            ? `${sheetAssets.length} ${tr('equipos', 'items', '台设备')}`
            : target?.serial,
        assetConsecutive: docType === 'HOJA_CONTROL_FIRMAS' ? undefined : target?.consecutiveNumber,
        collaboratorName:
          overrideCollaborator.fullName || target?.assignedUser?.fullName || '',
        collaboratorCedula:
          overrideCollaborator.cedula || target?.assignedUser?.cedula || '',
        notes,
      });
      await loadLogs();
      toast.info(
        tr(
          'Documento registrado en trazabilidad. Se abrirá el diálogo de impresión.',
          'Document recorded in traceability log. Opening print dialog.',
          '文档已记录到追溯日志，即将打开打印窗口。'
        )
      );
      window.setTimeout(() => window.print(), 150);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : tr('No se pudo registrar el documento.', 'Could not register the document.', '无法登记文档。')
      );
    }
  };

  const todayFormatted = formatNicaraguaDateTime(new Date(), language);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <BackToDashboardButton />
            <h1 className="text-2xl font-bold text-[#F1F5F9]">
              {tr('Actas y Documentos Imprimibles', 'Printable Reports & Forms', '可打印单据与文档')}
            </h1>
          </div>
          <p className="text-sm text-[#94A3B8] mt-1">
            {tr(
              'Generación de Acta de Entrega, Acta de Devolución y Hoja de Control de Firmas en formato Carta (sin elementos de pantalla al imprimir).',
              'Generate Handover Reports, Return Reports, and Signature Control Sheets in Letter size (clean print layout).',
              '生成信纸尺寸的交接单、归还单与签字控制表（打印时自动隐藏界面元素）。'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#2563EB] hover:bg-[#3B82F6] text-[#F1F5F9] rounded-lg"
        >
          <Printer className="w-4 h-4" />
          {tr('Imprimir / Guardar PDF', 'Print / Save PDF', '打印 / 保存 PDF')}
        </button>
      </div>

      {/* Controls */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-3 gap-4 bg-[#111C33] border border-[#334155] rounded-xl p-5">
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1">{tr('Tipo de documento', 'Document type', '文档类型')}</label>
          <select
            value={docType}
            onChange={(e) => handleDocTypeChange(e.target.value as DocumentType)}
            className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
          >
            <option value="ACTA_ENTREGA">{tr('Acta de Entrega / Asignación', 'Handover / Assignment Report', '设备交接 / 分配单')}</option>
            <option value="ACTA_DEVOLUCION">{tr('Acta de Devolución / Recepción', 'Return / Reception Report', '设备归还 / 接收单')}</option>
            <option value="ACTA_TELETRABAJO">{tr('Hoja de Teletrabajo y Talón Recortable', 'Telework Sheet & Tear-off Stub', '远程办公单及回执联')}</option>
            <option value="HOJA_CONTROL_FIRMAS">{tr('Hoja de Control de Firmas (hasta 5 equipos)', 'Signature Control Sheet (up to 5 items)', '签字控制表（最多 5 台设备）')}</option>
          </select>
        </div>

        <div className={docType === 'HOJA_CONTROL_FIRMAS' ? 'lg:col-span-2' : ''}>
          <label className="block text-xs text-[#94A3B8] mb-1">
            {tr('Buscar colaborador, serial o consecutivo', 'Search employee, serial, or consecutive', '搜索员工、序列号或资产编号')}
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={assetQuery}
              onChange={(e) => setAssetQuery(e.target.value)}
              placeholder={tr('Ej. PF4E2P1G, 209 o nombre del colaborador...', 'e.g. PF4E2P1G, 209, or employee name...', '例如：PF4E2P1G、209 或员工姓名...')}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] pl-9 pr-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B]"
            />
          </div>
        </div>

        {docType !== 'HOJA_CONTROL_FIRMAS' ? (
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1">
              {tr('Seleccionar equipo', 'Select equipment', '选择设备')} ({filteredAssets.length})
            </label>
            <select
              value={selectedAsset?.id || ''}
              onChange={(e) => setSelectedAssetId(e.target.value)}
              className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
            >
              {filteredAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.consecutiveNumber} · {a.serial} · {a.assignedUser?.fullName || t.status[a.primaryStatus]}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="lg:col-span-3">
            <label className="block text-xs text-[#94A3B8] mb-1">
              {tr(
                `Seleccione hasta 5 equipos para la hoja de firmas (${sheetAssetIds.length}/5)`,
                `Select up to 5 equipment items for the signature sheet (${sheetAssetIds.length}/5)`,
                `最多选择 5 台设备用于签字控制表 (${sheetAssetIds.length}/5)`
              )}
            </label>
            <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 bg-[#0B1324] border border-[#334155] rounded-lg p-2">
              {filteredAssets.slice(0, 60).map((a) => (
                <label key={a.id} className="flex items-center gap-2 text-xs text-[#F1F5F9] cursor-pointer truncate">
                  <input
                    type="checkbox"
                    checked={sheetAssetIds.includes(a.id)}
                    onChange={() => toggleSheetAsset(a.id)}
                    className="accent-[#2563EB]"
                  />
                  <span className="font-mono font-bold">{a.consecutiveNumber}</span> {a.serial}
                  {a.assignedUser?.fullName ? ` · ${a.assignedUser.fullName}` : ''}
                </label>
              ))}
            </div>
          </div>
        )}

        {docType !== 'HOJA_CONTROL_FIRMAS' && (
          <>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Accesorios incluidos', 'Accessories included', '随附配件')}</label>
              <input
                value={accessories}
                onChange={(e) => setAccessories(e.target.value)}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Estado físico', 'Physical condition', '外观状态')}</label>
              <input
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">{tr('Observaciones', 'Observations', '备注')}</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-2 text-sm text-[#F1F5F9]"
              />
            </div>
          </>
        )}
      </div>

      {/* Printable Preview Sheet (Visible on Screen & Clean White on Print) */}
      <div className="bg-white text-black rounded-xl border border-[#334155] p-8 shadow-lg print:shadow-none print:border-none print:rounded-none print:p-0">
        {docType === 'HOJA_CONTROL_FIRMAS' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b-2 border-black pb-3">
              <div className="flex items-center gap-3">
                <img src="/assets/aistudio/image_0282b765.png" alt="CC-GLOBAL" className="h-10 object-contain" />
                <div>
                  <h2 className="text-lg font-bold tracking-wide">
                    {tr('HOJA DE CONTROL DE FIRMAS', 'SIGNATURE CONTROL SHEET', '签字控制表')}
                  </h2>
                  <p className="text-xs text-neutral-700">
                    {t.appSubtitle}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs">
                <div>{tr('Fecha', 'Date', '日期')}: {todayFormatted}</div>
                <div>{tr('Registros', 'Records', '记录数')}: {sheetAssets.length}</div>
              </div>
            </div>

            {sheetAssets.map((a) => (
              <table key={a.id} className="w-full border-collapse border border-black text-xs mb-4">
                <tbody>
                  <tr>
                    <td className="border border-black p-2 w-1/3">
                      <div className="text-[10px] font-bold uppercase text-neutral-600">
                        {tr('Número de serie', 'Serial number', '序列号')}
                      </div>
                      <div className="font-mono font-bold text-sm mt-0.5">{a.serial}</div>
                    </td>
                    <td className="border border-black p-2 w-1/3">
                      <div className="text-[10px] font-bold uppercase text-neutral-600">
                        {tr('Marca y modelo', 'Brand & model', '品牌型号')}
                      </div>
                      <div className="font-medium mt-0.5">{a.brand} {a.exactModel}</div>
                    </td>
                    <td className="border border-black p-2 w-1/3">
                      <div className="text-[10px] font-bold uppercase text-neutral-600">
                        {tr('Nombre', 'Name', '姓名')}
                      </div>
                      <div className="font-medium mt-0.5">{a.assignedUser?.fullName || '_______________________'}</div>
                    </td>
                  </tr>
                  <tr className="h-16">
                    <td className="border border-black p-2 align-top">
                      <div className="text-[10px] font-semibold">
                        {tr('Firma responsable de sistema', 'IT responsible signature', 'IT 负责人签字')}
                      </div>
                    </td>
                    <td className="border border-black p-2 align-top">
                      <div className="text-[10px] font-semibold">
                        {tr('Responsable de RRHH', 'HR responsible signature', '人力资源负责人签字')}
                      </div>
                    </td>
                    <td className="border border-black p-2 align-top">
                      <div className="text-[10px] font-semibold">
                        {tr('Firma del operador', 'Employee signature', '员工签字')}
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            ))}

            {/* Consolidated Deliveries & Returns from real registered operations */}
            <div className="pt-4 border-t border-black/40 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide">
                {tr('Consolidado de entregas y devoluciones registradas', 'Consolidated handovers and returns', '已登记交接与归还汇总')} (
                {logs.filter((l) => l.type === 'ACTA_ENTREGA' || l.type === 'ACTA_DEVOLUCION').length})
              </h3>
              {logs.filter((l) => l.type === 'ACTA_ENTREGA' || l.type === 'ACTA_DEVOLUCION').length === 0 ? (
                <p className="text-xs text-neutral-600">
                  {tr(
                    'Aún no se han registrado actas de entrega o devolución desde Asignaciones.',
                    'No handover or return reports have been registered from Assignments yet.',
                    '尚未从分配模块生成任何交接或归还单据。'
                  )}
                </p>
              ) : (
                <table className="w-full border-collapse border border-black text-[11px]">
                  <thead>
                    <tr className="bg-neutral-100 text-left">
                      <th className="border border-black p-1.5">{tr('Código', 'Code', '编号')}</th>
                      <th className="border border-black p-1.5">{tr('Movimiento', 'Type', '类型')}</th>
                      <th className="border border-black p-1.5">{t.inventory.cols.consecutive} / {t.inventory.cols.serial}</th>
                      <th className="border border-black p-1.5">{tr('Colaborador', 'Employee', '员工')}</th>
                      <th className="border border-black p-1.5">{tr('Fecha', 'Date', '日期')}</th>
                      <th className="border border-black p-1.5 w-28">{tr('Firma', 'Signature', '签字')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs
                      .filter((l) => l.type === 'ACTA_ENTREGA' || l.type === 'ACTA_DEVOLUCION')
                      .slice(0, 30)
                      .map((l) => (
                        <tr key={l.id} className="h-9">
                          <td className="border border-black p-1.5 font-mono">{l.documentCode}</td>
                          <td className="border border-black p-1.5">
                            {l.type === 'ACTA_ENTREGA' ? tr('Entrega', 'Handover', '交接') : tr('Devolución', 'Return', '归还')}
                          </td>
                          <td className="border border-black p-1.5 font-mono">
                            {l.assetConsecutive ? `${l.assetConsecutive} · ` : ''}
                            {l.assetSerial || '—'}
                          </td>
                          <td className="border border-black p-1.5">{l.collaboratorName || '—'}</td>
                          <td className="border border-black p-1.5 tabular-nums">
                            {formatNicaraguaDateTime(l.generatedAt, language)}
                          </td>
                          <td className="border border-black p-1.5" />
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : docType === 'ACTA_TELETRABAJO' ? (
          <div className="space-y-6 text-sm leading-relaxed">
            <div className="flex items-center justify-between border-b-2 border-black pb-3">
              <div className="flex items-center gap-3">
                <img src="/assets/aistudio/image_0282b765.png" alt="CC-GLOBAL" className="h-11 object-contain" />
                <div>
                  <h2 className="text-lg font-bold tracking-wide">
                    {teleworkMeta.type === 'LIDER' && teleworkMeta.indefinite
                      ? tr('AUTORIZACIÓN DE TELETRABAJO INDEFINIDO — LÍDER', 'INDEFINITE TELEWORK AUTHORIZATION — LEADER', '主管无限期远程办公授权书')
                      : tr('HOJA DE ENTREGA Y AUTORIZACIÓN DE TELETRABAJO', 'TELEWORK HANDOVER & AUTHORIZATION SHEET', '远程办公交接与授权单')}
                  </h2>
                  <p className="text-xs text-neutral-700">
                    Global Comunicaciones — {tr('Zona horaria oficial America/Managua', 'Official timezone America/Managua', '官方时区 America/Managua')}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs">
                <div><strong>{tr('Referencia', 'Reference', '授权编号')}:</strong> {teleworkMeta.ref || selectedAsset?.telework?.authorizationReference || '—'}</div>
                <div>{todayFormatted}</div>
              </div>
            </div>

            <table className="w-full border-collapse border border-black text-xs">
              <tbody>
                <tr>
                  <td className="border border-black p-2 bg-neutral-100 font-semibold w-1/4">{tr('Colaborador', 'Employee', '员工')}</td>
                  <td className="border border-black p-2 w-1/4">
                    {overrideCollaborator.fullName ||
                      selectedAsset?.telework?.externalCollaborator?.fullName ||
                      selectedAsset?.assignedUser?.fullName ||
                      '—'}
                  </td>
                  <td className="border border-black p-2 bg-neutral-100 font-semibold w-1/4">{tr('Cédula', 'ID number', '证件号')}</td>
                  <td className="border border-black p-2 font-mono w-1/4">
                    {overrideCollaborator.cedula ||
                      selectedAsset?.telework?.externalCollaborator?.cedula ||
                      selectedAsset?.assignedUser?.cedula ||
                      '—'}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black p-2 bg-neutral-100 font-semibold">{tr('Departamento', 'Department', '部门')}</td>
                  <td className="border border-black p-2">
                    {overrideCollaborator.department ||
                      selectedAsset?.telework?.department ||
                      selectedAsset?.assignedUser?.department ||
                      '—'}
                  </td>
                  <td className="border border-black p-2 bg-neutral-100 font-semibold">{t.inventory.cols.consecutive} / {t.inventory.cols.serial}</td>
                  <td className="border border-black p-2 font-mono">
                    {selectedAsset?.consecutiveNumber || '—'} · {selectedAsset?.serial || '—'} ({selectedAsset?.brand})
                  </td>
                </tr>
                <tr>
                  <td className="border border-black p-2 bg-neutral-100 font-semibold">{tr('Inicio (Managua)', 'Start (Managua)', '开始时间（马那瓜）')}</td>
                  <td className="border border-black p-2 font-mono">
                    {formatNicaraguaDateTime(teleworkMeta.start || selectedAsset?.telework?.startDate, language)}
                  </td>
                  <td className="border border-black p-2 bg-neutral-100 font-semibold">{tr('Vencimiento', 'Expiration', '到期时间')}</td>
                  <td className="border border-black p-2 font-mono font-bold">
                    {teleworkMeta.indefinite || selectedAsset?.telework?.isIndefinite
                      ? tr('INDEFINIDA (AUTORIZACIÓN LÍDER)', 'INDEFINITE (LEADER AUTHORIZATION)', '无限期（主管授权）')
                      : formatNicaraguaDateTime(teleworkMeta.end || selectedAsset?.telework?.endDate, language)}
                  </td>
                </tr>
              </tbody>
            </table>

            {notes && (
              <div className="p-2.5 border border-black text-xs">
                <strong>{tr('Observaciones', 'Observations', '备注')}:</strong> {notes}
              </div>
            )}

            {/* Signature order strictly prepared for future digital signature */}
            <div className="space-y-2 pt-8">
              <div className="text-[10px] text-neutral-500 uppercase tracking-wider">
                {tr(
                  'Orden previsto para futura firma digital (actualmente firma física): 1. Usuario → 2. RRHH → 3. Responsable de IT',
                  'Signature order (currently physical signature): 1. Employee → 2. HR → 3. IT Responsible',
                  '签字顺序（当前为手写签名）：1. 员工 → 2. 人力资源 → 3. IT 负责人'
                )}
              </div>
              <div className="grid grid-cols-3 gap-6 pt-12 text-center text-xs">
                <div className="border-t border-black pt-2 font-semibold">{tr('1. Firma del Usuario', '1. Employee Signature', '1. 员工签字')}</div>
                <div className="border-t border-black pt-2 font-semibold">{tr('2. Firma de RRHH', '2. HR Signature', '2. 人力资源签字')}</div>
                <div className="border-t border-black pt-2 font-semibold">{tr('3. Responsable de IT', '3. IT Responsible', '3. IT 负责人签字')}</div>
              </div>
            </div>

            {/* Tear-off cut-out stub */}
            <div className="pt-6">
              <div className="border-t-2 border-dashed border-black pt-2 text-center text-[10px] font-bold tracking-widest text-neutral-600">
                {tr(
                  '✂ - - - - - - - - - - CORTAR AQUÍ — TALÓN DE CONTROL - - - - - - - - - - ✂',
                  '✂ - - - - - - - - - - CUT HERE — CONTROL STUB - - - - - - - - - - ✂',
                  '✂ - - - - - - - - - - 沿此虚线裁开 — 回执存根 - - - - - - - - - - ✂'
                )}
              </div>
              <div className="mt-3 border-2 border-black rounded p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-black pb-2">
                  <div className="font-bold uppercase">
                    {teleworkMeta.type === 'LIDER' && teleworkMeta.indefinite
                      ? tr('TALÓN RECORTABLE — AUTORIZACIÓN INDEFINIDA DE LÍDER', 'TEAR-OFF STUB — INDEFINITE LEADER AUTHORIZATION', '回执联 — 主管无限期授权')
                      : tr('TALÓN RECORTABLE — COMPROBANTE DE TELETRABAJO', 'TEAR-OFF STUB — TELEWORK RECEIPT', '回执联 — 远程办公凭证')}
                  </div>
                  <div className="font-mono font-bold">
                    {selectedAsset?.consecutiveNumber || '—'} · {selectedAsset?.serial || '—'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <strong>{tr('Colaborador', 'Employee', '员工')}:</strong>{' '}
                    {overrideCollaborator.fullName ||
                      selectedAsset?.telework?.externalCollaborator?.fullName ||
                      selectedAsset?.assignedUser?.fullName ||
                      '—'}
                  </div>
                  <div>
                    <strong>{tr('Cédula', 'ID number', '证件号')}:</strong>{' '}
                    <span className="font-mono">
                      {overrideCollaborator.cedula ||
                        selectedAsset?.telework?.externalCollaborator?.cedula ||
                        selectedAsset?.assignedUser?.cedula ||
                        '—'}
                    </span>
                  </div>
                  <div>
                    <strong>{tr('Vigencia', 'Validity', '有效期')}:</strong>{' '}
                    {teleworkMeta.indefinite || selectedAsset?.telework?.isIndefinite
                      ? tr('INDEFINIDA (LÍDER)', 'INDEFINITE (LEADER)', '无限期（主管）')
                      : `${formatNicaraguaDateTime(teleworkMeta.start || selectedAsset?.telework?.startDate, language)} → ${formatNicaraguaDateTime(teleworkMeta.end || selectedAsset?.telework?.endDate, language)}`}
                  </div>
                  <div>
                    <strong>{tr('Ref. RRHH', 'HR Ref.', '人事文号')}:</strong>{' '}
                    {teleworkMeta.ref || selectedAsset?.telework?.authorizationReference || '—'}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-6 pt-10 text-center text-[11px]">
                  <div className="border-t border-black pt-1 font-semibold">{tr('1. Usuario', '1. Employee', '1. 员工')}</div>
                  <div className="border-t border-black pt-1 font-semibold">{tr('2. RRHH', '2. HR', '2. 人力资源')}</div>
                  <div className="border-t border-black pt-1 font-semibold">{tr('3. Responsable de IT', '3. IT Responsible', '3. IT 负责人')}</div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6 text-sm leading-relaxed">
            <div className="flex items-center justify-between border-b-2 border-black pb-3">
              <div className="flex items-center gap-3">
                <img src="/assets/aistudio/image_0282b765.png" alt="CC-GLOBAL" className="h-12 object-contain" />
                <div>
                  <h2 className="text-xl font-bold tracking-wide">
                    {docType === 'ACTA_ENTREGA'
                      ? tr('ACTA DE ENTREGA DE EQUIPO', 'EQUIPMENT HANDOVER REPORT', '设备交接单')
                      : tr('ACTA DE DEVOLUCIÓN DE EQUIPO', 'EQUIPMENT RETURN REPORT', '设备归还单')}
                  </h2>
                  <p className="text-xs text-neutral-700">Global Comunicaciones — INVENTARIO CC-GLOBAL</p>
                </div>
              </div>
              <div className="text-right text-xs">
                <div><strong>{tr('Fecha (Managua)', 'Date (Managua)', '日期（马那瓜）')}:</strong></div>
                <div>{todayFormatted}</div>
              </div>
            </div>

            <p className="text-xs text-justify">
              {docType === 'ACTA_ENTREGA'
                ? tr(
                    'Hoy, mediante el siguiente documento, Global Comunicaciones realiza la entrega formal del equipo computacional detallado a continuación para el cumplimiento de las actividades laborales del TRABAJADOR, quien declara recepción en buen estado y se compromete a cuidarlo y devolverlo en la misma condición, salvo desgaste normal. En caso de pérdida o daño por negligencia, el trabajador podrá ser responsable según la política interna de la empresa.',
                    'Today, through this document, Global Comunicaciones formally delivers the computer equipment detailed below for the performance of the EMPLOYEE’s duties. The employee confirms receipt in good condition and agrees to care for and return it in the same condition, except for normal wear. In case of loss or damage due to negligence, the employee may be liable under internal company policy.',
                    '兹通过本文件，Global Comunicaciones 正式向下述员工移交下列计算设备，用于履行工作职责。员工确认设备完好无损，并承诺妥善保管，除正常磨损外按原状归还。如因疏忽导致遗失或损坏，员工须按公司内部规定承担相应责任。'
                  )
                : tr(
                    'Hoy, mediante el siguiente documento, se hace constar la devolución formal del equipo computacional asignado al TRABAJADOR hacia el departamento de IT de Global Comunicaciones, verificando su condición física y accesorios entregados.',
                    'Today, through this document, the formal return of the computer equipment assigned to the EMPLOYEE to the Global Comunicaciones IT department is recorded, verifying its physical condition and returned accessories.',
                    '兹通过本文件确认上述员工已将所分配的计算设备正式归还至 Global Comunicaciones IT 部门，并已核验设备外观状态及随附配件。'
                  )}
            </p>

            <div>
              <h3 className="text-xs font-bold uppercase mb-1.5">{tr('Datos del trabajador', 'Employee details', '员工信息')}</h3>
              <table className="w-full border-collapse border border-black text-xs">
                <tbody>
                  <tr>
                    <td className="border border-black p-2 font-semibold w-1/3 bg-neutral-100">{tr('Nombres y Apellidos', 'Full Name', '姓名')}</td>
                    <td className="border border-black p-2">
                      {selectedAsset?.assignedUser?.fullName || overrideCollaborator.fullName || '________________________________'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-2 font-semibold bg-neutral-100">{tr('Cédula', 'ID number', '证件号')}</td>
                    <td className="border border-black p-2 font-mono">
                      {selectedAsset?.assignedUser?.cedula || overrideCollaborator.cedula || '________________________________'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-2 font-semibold bg-neutral-100">{tr('Departamento / Cargo', 'Department / Position', '部门 / 职位')}</td>
                    <td className="border border-black p-2">
                      {selectedAsset?.assignedUser?.department || overrideCollaborator.department || 'Operaciones'} —{' '}
                      {selectedAsset?.assignedUser?.position || overrideCollaborator.position || 'Operador'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase mb-1.5">{tr('Equipo computacional', 'Computer equipment', '设备信息')}</h3>
              <table className="w-full border-collapse border border-black text-xs">
                <thead>
                  <tr className="bg-neutral-100 text-left">
                    <th className="border border-black p-2">{t.inventory.cols.consecutive}</th>
                    <th className="border border-black p-2">{t.inventory.cols.brand}</th>
                    <th className="border border-black p-2">{t.inventory.cols.model}</th>
                    <th className="border border-black p-2">{t.inventory.cols.serial}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-black p-2 font-mono font-bold">{selectedAsset?.consecutiveNumber || '—'}</td>
                    <td className="border border-black p-2">{selectedAsset?.brand || '—'}</td>
                    <td className="border border-black p-2">{selectedAsset?.exactModel || '—'}</td>
                    <td className="border border-black p-2 font-mono font-bold">{selectedAsset?.serial || '—'}</td>
                  </tr>
                </tbody>
              </table>
              <div className="grid grid-cols-2 border-x border-b border-black text-xs">
                <div className="p-2 border-r border-black"><strong>{tr('Accesorios', 'Accessories', '配件')}:</strong> {accessories}</div>
                <div className="p-2"><strong>{tr('Condición física', 'Physical condition', '外观状态')}:</strong> {condition}</div>
              </div>
              {notes && (
                <div className="p-2 border-x border-b border-black text-xs">
                  <strong>{tr('Observaciones', 'Observations', '备注')}:</strong> {notes}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-6 pt-16 text-center text-xs">
              <div className="border-t border-black pt-2 font-semibold">{tr('Firma Responsable de Sistemas', 'IT Responsible Signature', 'IT 负责人签字')}</div>
              <div className="border-t border-black pt-2 font-semibold">{tr('Firma R.R.H.H.', 'HR Signature', '人力资源签字')}</div>
              <div className="border-t border-black pt-2 font-semibold">{tr('Firma del Trabajador', 'Employee Signature', '员工签字')}</div>
            </div>
          </div>
        )}
      </div>

      {/* Traceability Log */}
      <div className="no-print bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <FileText className="w-4 h-4 text-[#3B82F6]" />
            {tr('Trazabilidad de documentos generados', 'Generated documents log', '已生成文档追溯')} ({logs.length})
          </div>
          {logs.length > 0 && (
            <button
              type="button"
              disabled={exporting}
              onClick={async () => {
                setExporting(true);
                try {
                  const name = await exportDocumentsToExcel(logs, language);
                  toast.success(tr(`Excel exportado: ${name}`, `Excel exported: ${name}`, `已导出 Excel：${name}`));
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : tr('Error al exportar Excel.', 'Excel export failed.', '导出 Excel 失败。'));
                } finally {
                  setExporting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {tr('Exportar Excel', 'Export Excel', '导出 Excel')}
            </button>
          )}
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-[#94A3B8]">
            {tr('Aún no se han impreso documentos en esta sesión.', 'No documents have been printed yet.', '暂无打印记录。')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-[#334155] text-[#94A3B8] text-left">
                <tr>
                  <th className="py-2 pr-3">{tr('Código', 'Code', '编号')}</th>
                  <th className="py-2 px-3">{tr('Tipo', 'Type', '类型')}</th>
                  <th className="py-2 px-3">{tr('Equipo / Ref.', 'Equipment / Ref.', '设备 / 参考')}</th>
                  <th className="py-2 px-3">{tr('Colaborador', 'Employee', '员工')}</th>
                  <th className="py-2 px-3">{tr('Generado por', 'Generated by', '生成人')}</th>
                  <th className="py-2 pl-3">{tr('Fecha', 'Date', '日期')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#334155]/60">
                {logs.slice(0, 20).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 pr-3 font-mono text-sky-400">{l.documentCode}</td>
                    <td className="py-2 px-3 text-[#F1F5F9]">{docTypeLabel(l.type)}</td>
                    <td className="py-2 px-3 font-mono text-[#94A3B8]">
                      {l.assetConsecutive ? `${l.assetConsecutive} · ` : ''}{l.assetSerial || '—'}
                    </td>
                    <td className="py-2 px-3 text-[#F1F5F9]">{l.collaboratorName || '—'}</td>
                    <td className="py-2 px-3 text-[#94A3B8]">{l.generatedBy.fullName}</td>
                    <td className="py-2 pl-3 text-[#94A3B8] tabular-nums">{formatNicaraguaDateTime(l.generatedAt, language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
