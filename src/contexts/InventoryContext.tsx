import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_FILTERS,
  type DashboardStats,
  type InventoryFilters,
  type InventoryHistoryEvent,
  type LaptopAsset,
  type LoanRecord,
  type MaintenanceExpedition,
  type WarrantyRecord,
} from '../types';
import type { IncidentRecord } from '../types/extended';
import {
  computeDashboardStats,
  getActiveAssets,
  getDeletedAssets,
  getHistoryEvents,
} from '../services/inventoryService';
import { listLoans } from '../services/loanService';
import { listWarranties } from '../services/warrantyService';
import { listMaintenanceExpeditions } from '../services/maintenanceService';
import { listIncidents } from '../services/incidentService';
import { purgeSpecificDemoRecords } from '../services/demoSeedService';
import { insertRoujiReferenceRecords } from '../services/roujiReferenceSeedService';
import { syncCollaboratorMissingDataTasks } from '../services/collaboratorDossierService';
import { syncAllOperationalTasks } from '../services/taskSyncService';

interface InventoryContextValue {
  activeAssets: LaptopAsset[];
  deletedAssets: LaptopAsset[];
  historyEvents: InventoryHistoryEvent[];
  loans: LoanRecord[];
  warranties: WarrantyRecord[];
  maintenanceExpeditions: MaintenanceExpedition[];
  incidents: IncidentRecord[];
  stats: DashboardStats;
  loading: boolean;
  filters: InventoryFilters;
  setFilters: React.Dispatch<React.SetStateAction<InventoryFilters>>;
  resetFilters: () => void;
  applyQuickFilter: (partial: Partial<InventoryFilters>) => void;
  refreshAll: () => Promise<void>;
}

const InventoryContext = createContext<InventoryContextValue | undefined>(undefined);

export function InventoryProvider({ children }: { children: React.ReactNode }) {
  const [activeAssets, setActiveAssets] = useState<LaptopAsset[]>([]);
  const [deletedAssets, setDeletedAssets] = useState<LaptopAsset[]>([]);
  const [historyEvents, setHistoryEvents] = useState<InventoryHistoryEvent[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [warranties, setWarranties] = useState<WarrantyRecord[]>([]);
  const [maintenanceExpeditions, setMaintenanceExpeditions] = useState<MaintenanceExpedition[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<InventoryFilters>(DEFAULT_FILTERS);

  const refreshAll = useCallback(async () => {
    try {
      try {
        await syncCollaboratorMissingDataTasks();
      } catch {
        // Do not block inventory reads if background sync fails on restricted storage
      }
      try {
        await syncAllOperationalTasks();
      } catch {
        // Do not block inventory reads if operational task sync fails
      }
      const [active, deleted, hist, loanList, warList, mntList, incList] = await Promise.all([
        getActiveAssets(),
        getDeletedAssets(),
        getHistoryEvents(),
        listLoans(),
        listWarranties(),
        listMaintenanceExpeditions(),
        listIncidents(),
      ]);
      setActiveAssets(active);
      setDeletedAssets(deleted);
      setHistoryEvents(hist);
      setLoans(loanList);
      setWarranties(warList);
      setMaintenanceExpeditions(mntList);
      setIncidents(incList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await purgeSpecificDemoRecords();
      } catch {
        // Ignore cleanup errors on restricted browsers
      }
      try {
        await insertRoujiReferenceRecords();
      } catch {
        // Ignore seed errors on restricted browsers
      }
      await refreshAll();
    })();
  }, [refreshAll]);

  const stats = useMemo(
    () => computeDashboardStats(activeAssets, maintenanceExpeditions),
    [activeAssets, maintenanceExpeditions]
  );

  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), []);

  const applyQuickFilter = useCallback((partial: Partial<InventoryFilters>) => {
    setFilters({ ...DEFAULT_FILTERS, ...partial });
  }, []);

  return (
    <InventoryContext.Provider
      value={{
        activeAssets,
        deletedAssets,
        historyEvents,
        loans,
        warranties,
        maintenanceExpeditions,
        incidents,
        stats,
        loading,
        filters,
        setFilters,
        resetFilters,
        applyQuickFilter,
        refreshAll,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory(): InventoryContextValue {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used within InventoryProvider');
  return ctx;
}
