import type { ActorSignature, PrimaryStatus } from './index';

// Part 17: Lost Equipment & Incidents
export type IncidentStatus =
  | 'REPORTADA'
  | 'EN_INVESTIGACION'
  | 'PENDIENTE_DOCUMENTACION'
  | 'EN_SEGUIMIENTO'
  | 'RECUPERADA'
  | 'CERRADA';

export interface IncidentTimelineEntry {
  id: string;
  timestamp: string;
  actor: ActorSignature;
  status: IncidentStatus;
  description: string;
  result?: string;
  nextAction?: string;
  observations?: string;
}

export interface IncidentRecord {
  id: string;
  incidentCode: string;
  assetId: string;
  assetSerial: string;
  assetConsecutive: number;
  brand: string;
  exactModel: string;
  previousPrimaryStatus: PrimaryStatus;
  previousAssignedName?: string;
  previousAssignedCedula?: string;
  department: string;
  reportedAt: string;
  reportedByName: string;
  registeredBy: ActorSignature;
  reason: string;
  lastKnownLocation: string;
  circumstances: string;
  policeReportNumber?: string;
  authorityReported?: string;
  relatedContacts?: string;
  observations: string;
  status: IncidentStatus;
  timeline: IncidentTimelineEntry[];
  recovery?: {
    recoveredAt: string;
    recoveredByName: string;
    receivedBy: ActorSignature;
    physicalCondition: string;
    accessoriesReceived: string;
    resultingStatus: PrimaryStatus;
    notes: string;
  };
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  demoDatasetId?: string;
}

// Part 18: Telework History
export interface TeleworkHistoryRecord {
  id: string;
  assetId: string;
  assetSerial: string;
  assetConsecutive: number;
  authorizationType?: 'ESTANDAR' | 'LIDER';
  isIndefinite?: boolean;
  outsideRouji?: boolean;
  expiredAutomatically?: boolean;
  action: 'ACTIVACION' | 'RENOVACION' | 'MODIFICACION' | 'FINALIZACION';
  employeeName: string;
  employeeCedula: string;
  department: string;
  startDate: string;
  endDate: string;
  authorizationReference: string;
  reason: string;
  observations: string;
  actor: ActorSignature;
  timestamp: string;
}

// Part 19: Leader History & Documents
export interface LeaderHistoryRecord {
  id: string;
  assetId: string;
  assetSerial: string;
  assetConsecutive: number;
  employeeName: string;
  employeeCedula: string;
  department: string;
  action: 'ACTIVADO' | 'DESACTIVADO';
  startDate?: string;
  endDate?: string;
  reason: string;
  actor: ActorSignature;
  timestamp: string;
}

export type DocumentType =
  | 'ACTA_ENTREGA'
  | 'ACTA_DEVOLUCION'
  | 'ACTA_TELETRABAJO'
  | 'HOJA_CONTROL_FIRMAS'
  | 'ACTA_AUDITORIA';

export interface GeneratedDocumentRecord {
  id: string;
  documentCode: string;
  type: DocumentType;
  assetId: string;
  assetSerial?: string;
  assetConsecutive?: number;
  collaboratorName?: string;
  collaboratorCedula?: string;
  generatedAt: string;
  generatedBy: ActorSignature;
  notes?: string;
}

// Part 20: NIIMBOT Label Print Logs
export interface LabelPrintLog {
  id: string;
  assetId: string;
  assetSerial: string;
  assetConsecutive: number;
  quantity: number;
  reason: 'PRIMERA_IMPRESION' | 'REIMPRESION';
  printedBy: ActorSignature;
  printedAt: string;
}

// Part 21: Physical Count
export type PhysicalCountSessionStatus =
  | 'BORRADOR'
  | 'EN_PROCESO'
  | 'PAUSADA'
  | 'FINALIZADA'
  | 'CANCELADA';

export type PhysicalCountReadingResult =
  | 'ENCONTRADO'
  | 'NO_IDENTIFICADO'
  | 'DUPLICADO'
  | 'UBICACION_DIFERENTE'
  | 'AMBIGUO'
  | 'PENDIENTE_VERIFICACION';

export interface ExpectedAssetSnapshot {
  assetId: string;
  serial: string;
  consecutiveNumber: number;
  brand: string;
  exactModel: string;
  primaryStatus: PrimaryStatus;
  expectedLocation: string;
  assignedName?: string;
  department?: string;
}

export interface PhysicalCountReading {
  id: string;
  readOrder: number;
  rawInput: string;
  matchedAssetId?: string;
  serial: string;
  consecutiveNumber?: number;
  brand?: string;
  exactModel?: string;
  expectedLocation?: string;
  foundLocation: string;
  inventoryStatus?: PrimaryStatus;
  result: PhysicalCountReadingResult;
  isDuplicate: boolean;
  firstReadingId?: string;
  observations: string;
  timestamp: string;
  actor: ActorSignature;
}

export interface PhysicalCountSession {
  id: string;
  sessionCode: string;
  name: string;
  startedAt: string;
  finishedAt?: string;
  responsible: ActorSignature;
  departmentOrLocation: string;
  areaToReview: string;
  scopeType: 'TODO' | 'DEPARTAMENTO' | 'ESTADO' | 'MARCA';
  scopeValue: string;
  observations: string;
  status: PhysicalCountSessionStatus;
  expectedAssets: ExpectedAssetSnapshot[];
  readings: PhysicalCountReading[];
  createdAt: string;
  updatedAt: string;
}

// Part 22: Physical Audit
export type AuditClassification =
  | 'COINCIDENCIA'
  | 'NO_ENCONTRADO'
  | 'NO_REGISTRADO'
  | 'UBICACION_DIFERENTE'
  | 'DATOS_INCONSISTENTES'
  | 'PENDIENTE';

export interface AuditDiscrepancyItem {
  id: string;
  assetId?: string;
  serial: string;
  consecutiveNumber?: number;
  brand?: string;
  exactModel?: string;
  expectedLocation: string;
  foundLocation: string;
  classification: AuditClassification;
  resolved: boolean;
  resolutionAction?:
    | 'CONFIRMAR_COINCIDENCIA'
    | 'CORREGIR_UBICACION'
    | 'MANTENER_PENDIENTE'
    | 'REPORTAR_PERDIDA'
    | 'REVISION_ALTA';
  resolutionNotes?: string;
  resolvedBy?: ActorSignature;
  resolvedAt?: string;
}

export interface PhysicalAuditRecord {
  id: string;
  auditCode: string;
  sessionId: string;
  sessionCode: string;
  sessionName: string;
  departmentOrLocation: string;
  scopeDescription: string;
  startedAt: string;
  finishedAt?: string;
  responsible: ActorSignature;
  status: 'ABIERTA' | 'CERRADA';
  items: AuditDiscrepancyItem[];
  generalObservations: string;
  closedBy?: ActorSignature;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
}

// Notification Bell Drawer (Central Tasks)
export type TaskMovementType =
  | 'ASIGNACION'
  | 'CAMBIO_EQUIPO'
  | 'BAJA_RENUNCIA'
  | 'PRESTAMO'
  | 'EQUIPO_SIN_CONSECUTIVO'
  | 'INCIDENCIA_OPERATIVA'
  | 'FALTA_FOTO_ASOCIADO'
  | 'FALTA_CEDULA_ASOCIADO'
  | 'MANTENIMIENTO_SEGUIMIENTO'
  | 'VENCIMIENTO_PRESTAMO'
  | 'VENCIMIENTO_TELETRABAJO'
  | 'GARANTIA_ATENCION';

export type TaskPriority = 'ALTA' | 'MEDIA' | 'BAJA';

export type TaskStatus = 'PENDIENTE' | 'EN_REVISION' | 'COMPLETADA' | 'DESCARTADA';

export type TaskSource = 'MANUAL' | 'WHATSAPP_FUTURO' | 'ROUJI_FUTURO' | 'INVENTARIO';

export interface TaskSourceLink {
  source: TaskSource;
  reference?: string;
  receivedAt: string;
  note?: string;
}

export interface TaskItem {
  id: string;
  movementType: TaskMovementType;
  status: TaskStatus;
  priority?: TaskPriority;
  title?: string;
  description?: string;
  dueDate?: string;
  targetRoute?: string;
  source: TaskSource;
  linkedSources: TaskSourceLink[];
  collaboratorId?: string;
  assetId?: string;
  relatedAssetIds?: string[];
  collaboratorName: string;
  cedula: string;
  consecutiveNumber: string;
  serial: string;
  photoUrl?: string;
  missingDataReason: string;
  responsibleName: string;
  responsibleRole?: string;
  observations: string;
  completedBy?: ActorSignature;
  completedAt?: string;
  discardReason?: string;
  createdBy: ActorSignature;
  createdAt: string;
  updatedAt: string;
  dedupKey: string;
}

