export type PrimaryStatus = 'ASIGNADO' | 'DISPONIBLE' | 'MANTENIMIENTO_INTERIOR';

export type UserRole = 'SUPER_ADMIN' | 'IT' | 'RRHH';

export type Language = 'ES' | 'EN' | 'ZH' | 'ZH-TW';

export type SubcategoryKey =
  | 'LOANED'
  | 'WARRANTY'
  | 'TELEWORK'
  | 'LEADER'
  | 'LOST'
  | 'MISSING_PHOTO'
  | 'MISSING_CEDULA';

export type HistoryEventType =
  | 'ALTA'
  | 'ASIGNACION'
  | 'LIBERACION'
  | 'CAMBIO_EQUIPO'
  | 'BAJA_RENUNCIA'
  | 'PRESTAMO'
  | 'DEVOLUCION'
  | 'MANTENIMIENTO'
  | 'GARANTIA'
  | 'TELETRABAJO'
  | 'LIDER'
  | 'PERDIDA'
  | 'RECUPERACION'
  | 'FOTOGRAFIA'
  | 'CEDULA'
  | 'IMPORTACION'
  | 'RESTAURACION'
  | 'PAPELERA'
  | 'ELIMINACION_DEFINITIVA'
  | 'EDICION_SILENCIOSA'
  | 'COMENTARIO'
  | 'EXPORTACION'
  | 'USUARIO'
  | 'RESPALDO';

export interface ActorSignature {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  timestamp: string;
  timezone: 'America/Managua';
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  department: string;
  isActive: boolean;
  passwordHash: string;
  passwordSalt: string;
  mustChangePassword: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export type PublicUserAccount = Omit<UserAccount, 'passwordHash' | 'passwordSalt'>;

export interface SessionRecord {
  token: string;
  userId: string;
  username: string;
  fullName: string;
  role: UserRole;
  department: string;
  mustChangePassword: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface AssignedUser {
  collaboratorId?: string;
  fullName: string;
  cedula: string;
  department: string;
  position?: string;
  photoUrl?: string;
  photoFileId?: string;
  assignedAt: string;
}

export interface LoanDetails {
  activeLoanId?: string;
  borrowerName: string;
  borrowerCedula?: string;
  borrowerDepartment?: string;
  loanDate: string;
  expectedReturnDate: string;
  returnedAt?: string;
  notes?: string;
  reason?: string;
  titularSerial?: string;
  warrantyId?: string;
}

export interface WarrantyDetails {
  activeWarrantyId?: string;
  reason?: string;
  provider?: string;
  sentAt?: string;
  returnedAt?: string;
  backupSerial?: string;
  notes?: string;
}

export type TeleworkAuthorizationType = 'ESTANDAR' | 'LIDER';

export interface TeleworkDetails {
  isActive: boolean;
  authorizationType?: TeleworkAuthorizationType;
  isIndefinite?: boolean;
  externalCollaborator?: {
    fullName: string;
    cedula: string;
    department: string;
    position?: string;
    outsideRouji: true;
  };
  authorizedBy?: string;
  authorizationReference?: string;
  employeeId?: string;
  department?: string;
  startDate?: string;
  endDate?: string;
  timePending?: boolean;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LaptopAsset {
  id: string;
  consecutiveNumber: number;
  serial: string;
  brand: string;
  exactModel: string;
  technicalDescription?: string;
  referenceSource?: 'ROUJI_REAL_REF';
  primaryStatus: PrimaryStatus;
  assignedUser: AssignedUser | null;
  isLoaned: boolean;
  loanDetails: LoanDetails | null;
  isWarranty: boolean;
  warrantyDetails: WarrantyDetails | null;
  isLeader: boolean;
  isLost: boolean;
  telework: TeleworkDetails;
  missingPhotoAlert: boolean;
  missingCedulaAlert?: boolean;
  roujiComment: string;
  internalNotes: string;
  purchaseDate?: string;
  price?: string;
  ipAddress?: string;
  location?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
  deletionReason?: string | null;
  isDemo?: boolean;
  demoDatasetId?: string;
}

export interface InventoryHistoryEvent {
  id: string;
  assetId: string; // '__SYSTEM__' for non-asset system events
  assetSerial?: string;
  assetConsecutive?: number;
  eventType: HistoryEventType;
  description: string;
  actorId: string;
  actorUsername: string;
  actorFullName: string;
  actorRole: UserRole;
  timestamp: string;
  isSilentEdit: boolean;
  operationId?: string;
  metadata?: Record<string, unknown>;
  isDemo?: boolean;
  demoDatasetId?: string;
}

export interface CollaboratorRecord {
  id: string;
  fullName: string;
  cedula: string;
  department: string;
  position: string;
  employmentStatus: 'ACTIVO' | 'BAJA' | 'RENUNCIA';
  photoUrl?: string;
  photoFileId?: string;
  separationDate?: string;
  separationReason?: string;
  createdAt: string;
  updatedAt: string;
}

// Part 14: Loans
export type LoanRecordStatus = 'ACTIVO' | 'DEVUELTO';

export interface LoanRecord {
  id: string;
  assetId: string;
  assetSerial: string;
  assetConsecutive: number;
  assetModel: string;
  borrowerName: string;
  borrowerCedula: string;
  borrowerDepartment: string;
  isExternal: boolean;
  reason: string;
  accessories: string;
  physicalConditionOnLoan: string;
  loanDate: string;
  expectedReturnDate: string;
  deliveredBy: ActorSignature;
  notes: string;
  maintenanceExpeditionId?: string;
  warrantyId?: string;
  titularSerial?: string;
  status: LoanRecordStatus;
  returnedAt?: string;
  returnedByName?: string;
  receivedBy?: ActorSignature;
  physicalConditionOnReturn?: string;
  accessoriesReturned?: string;
  returnNotes?: string;
  incidentsOnReturn?: string;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  demoDatasetId?: string;
}

// Part 15: Warranties
export type WarrantyCoverageType =
  | 'FABRICA'
  | 'PROVEEDOR'
  | 'EXTENDIDA'
  | 'REPARACION'
  | 'OTRA';

export type WarrantyProcessStatus =
  | 'REGISTRADA'
  | 'ACTIVA'
  | 'RECLAMO_ABIERTO'
  | 'ENVIADA_PROVEEDOR'
  | 'EN_REPARACION'
  | 'DEVUELTA'
  | 'VENCIDA'
  | 'CERRADA';

export interface WarrantyAttachment {
  id: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
  uploadedBy: string;
}

export interface WarrantyClaim {
  id: string;
  claimDate: string;
  failureDescription: string;
  initialDiagnosis: string;
  providerContacted: string;
  caseNumber: string;
  responsibleActor: ActorSignature;
  sentDate?: string;
  estimatedResponseDate?: string;
  resolvedDate?: string;
  resolutionNotes?: string;
  observations: string;
  status: WarrantyProcessStatus;
  history: {
    timestamp: string;
    actorName: string;
    status: WarrantyProcessStatus;
    note: string;
  }[];
}

export interface WarrantyRecord {
  id: string;
  assetId: string;
  assetSerial: string;
  assetConsecutive: number;
  brand: string;
  exactModel: string;
  provider: string;
  manufacturer: string;
  purchaseDate: string;
  startDate: string;
  expirationDate: string;
  durationMonths?: number;
  invoiceNumber: string;
  purchaseOrderNumber: string;
  coverageType: WarrantyCoverageType;
  conditions: string;
  providerContact: string;
  providerPhone: string;
  providerEmail: string;
  observations: string;
  processStatus: WarrantyProcessStatus;
  claims: WarrantyClaim[];
  attachments: WarrantyAttachment[];
  createdBy: ActorSignature;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  demoDatasetId?: string;
}

// Part 16: Internal Maintenance / M&G
export type MaintenanceStatus =
  | 'RECIBIDO'
  | 'EN_DIAGNOSTICO'
  | 'PENDIENTE_REPUESTO'
  | 'EN_REPARACION'
  | 'EN_PRUEBAS'
  | 'REPARADO'
  | 'NO_REPARABLE'
  | 'CERRADO';

export type MaintenancePriority = 'BAJA' | 'MEDIA' | 'ALTA' | 'CRITICA';

export interface MaintenanceDiagnosisEntry {
  id: string;
  reportedFailure: string;
  technicalDiagnosis: string;
  affectedComponents: string;
  testsPerformed: string;
  testResults: string;
  recommendation: string;
  technician: ActorSignature;
  timestamp: string;
}

export interface MaintenanceRepairEntry {
  id: string;
  workPerformed: string;
  componentRepaired: string;
  componentReplaced: string;
  partUsed: string;
  quantity: number;
  partNumber: string;
  cost: string;
  interventionDate: string;
  technician: ActorSignature;
  result: string;
}

export interface MaintenanceBackupEquipment {
  backupAssetId: string;
  backupSerial: string;
  backupConsecutive: number;
  recipientName: string;
  deliveredAt: string;
  expectedReturnDate: string;
  loanRecordId?: string;
  mode: 'PRESTAMO' | 'ASIGNACION';
  responsible: ActorSignature;
  notes: string;
}

export interface MaintenanceExpedition {
  id: string;
  expeditionCode: string;
  assetId: string;
  assetSerial: string;
  assetConsecutive: number;
  brand: string;
  exactModel: string;
  deliveredByName: string;
  deliveredByCedula?: string;
  department: string;
  intakeDate: string;
  receivedBy: ActorSignature;
  intakeReason: string;
  problemDescription: string;
  physicalConditionOnIntake: string;
  accessoriesReceived: string;
  assignedTechnician: string;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  previousPrimaryStatus: PrimaryStatus;
  observations: string;
  diagnoses: MaintenanceDiagnosisEntry[];
  repairs: MaintenanceRepairEntry[];
  backupEquipment: MaintenanceBackupEquipment | null;
  closure?: {
    outcome: 'REPARADO' | 'NO_REPARABLE';
    finalDiagnosis: string;
    repairSummary: string;
    testResult: string;
    finalPhysicalCondition: string;
    closedBy: ActorSignature;
    closedAt: string;
    notes: string;
  };
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  demoDatasetId?: string;
}

export interface StoredFileRecord {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  uploadedAt: string;
  uploadedBy: string;
}

export type MaintenanceStageFilterKey =
  | 'TODAS'
  | 'SIN_EXPEDIENTE'
  | 'RECIBIDO'
  | 'EN_DIAGNOSTICO'
  | 'PENDIENTE_REPUESTO'
  | 'EN_REPARACION'
  | 'EN_PRUEBAS'
  | 'REPARADO_PENDIENTE'
  | 'NO_REPARABLE';

export interface InventoryFilters {
  globalQuery: string;
  serialQuery: string;
  consecutiveQuery: string;
  nameQuery: string;
  cedulaQuery: string;
  modelQuery: string;
  brandQuery: string;
  statusFilter: 'TODOS' | PrimaryStatus;
  subcategoryFilter: 'TODAS' | SubcategoryKey;
  maintenanceStageFilter: MaintenanceStageFilterKey;
}

export interface AssignedBreakdown {
  total: number;
  telework: number;
  leaders: number;
  missingPhoto: number;
  missingCedula: number;
  warranty: number;
  loaned: number;
  lost: number;
}

export interface AvailableBreakdown {
  total: number;
  warranty: number;
  loaned: number;
  lost: number;
  leaders: number;
  telework: number;
}

export interface MaintenanceBreakdown {
  total: number;
  noExpedition: number;
  received: number;
  diagnosis: number;
  inRepair: number;
  waitingParts: number;
  inTests: number;
  repairedPending: number;
  nonRepairable: number;
  warranty: number;
  lost: number;
}

export interface DashboardStats {
  total: number;
  assigned: number;
  available: number;
  maintenance: number;
  loaned: number;
  warranty: number;
  lost: number;
  telework: number;
  leaders: number;
  missingPhoto: number;
  missingCedula: number;
  assignedBreakdown: AssignedBreakdown;
  availableBreakdown: AvailableBreakdown;
  maintenanceBreakdown: MaintenanceBreakdown;
  byBrand: { name: string; count: number }[];
  byModel: { name: string; brand: string; modelPart: string; isUnspecified?: boolean; count: number }[];
  byDepartment: { name: string; count: number }[];
  byCollaborator: { name: string; count: number }[];
}

export interface EquivalenceRule {
  sourceValue: string;
  targetStatus: PrimaryStatus;
  setLost: boolean;
  setWarranty: boolean;
  setLoaned: boolean;
  noteSuffix: string;
}

export interface ColumnMapping {
  serial: string;
  consecutive: string;
  brandModel: string;
  brand: string;
  model: string;
  status: string;
  assignedName: string;
  cedula: string;
  department: string;
  comment: string;
  purchaseDate: string;
  price: string;
  ipAddress: string;
}

export type SortField = 'consecutiveNumber' | 'serial' | 'primaryStatus' | 'assignedUser' | 'updatedAt';
export type SortDirection = 'asc' | 'desc';

export const DEFAULT_FILTERS: InventoryFilters = {
  globalQuery: '',
  serialQuery: '',
  consecutiveQuery: '',
  nameQuery: '',
  cedulaQuery: '',
  modelQuery: '',
  brandQuery: '',
  statusFilter: 'TODOS',
  subcategoryFilter: 'TODAS',
  maintenanceStageFilter: 'TODAS',
};

export function computeMissingPhotoAlert(asset: Pick<LaptopAsset, 'primaryStatus' | 'assignedUser'>): boolean {
  return asset.primaryStatus === 'ASIGNADO' && !asset.assignedUser?.photoUrl?.trim();
}

export function computeMissingCedulaAlert(asset: Pick<LaptopAsset, 'primaryStatus' | 'assignedUser'>): boolean {
  if (asset.primaryStatus !== 'ASIGNADO' || !asset.assignedUser) return false;
  const raw = (asset.assignedUser.cedula || '').trim().toUpperCase().replace(/\s+/g, '');
  return !/^\d{3}-\d{6}-\d{4}[A-Z]$/.test(raw);
}
