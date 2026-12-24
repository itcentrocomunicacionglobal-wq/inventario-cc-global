import type {
  ActorSignature,
  InventoryHistoryEvent,
  LaptopAsset,
  LoanRecord,
  MaintenanceExpedition,
  WarrantyRecord,
} from '../types';
import type { IncidentRecord } from '../types/extended';
import { isSuperAdmin } from './authService';
import { getNicaraguaTimestamp } from './clockService';
import {
  dbDelete,
  dbGetAll,
  dbGetMeta,
  dbRunTransaction,
  dbSetMeta,
} from './db/indexedDbRepository';

export const DEMO_DATASET_ID = 'DEMO_CC_GLOBAL_V1';
const DEMO_SEED_META_KEY = 'demo_dataset_v1_state';

type DemoSeedState = 'seeded' | 'cleared';

function makeDemoAvatar(initials: string, bg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="${bg}"/><text x="50%" y="44%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-size="20" font-weight="700">${initials}</text><text x="50%" y="76%" dominant-baseline="middle" text-anchor="middle" fill="#dbeafe" font-family="system-ui,sans-serif" font-size="9" font-weight="700">DEMO</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makeDemoActor(timestamp: string): ActorSignature {
  return {
    id: 'demo_system_actor',
    username: 'demo.seed',
    fullName: 'Conjunto DEMO (Sistema)',
    role: 'SUPER_ADMIN',
    timestamp,
    timezone: 'America/Managua',
  };
}

function buildDemoRecords(): {
  assets: LaptopAsset[];
  loans: LoanRecord[];
  warranties: WarrantyRecord[];
  maintenance: MaintenanceExpedition[];
  incidents: IncidentRecord[];
  history: InventoryHistoryEvent[];
} {
  const now = getNicaraguaTimestamp();
  const actor = makeDemoActor(now);
  const today = now.slice(0, 10);
  const plusDays = (d: number) =>
    new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

  const common = {
    createdAt: now,
    updatedAt: now,
    deletedAt: null as string | null,
    deletedBy: null as string | null,
    deletionReason: null as string | null,
    isDemo: true,
    demoDatasetId: DEMO_DATASET_ID,
  };

  const assets: LaptopAsset[] = [
    {
      ...common,
      id: 'demo_asset_001',
      consecutiveNumber: 1,
      serial: 'DEMO-DL5420-01',
      brand: 'Dell',
      exactModel: 'Latitude 5420',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Colaborador Demo 01 (Ficticio)',
        cedula: '001-010190-0001A',
        department: 'Operaciones',
        position: 'Ejecutivo',
        photoUrl: makeDemoAvatar('D1', '#0f766e'),
        assignedAt: now,
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: {
        isActive: true,
        authorizationType: 'ESTANDAR',
        isIndefinite: false,
        authorizedBy: 'RRHH Demo',
        authorizationReference: 'TT-DEMO-001',
        department: 'Operaciones',
        startDate: now,
        endDate: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        notes: 'Autorización de teletrabajo ficticia para pruebas.',
        createdAt: now,
        updatedAt: now,
      },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (001) — Asignado con teletrabajo.',
      location: 'Remoto / Casa',
    },
    {
      ...common,
      id: 'demo_asset_002',
      consecutiveNumber: 2,
      serial: 'DEMO-DL3340-02',
      brand: 'Dell',
      exactModel: 'Latitude 3340',
      primaryStatus: 'DISPONIBLE',
      assignedUser: null,
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (002) — Disponible sin indicadores.',
      location: 'Bodega IT',
    },
    {
      ...common,
      id: 'demo_asset_003',
      consecutiveNumber: 3,
      serial: 'DEMO-HP440-03',
      brand: 'HP',
      exactModel: 'ProBook 440 G8',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Líder Demo 03 (Ficticio)',
        cedula: '001-030388-0003C',
        department: 'Ventas',
        position: 'Supervisor',
        photoUrl: makeDemoAvatar('L3', '#b45309'),
        assignedAt: now,
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: true,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (003) — Asignado a líder.',
      location: 'Oficina Principal',
    },
    {
      ...common,
      id: 'demo_asset_004',
      consecutiveNumber: 4,
      serial: 'DEMO-LT14-04',
      brand: 'Lenovo',
      exactModel: 'ThinkPad T14',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Colaborador Demo 04 (Ficticio)',
        cedula: '001-040492-0004D',
        department: 'Finanzas',
        position: 'Analista',
        photoUrl: makeDemoAvatar('D4', '#4338ca'),
        assignedAt: now,
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: true,
      warrantyDetails: {
        activeWarrantyId: 'demo_war_004',
        provider: 'Lenovo Service Demo',
        reason: 'Revisión preventiva de batería en garantía',
        sentAt: now,
        notes: 'Expediente DEMO-GAR-004.',
      },
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (004) — Asignado con garantía activa.',
      location: 'Oficina Principal',
    },
    {
      ...common,
      id: 'demo_asset_005',
      consecutiveNumber: 5,
      serial: 'DEMO-GW141-05',
      brand: 'Gateway',
      exactModel: 'GWTN141',
      primaryStatus: 'DISPONIBLE',
      assignedUser: null,
      isLoaned: true,
      loanDetails: {
        activeLoanId: 'demo_loan_005',
        borrowerName: 'Prestatario Demo 05 (Ficticio)',
        borrowerCedula: '001-050595-0005E',
        borrowerDepartment: 'Capacitación',
        loanDate: now,
        expectedReturnDate: plusDays(10),
        reason: 'Préstamo temporal para capacitación interna (DEMO).',
        notes: 'Expediente demo_loan_005.',
      },
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (005) — Disponible con préstamo activo.',
      location: 'Sala de Capacitación',
    },
    {
      ...common,
      id: 'demo_asset_006',
      consecutiveNumber: 6,
      serial: 'DEMO-DL3570-06',
      brand: 'Dell',
      exactModel: 'Latitude 3570',
      primaryStatus: 'MANTENIMIENTO_INTERIOR',
      assignedUser: null,
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (006) — En mantenimiento interior.',
      location: 'Taller IT',
    },
    {
      ...common,
      id: 'demo_asset_007',
      consecutiveNumber: 7,
      serial: 'DEMO-HP840-07',
      brand: 'HP',
      exactModel: 'EliteBook 840 G6',
      primaryStatus: 'DISPONIBLE',
      assignedUser: null,
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: true,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (007) — Reportado como perdido (DEMO).',
      location: 'Desconocida (En investigación DEMO)',
    },
    {
      ...common,
      id: 'demo_asset_008',
      consecutiveNumber: 8,
      serial: 'DEMO-DL5580-08',
      brand: 'Dell',
      exactModel: 'Latitude 5580',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Colaborador Demo 08 (Ficticio)',
        cedula: '001-080893-0008H',
        department: 'Atención al Cliente',
        position: 'Agente',
        // Intentionally omitted photoUrl so computeMissingPhotoAlert evaluates to true
        assignedAt: now,
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: true,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (008) — Asignado con alerta Falta Foto.',
      location: 'Oficina Principal',
    },
    {
      ...common,
      id: 'demo_asset_009',
      consecutiveNumber: 9,
      serial: 'DEMO-LTE14-09',
      brand: 'Lenovo',
      exactModel: 'ThinkPad E14',
      primaryStatus: 'ASIGNADO',
      assignedUser: {
        fullName: 'Líder Demo 09 (Ficticio)',
        cedula: '001-090987-0009J',
        department: 'Recursos Humanos',
        position: 'Jefe de Área',
        photoUrl: makeDemoAvatar('L9', '#0284c7'),
        assignedAt: now,
      },
      isLoaned: false,
      loanDetails: null,
      isWarranty: false,
      warrantyDetails: null,
      isLeader: true,
      isLost: false,
      telework: {
        isActive: true,
        authorizationType: 'LIDER',
        isIndefinite: true,
        authorizedBy: 'Dirección Demo',
        authorizationReference: 'TT-LIDER-DEMO-009',
        department: 'Recursos Humanos',
        startDate: now,
        endDate: '',
        notes: 'Permiso indefinido de líder (datos ficticios DEMO).',
        createdAt: now,
        updatedAt: now,
      },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (009) — Teletrabajo + Líder simultáneos.',
      location: 'Híbrido / Remoto',
    },
    {
      ...common,
      id: 'demo_asset_010',
      consecutiveNumber: 10,
      serial: 'DEMO-HP450-10',
      brand: 'HP',
      exactModel: 'ProBook 450 G7',
      primaryStatus: 'DISPONIBLE',
      assignedUser: null,
      isLoaned: false,
      loanDetails: null,
      isWarranty: true,
      warrantyDetails: {
        activeWarrantyId: 'demo_war_010',
        provider: 'HP Support Demo',
        reason: 'Validación de pantalla bajo garantía de fábrica',
        sentAt: now,
        notes: 'Expediente DEMO-GAR-010.',
      },
      isLeader: false,
      isLost: false,
      telework: { isActive: false },
      missingPhotoAlert: false,
      roujiComment: '',
      internalNotes: 'Registro de demostración DEMO (010) — Disponible con garantía activa.',
      location: 'Bodega IT',
    },
  ];

  const loans: LoanRecord[] = [
    {
      id: 'demo_loan_005',
      assetId: 'demo_asset_005',
      assetSerial: 'DEMO-GW141-05',
      assetConsecutive: 5,
      assetModel: 'Gateway GWTN141',
      borrowerName: 'Prestatario Demo 05 (Ficticio)',
      borrowerCedula: '001-050595-0005E',
      borrowerDepartment: 'Capacitación',
      isExternal: false,
      reason: 'Préstamo temporal para capacitación interna (DEMO).',
      accessories: 'Laptop y cargador',
      physicalConditionOnLoan: 'Funcional (datos de prueba)',
      loanDate: now,
      expectedReturnDate: plusDays(10),
      deliveredBy: actor,
      notes: 'Expediente ficticio creado junto con el conjunto DEMO.',
      status: 'ACTIVO',
      createdAt: now,
      updatedAt: now,
      isDemo: true,
      demoDatasetId: DEMO_DATASET_ID,
    },
  ];

  const warranties: WarrantyRecord[] = [
    {
      id: 'demo_war_004',
      assetId: 'demo_asset_004',
      assetSerial: 'DEMO-LT14-04',
      assetConsecutive: 4,
      brand: 'Lenovo',
      exactModel: 'ThinkPad T14',
      provider: 'Lenovo Service Demo',
      manufacturer: 'Lenovo',
      purchaseDate: '2025-06-15',
      startDate: today,
      expirationDate: plusDays(90),
      invoiceNumber: 'FAC-DEMO-004',
      purchaseOrderNumber: 'OC-DEMO-004',
      coverageType: 'FABRICA',
      conditions: 'Cobertura ficticia de prueba.',
      providerContact: 'Soporte Demo',
      providerPhone: '0000-0000',
      providerEmail: 'soporte.demo@invalid.local',
      observations: 'Revisión preventiva de batería (DEMO).',
      processStatus: 'ENVIADA_PROVEEDOR',
      claims: [
        {
          id: 'demo_claim_004',
          claimDate: now,
          failureDescription: 'Degradación acelerada de batería (DEMO).',
          initialDiagnosis: 'Capacidad por debajo del 70%.',
          providerContacted: 'Lenovo Service Demo',
          caseNumber: 'CASE-DEMO-004',
          responsibleActor: actor,
          sentDate: today,
          observations: 'Caso ficticio para pruebas de interfaz.',
          status: 'ENVIADA_PROVEEDOR',
          history: [
            {
              timestamp: now,
              actorName: actor.fullName,
              status: 'ENVIADA_PROVEEDOR',
              note: 'Apertura de expediente de garantía DEMO.',
            },
          ],
        },
      ],
      attachments: [],
      createdBy: actor,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
      demoDatasetId: DEMO_DATASET_ID,
    },
    {
      id: 'demo_war_010',
      assetId: 'demo_asset_010',
      assetSerial: 'DEMO-HP450-10',
      assetConsecutive: 10,
      brand: 'HP',
      exactModel: 'ProBook 450 G7',
      provider: 'HP Support Demo',
      manufacturer: 'HP',
      purchaseDate: '2025-08-20',
      startDate: today,
      expirationDate: plusDays(25),
      invoiceNumber: 'FAC-DEMO-010',
      purchaseOrderNumber: 'OC-DEMO-010',
      coverageType: 'PROVEEDOR',
      conditions: 'Cobertura ficticia de prueba (próxima a vencer en 25 días).',
      providerContact: 'Centro HP Demo',
      providerPhone: '0000-0000',
      providerEmail: 'hp.demo@invalid.local',
      observations: 'Validación de pantalla (DEMO).',
      processStatus: 'ACTIVA',
      claims: [],
      attachments: [],
      createdBy: actor,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
      demoDatasetId: DEMO_DATASET_ID,
    },
  ];

  const maintenance: MaintenanceExpedition[] = [
    {
      id: 'demo_mnt_006',
      expeditionCode: 'MNT-DEMO-006',
      assetId: 'demo_asset_006',
      assetSerial: 'DEMO-DL3570-06',
      assetConsecutive: 6,
      brand: 'Dell',
      exactModel: 'Latitude 3570',
      deliveredByName: 'Bodega IT (DEMO)',
      department: 'IT',
      intakeDate: now,
      receivedBy: actor,
      intakeReason: 'Falla de encendido intermitente (DEMO)',
      problemDescription: 'Equipo de prueba en revisión de fuente interna y limpieza térmica.',
      physicalConditionOnIntake: 'Carcasa con desgaste normal (DEMO)',
      accessoriesReceived: 'Cargador',
      assignedTechnician: 'Técnico IT Demo',
      priority: 'MEDIA',
      status: 'EN_DIAGNOSTICO',
      previousPrimaryStatus: 'DISPONIBLE',
      observations: 'Expediente ficticio para pruebas de M & G.',
      diagnoses: [
        {
          id: 'demo_diag_006',
          reportedFailure: 'No enciende ocasionalmente',
          technicalDiagnosis: 'Pendiente medición de voltaje en placa y prueba de adaptador (DEMO).',
          affectedComponents: 'Placa / Fuente interna',
          testsPerformed: 'Prueba visual y encendido con cargador de taller',
          testResults: 'En evaluación',
          recommendation: 'Continuar diagnóstico en taller IT.',
          technician: actor,
          timestamp: now,
        },
      ],
      repairs: [],
      backupEquipment: null,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
      demoDatasetId: DEMO_DATASET_ID,
    },
  ];

  const incidents: IncidentRecord[] = [
    {
      id: 'demo_inc_007',
      incidentCode: 'INC-DEMO-007',
      assetId: 'demo_asset_007',
      assetSerial: 'DEMO-HP840-07',
      assetConsecutive: 7,
      brand: 'HP',
      exactModel: 'EliteBook 840 G6',
      previousPrimaryStatus: 'DISPONIBLE',
      department: 'Operaciones',
      reportedAt: now,
      reportedByName: 'Reportante Demo (Ficticio)',
      registeredBy: actor,
      reason: 'Extravío simulado para pruebas de auditoría (DEMO).',
      lastKnownLocation: 'Sala de juntas piso 2 (DEMO)',
      circumstances: 'No se localizó durante verificación de prueba.',
      observations: 'Incidencia ficticia vinculada al registro DEMO-HP840-07.',
      status: 'EN_INVESTIGACION',
      timeline: [
        {
          id: 'demo_tl_007',
          timestamp: now,
          actor,
          status: 'EN_INVESTIGACION',
          description: 'Registro inicial de incidencia de prueba DEMO.',
        },
      ],
      createdAt: now,
      updatedAt: now,
      isDemo: true,
      demoDatasetId: DEMO_DATASET_ID,
    },
  ];

  const history: InventoryHistoryEvent[] = assets.map((a) => ({
    id: `demo_evt_${a.id}`,
    assetId: a.id,
    assetSerial: a.serial,
    assetConsecutive: a.consecutiveNumber,
    eventType: 'ALTA',
    description: `[DEMO] Registro ficticio #${String(a.consecutiveNumber).padStart(3, '0')} (${a.serial}) creado para pruebas controladas.`,
    actorId: actor.id,
    actorUsername: actor.username,
    actorFullName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
    isSilentEdit: false,
    metadata: { isDemo: true, demoDatasetId: DEMO_DATASET_ID },
    isDemo: true,
    demoDatasetId: DEMO_DATASET_ID,
  }));

  return { assets, loans, warranties, maintenance, incidents, history };
}

export async function insertDemoDataset(options?: { onlyIfMissingMeta?: boolean }): Promise<number> {
  if (options?.onlyIfMissingMeta) {
    const state = await dbGetMeta<DemoSeedState>(DEMO_SEED_META_KEY);
    if (state === 'seeded' || state === 'cleared') {
      return 0;
    }
  }

  const existingAssets = await dbGetAll<LaptopAsset>('assets');
  const existingSerials = new Set(existingAssets.map((a) => a.serial.toUpperCase()));
  const existingIds = new Set(existingAssets.map((a) => a.id));

  const payload = buildDemoRecords();
  const assetsToAdd = payload.assets.filter(
    (a) => !existingIds.has(a.id) && !existingSerials.has(a.serial.toUpperCase())
  );

  if (assetsToAdd.length === 0) {
    await dbSetMeta<DemoSeedState>(DEMO_SEED_META_KEY, 'seeded');
    return 0;
  }

  const addedAssetIds = new Set(assetsToAdd.map((a) => a.id));

  await dbRunTransaction(
    ['assets', 'loans', 'warranties', 'maintenance', 'incidents', 'history'],
    (stores) => {
      for (const a of assetsToAdd) stores.assets.put(a);
      for (const l of payload.loans) if (addedAssetIds.has(l.assetId)) stores.loans.put(l);
      for (const w of payload.warranties) if (addedAssetIds.has(w.assetId)) stores.warranties.put(w);
      for (const m of payload.maintenance) if (addedAssetIds.has(m.assetId)) stores.maintenance.put(m);
      for (const inc of payload.incidents) if (addedAssetIds.has(inc.assetId)) stores.incidents.put(inc);
      for (const evt of payload.history) if (addedAssetIds.has(evt.assetId)) stores.history.put(evt);
    }
  );

  await dbSetMeta<DemoSeedState>(DEMO_SEED_META_KEY, 'seeded');
  return assetsToAdd.length;
}

export const DEMO_SERIALS = [
  'DEMO-DL5420-01',
  'DEMO-DL3340-02',
  'DEMO-HP440-03',
  'DEMO-LT14-04',
  'DEMO-GW141-05',
  'DEMO-DL3570-06',
  'DEMO-HP840-07',
  'DEMO-DL5580-08',
  'DEMO-LTE14-09',
  'DEMO-HP450-10',
] as const;

const PROTECTED_ROUJI_SERIALS = new Set([
  'PF4DW3M1',
  '9POL932',
  'DQ440N2',
  'PF4GZBAY',
  'FNBKWD2',
  '1VV20N2',
  '3QJHC82',
  '5QL92Z2',
  '42Z92Z2',
  '7NL92Z2',
]);

export const DEMO_CLEANUP_META_KEY = 'demo_cleanup_v1_report';

export interface DemoCleanupReport {
  removedAssetSerials: string[];
  removedLoans: number;
  removedWarranties: number;
  removedMaintenance: number;
  removedIncidents: number;
  removedHistory: number;
  removedTeleworkHistory: number;
  removedLeaderHistory: number;
  removedDocuments: number;
  removedLabelLogs: number;
  removedTasks: number;
  removedCollaborators: number;
  protectedRoujiFound: string[];
  otherRealAssetsCount: number;
  executedAt: string;
}

const DEMO_SERIAL_SET = new Set<string>(DEMO_SERIALS);

function isProtectedRoujiSerial(serial: string | undefined): boolean {
  return Boolean(serial && PROTECTED_ROUJI_SERIALS.has(serial.trim().toUpperCase()));
}

function isVerifiedDemoAsset(asset: LaptopAsset): boolean {
  const norm = (asset.serial || '').trim().toUpperCase();
  if (!norm || isProtectedRoujiSerial(norm)) return false;
  if (!DEMO_SERIAL_SET.has(norm)) return false;
  return Boolean(
    asset.isDemo === true ||
      asset.demoDatasetId === DEMO_DATASET_ID ||
      asset.id.startsWith('demo_asset_')
  );
}

/**
 * Surgically removes ONLY the 10 verified DEMO assets and records exclusively linked
 * to them. Never clears IndexedDB, never touches any real or Rouji reference records.
 */
export async function purgeSpecificDemoRecords(): Promise<DemoCleanupReport> {
  const [
    assets,
    loans,
    warranties,
    maintenance,
    incidents,
    history,
    teleworkHistory,
    leaderHistory,
    documents,
    labelLogs,
    tasks,
    collaborators,
  ] = await Promise.all([
    dbGetAll<LaptopAsset>('assets'),
    dbGetAll<LoanRecord>('loans'),
    dbGetAll<WarrantyRecord>('warranties'),
    dbGetAll<MaintenanceExpedition>('maintenance'),
    dbGetAll<IncidentRecord>('incidents'),
    dbGetAll<InventoryHistoryEvent>('history'),
    dbGetAll<{ id: string; assetId?: string; assetSerial?: string }>('teleworkHistory'),
    dbGetAll<{ id: string; assetId?: string; assetSerial?: string }>('leaderHistory'),
    dbGetAll<{ id: string; assetId?: string; assetSerial?: string }>('documents'),
    dbGetAll<{ id: string; assetId?: string; assetSerial?: string }>('labelLogs'),
    dbGetAll<{ id: string; assetId?: string; serial?: string }>('tasks'),
    dbGetAll<{ id: string; cedula?: string }>('collaborators'),
  ]);

  const demoAssets = assets.filter(isVerifiedDemoAsset);
  const demoAssetIds = new Set(demoAssets.map((a) => a.id));
  const demoAssetSerials = new Set(demoAssets.map((a) => a.serial.trim().toUpperCase()));
  const remainingAssets = assets.filter((a) => !demoAssetIds.has(a.id));

  const remainingCedulas = new Set(
    remainingAssets
      .map((a) => (a.assignedUser?.cedula || '').trim().toUpperCase())
      .filter(Boolean)
  );
  const demoCedulas = new Set(
    demoAssets
      .map((a) => (a.assignedUser?.cedula || '').trim().toUpperCase())
      .filter((c) => Boolean(c) && !remainingCedulas.has(c))
  );

  const isLinkedDemoRecord = (rec: {
    assetId?: string;
    assetSerial?: string;
    serial?: string;
    isDemo?: boolean;
    demoDatasetId?: string;
  }): boolean => {
    const recSerial = (rec.assetSerial || rec.serial || '').trim().toUpperCase();
    if (isProtectedRoujiSerial(recSerial)) return false;
    if (rec.demoDatasetId === DEMO_DATASET_ID || rec.isDemo === true) {
      return !recSerial || DEMO_SERIAL_SET.has(recSerial);
    }
    if (rec.assetId && demoAssetIds.has(rec.assetId)) return true;
    if (recSerial && demoAssetSerials.has(recSerial)) return true;
    return false;
  };

  const demoLoans = loans.filter(isLinkedDemoRecord);
  const demoWarranties = warranties.filter(isLinkedDemoRecord);
  const demoMaintenance = maintenance.filter(isLinkedDemoRecord);
  const demoIncidents = incidents.filter(isLinkedDemoRecord);
  const demoHistory = history.filter(isLinkedDemoRecord);
  const demoTwHist = teleworkHistory.filter(isLinkedDemoRecord);
  const demoLdHist = leaderHistory.filter(isLinkedDemoRecord);
  const demoDocs = documents.filter(isLinkedDemoRecord);
  const demoLabelLogs = labelLogs.filter(isLinkedDemoRecord);
  const demoTasks = tasks.filter(isLinkedDemoRecord);
  const demoCollaborators = collaborators.filter((c) => {
    const ced = (c.cedula || '').trim().toUpperCase();
    return Boolean(ced) && demoCedulas.has(ced);
  });

  await Promise.all([
    ...demoAssets.map((a) => dbDelete('assets', a.id)),
    ...demoLoans.map((l) => dbDelete('loans', l.id)),
    ...demoWarranties.map((w) => dbDelete('warranties', w.id)),
    ...demoMaintenance.map((m) => dbDelete('maintenance', m.id)),
    ...demoIncidents.map((i) => dbDelete('incidents', i.id)),
    ...demoHistory.map((h) => dbDelete('history', h.id)),
    ...demoTwHist.map((r) => dbDelete('teleworkHistory', r.id)),
    ...demoLdHist.map((r) => dbDelete('leaderHistory', r.id)),
    ...demoDocs.map((d) => dbDelete('documents', d.id)),
    ...demoLabelLogs.map((l) => dbDelete('labelLogs', l.id)),
    ...demoTasks.map((t) => dbDelete('tasks', t.id)),
    ...demoCollaborators.map((c) => dbDelete('collaborators', c.id)),
  ]);

  const protectedRoujiFound = remainingAssets
    .map((a) => a.serial.trim().toUpperCase())
    .filter((s) => PROTECTED_ROUJI_SERIALS.has(s));
  const otherRealAssetsCount = remainingAssets.filter(
    (a) => !PROTECTED_ROUJI_SERIALS.has(a.serial.trim().toUpperCase())
  ).length;

  const report: DemoCleanupReport = {
    removedAssetSerials: demoAssets.map((a) => a.serial),
    removedLoans: demoLoans.length,
    removedWarranties: demoWarranties.length,
    removedMaintenance: demoMaintenance.length,
    removedIncidents: demoIncidents.length,
    removedHistory: demoHistory.length,
    removedTeleworkHistory: demoTwHist.length,
    removedLeaderHistory: demoLdHist.length,
    removedDocuments: demoDocs.length,
    removedLabelLogs: demoLabelLogs.length,
    removedTasks: demoTasks.length,
    removedCollaborators: demoCollaborators.length,
    protectedRoujiFound,
    otherRealAssetsCount,
    executedAt: getNicaraguaTimestamp(),
  };

  await dbSetMeta<DemoSeedState>(DEMO_SEED_META_KEY, 'cleared');
  await dbSetMeta<DemoCleanupReport>(DEMO_CLEANUP_META_KEY, report);

  return report;
}

export async function clearDemoDataset(): Promise<{ removedAssets: number }> {
  if (!isSuperAdmin()) {
    throw new Error('Solo el Super Admin puede eliminar registros de demostración.');
  }
  const report = await purgeSpecificDemoRecords();
  return { removedAssets: report.removedAssetSerials.length };
}

