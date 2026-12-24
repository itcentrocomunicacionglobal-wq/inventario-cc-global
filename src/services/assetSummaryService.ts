import type { Language, LaptopAsset, MaintenanceExpedition } from '../types';
import { formatNicaraguaDate, formatNicaraguaDateTime } from './clockService';

export interface AssetSummaryLabels {
  statusLabel: string;
  consecutive: string;
  serial: string;
  brand: string;
  model: string;
  status: string;
  indicators: string;
  description: string;
  collaborator: string;
  cedula: string;
  department: string;
  location: string;
  loan: string;
  borrower: string;
  expectedReturn: string;
  warranty: string;
  provider: string;
  telework: string;
  indefinite: string;
  until: string;
  reference: string;
  maintenance: string;
  reason: string;
  responsible: string;
  observations: string;
  indicatorLoaned: string;
  indicatorWarranty: string;
  indicatorTelework: string;
  indicatorLeader: string;
  indicatorLost: string;
  indicatorMissingPhoto: string;
}

function getSummaryLabels(lang: Language, statusLabel: string): AssetSummaryLabels {
  if (lang === 'EN') {
    return {
      statusLabel,
      consecutive: 'CONSECUTIVE',
      serial: 'SERIAL',
      brand: 'BRAND',
      model: 'MODEL',
      status: 'STATUS',
      indicators: 'INDICATORS',
      description: 'DESCRIPTION',
      collaborator: 'COLLABORATOR',
      cedula: 'ID NUMBER',
      department: 'DEPARTMENT',
      location: 'LOCATION',
      loan: 'LOAN',
      borrower: 'Borrower',
      expectedReturn: 'Expected return',
      warranty: 'WARRANTY',
      provider: 'Provider',
      telework: 'TELEWORK',
      indefinite: 'Indefinite',
      until: 'Until',
      reference: 'Reference',
      maintenance: 'MAINTENANCE',
      reason: 'Reason',
      responsible: 'Responsible',
      observations: 'NOTES',
      indicatorLoaned: 'Active temporary loan.',
      indicatorWarranty: 'Active warranty.',
      indicatorTelework: 'Active telework.',
      indicatorLeader: 'Leader asset.',
      indicatorLost: 'Reported as lost.',
      indicatorMissingPhoto: 'Missing collaborator photo.',
    };
  }
  if (lang === 'ZH') {
    return {
      statusLabel,
      consecutive: '编号',
      serial: '序列号',
      brand: '品牌',
      model: '型号',
      status: '状态',
      indicators: '标识',
      description: '描述',
      collaborator: '当前使用人',
      cedula: '证件号',
      department: '部门',
      location: '位置',
      loan: '借用信息',
      borrower: '借用人',
      expectedReturn: '预计归还',
      warranty: '保修信息',
      provider: '供应商',
      telework: '远程办公',
      indefinite: '长期有效',
      until: '有效期至',
      reference: '授权编号',
      maintenance: '维修信息',
      reason: '原因',
      responsible: '负责人',
      observations: '备注',
      indicatorLoaned: '临时借用中。',
      indicatorWarranty: '保修有效。',
      indicatorTelework: '远程办公中。',
      indicatorLeader: '组长/主管设备。',
      indicatorLost: '已登记遗失。',
      indicatorMissingPhoto: '缺少员工照片。',
    };
  }
  if (lang === 'ZH-TW') {
    return {
      statusLabel,
      consecutive: '編號',
      serial: '序號',
      brand: '品牌',
      model: '型號',
      status: '狀態',
      indicators: '指標',
      description: '描述',
      collaborator: '目前使用人',
      cedula: '身分證字號',
      department: '部門',
      location: '位置',
      loan: '借用資訊',
      borrower: '借用人',
      expectedReturn: '預計歸還',
      warranty: '保固資訊',
      provider: '供應商',
      telework: '遠端辦公',
      indefinite: '長期有效',
      until: '有效期至',
      reference: '授權編號',
      maintenance: '維修資訊',
      reason: '原因',
      responsible: '負責人',
      observations: '備註',
      indicatorLoaned: '臨時借用中。',
      indicatorWarranty: '保固有效。',
      indicatorTelework: '遠端辦公中。',
      indicatorLeader: '組長/主管設備。',
      indicatorLost: '已登記遺失。',
      indicatorMissingPhoto: '缺少員工照片。',
    };
  }
  return {
    statusLabel,
    consecutive: 'CONSECUTIVO',
    serial: 'SERIAL',
    brand: 'MARCA',
    model: 'MODELO',
    status: 'ESTADO',
    indicators: 'INDICADORES',
    description: 'DESCRIPCIÓN',
    collaborator: 'COLABORADOR ACTUAL',
    cedula: 'CÉDULA',
    department: 'DEPARTAMENTO',
    location: 'UBICACIÓN',
    loan: 'PRÉSTAMO',
    borrower: 'Prestatario',
    expectedReturn: 'Devolución prevista',
    warranty: 'GARANTÍA',
    provider: 'Proveedor',
    telework: 'TELETRABAJO',
    indefinite: 'Indefinido',
    until: 'Vigente hasta',
    reference: 'Referencia',
    maintenance: 'MANTENIMIENTO',
    reason: 'Motivo',
    responsible: 'Responsable',
    observations: 'OBSERVACIONES',
    indicatorLoaned: 'Préstamo temporal activo.',
    indicatorWarranty: 'Garantía activa.',
    indicatorTelework: 'Teletrabajo activo.',
    indicatorLeader: 'Equipo de líder.',
    indicatorLost: 'Reportado como perdido.',
    indicatorMissingPhoto: 'Falta fotografía del colaborador.',
  };
}

function clean(value?: string | null): string {
  return (value || '').trim();
}

/**
 * Formats a single asset's real, non-empty information as clean plain text for clipboard copy.
 * Never fabricates data and omits empty fields.
 */
export function buildAssetSummaryText(
  asset: LaptopAsset,
  language: Language,
  statusLabel: string,
  activeExpedition?: MaintenanceExpedition | null
): string {
  const L = getSummaryLabels(language, statusLabel);
  const blocks: string[] = [];

  blocks.push('INVENTARIO CC-GLOBAL');

  // Core identification block
  const core: string[] = [];
  if (asset.consecutiveNumber > 0) {
    core.push(`${L.consecutive}: ${asset.consecutiveNumber}`);
  }
  const serial = clean(asset.serial);
  if (serial) core.push(`${L.serial}: ${serial}`);
  const brand = clean(asset.brand);
  if (brand) core.push(`${L.brand}: ${brand}`);
  const model = clean(asset.exactModel);
  if (model) core.push(`${L.model}: ${model}`);
  if (clean(statusLabel)) core.push(`${L.status}: ${statusLabel}`);
  if (core.length > 0) blocks.push(core.join('\n'));

  // Active indicators
  const indicators: string[] = [];
  if (asset.isLoaned) indicators.push(L.indicatorLoaned);
  if (asset.isWarranty) indicators.push(L.indicatorWarranty);
  if (asset.telework?.isActive) indicators.push(L.indicatorTelework);
  if (asset.isLeader) indicators.push(L.indicatorLeader);
  if (asset.isLost) indicators.push(L.indicatorLost);
  if (asset.primaryStatus === 'ASIGNADO' && !asset.assignedUser?.photoUrl?.trim()) {
    indicators.push(L.indicatorMissingPhoto);
  }
  if (
    asset.primaryStatus === 'ASIGNADO' &&
    !/^\d{3}-\d{6}-\d{4}[A-Z]$/.test(
      (asset.assignedUser?.cedula || '').trim().toUpperCase().replace(/\s+/g, '')
    )
  ) {
    indicators.push(
      language === 'EN'
        ? 'Missing valid collaborator ID.'
        : language === 'ZH'
        ? '缺少有效员工证件号。'
        : language === 'ZH-TW'
        ? '缺少有效員工身分證字號。'
        : 'Falta cédula válida del colaborador.'
    );
  }
  if (indicators.length > 0) {
    blocks.push(`${L.indicators}:\n${indicators.join('\n')}`);
  }

  // Technical description
  const desc = clean(asset.technicalDescription);
  if (desc) {
    blocks.push(`${L.description}:\n${desc}`);
  }

  // Current collaborator & location
  const personLines: string[] = [];
  if (asset.primaryStatus === 'ASIGNADO' && asset.assignedUser) {
    const fn = clean(asset.assignedUser.fullName);
    const ced = clean(asset.assignedUser.cedula);
    const dept = clean(asset.assignedUser.department);
    if (fn) personLines.push(`${L.collaborator}: ${fn}`);
    if (ced) personLines.push(`${L.cedula}: ${ced}`);
    if (dept) personLines.push(`${L.department}: ${dept}`);
  }
  const loc = clean(asset.location);
  if (loc) personLines.push(`${L.location}: ${loc}`);
  if (personLines.length > 0) {
    blocks.push(personLines.join('\n'));
  }

  // Loan details
  if (asset.isLoaned && asset.loanDetails) {
    const loanLines: string[] = [];
    const borrower = clean(asset.loanDetails.borrowerName);
    if (borrower) loanLines.push(`${L.borrower}: ${borrower}`);
    const bCed = clean(asset.loanDetails.borrowerCedula);
    if (bCed) loanLines.push(`${L.cedula}: ${bCed}`);
    const bDept = clean(asset.loanDetails.borrowerDepartment);
    if (bDept) loanLines.push(`${L.department}: ${bDept}`);
    const ret = clean(asset.loanDetails.expectedReturnDate);
    if (ret) loanLines.push(`${L.expectedReturn}: ${formatNicaraguaDate(ret, language)}`);
    const reason = clean(asset.loanDetails.reason);
    if (reason) loanLines.push(`${L.reason}: ${reason}`);
    if (loanLines.length > 0) {
      blocks.push(`${L.loan}:\n${loanLines.join('\n')}`);
    }
  }

  // Warranty details
  if (asset.isWarranty && asset.warrantyDetails) {
    const warLines: string[] = [];
    const prov = clean(asset.warrantyDetails.provider);
    if (prov) warLines.push(`${L.provider}: ${prov}`);
    const reason = clean(asset.warrantyDetails.reason);
    if (reason) warLines.push(`${L.reason}: ${reason}`);
    const notes = clean(asset.warrantyDetails.notes);
    if (notes) warLines.push(notes);
    if (warLines.length > 0) {
      blocks.push(`${L.warranty}:\n${warLines.join('\n')}`);
    }
  }

  // Telework details
  if (asset.telework?.isActive) {
    const twLines: string[] = [];
    if (asset.telework.isIndefinite) {
      twLines.push(L.indefinite);
    } else if (clean(asset.telework.endDate)) {
      const endRaw = clean(asset.telework.endDate);
      const formatted = /^\d{4}-\d{2}-\d{2}$/.test(endRaw)
        ? formatNicaraguaDate(endRaw, language)
        : formatNicaraguaDateTime(endRaw, language);
      twLines.push(`${L.until}: ${formatted}`);
    }
    const ref = clean(asset.telework.authorizationReference);
    if (ref) twLines.push(`${L.reference}: ${ref}`);
    const twNotes = clean(asset.telework.notes);
    if (twNotes) twLines.push(twNotes);
    if (twLines.length > 0) {
      blocks.push(`${L.telework}:\n${twLines.join('\n')}`);
    }
  }

  // Maintenance details
  if (asset.primaryStatus === 'MANTENIMIENTO_INTERIOR' && activeExpedition) {
    const mntLines: string[] = [];
    const reason = clean(activeExpedition.intakeReason);
    if (reason) mntLines.push(`${L.reason}: ${reason}`);
    const prob = clean(activeExpedition.problemDescription);
    if (prob) mntLines.push(prob);
    const tech = clean(activeExpedition.assignedTechnician);
    if (tech) mntLines.push(`${L.responsible}: ${tech}`);
    if (mntLines.length > 0) {
      blocks.push(`${L.maintenance}:\n${mntLines.join('\n')}`);
    }
  }

  // Observations / comments
  const obsParts: string[] = [];
  const rouji = clean(asset.roujiComment);
  const internal = clean(asset.internalNotes);
  if (rouji) obsParts.push(rouji);
  if (internal && internal !== rouji) obsParts.push(internal);
  if (obsParts.length > 0) {
    blocks.push(`${L.observations}:\n${obsParts.join('\n')}`);
  }

  return blocks.join('\n\n');
}

/**
 * Copies plain text reliably using Clipboard API with a legacy textarea fallback.
 */
export async function copyPlainTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to execCommand fallback for restricted iframe contexts
    }
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error('Clipboard write failed');
  }
}
