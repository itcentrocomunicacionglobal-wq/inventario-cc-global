import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
  Wrench,
  X,
} from 'lucide-react';
import type { TaskItem, TaskMovementType, TaskStatus } from '../../types/extended';
import {
  confirmTask,
  createOrMergeTask,
  discardTask,
  listTasks,
  reopenTask,
  TASKS_UPDATED_EVENT,
  updateTaskDetails,
} from '../../services/taskService';
import {
  isDossierTaskType,
  MISSING_CEDULA_TASK_TYPE,
  MISSING_PHOTO_TASK_TYPE,
} from '../../services/collaboratorDossierService';
import { isOperationalAutoTaskType } from '../../services/taskSyncService';
import {
  formatNicaraguaDateTime,
  getManaguaDayBucket,
} from '../../services/clockService';
import { useAuth } from '../../contexts/AuthContext';
import { useCollaboratorDossierModals } from '../../contexts/CollaboratorDossierModalContext';
import { useToast } from '../../contexts/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatMessage } from '../../i18n/translations';

type DrawerFilter = 'TODAS' | 'PENDIENTE' | 'EN_REVISION' | 'COMPLETADA';
type DayBucket = 'HOY' | 'AYER' | 'ANTERIORES';

const MOVEMENT_TYPES: TaskMovementType[] = [
  'ASIGNACION',
  'CAMBIO_EQUIPO',
  'BAJA_RENUNCIA',
  'PRESTAMO',
  'EQUIPO_SIN_CONSECUTIVO',
  'INCIDENCIA_OPERATIVA',
];

function getStatusClasses(status: TaskStatus): string {
  switch (status) {
    case 'PENDIENTE':
      return 'border-rose-500/40 bg-rose-950/20';
    case 'EN_REVISION':
      return 'border-amber-500/40 bg-amber-950/20';
    case 'COMPLETADA':
      return 'border-emerald-500/40 bg-emerald-950/20';
    default:
      return 'border-[#334155] bg-[#0B1324]/70 opacity-75';
  }
}

export function NotificationBellDrawer() {
  const navigate = useNavigate();
  const { session, hasRole } = useAuth();
  const { openCedulaModal, openPhotoModal } = useCollaboratorDossierModals();
  const { t, tr, language } = useLanguage();
  const toast = useToast();
  const canManageDossier = hasRole(['SUPER_ADMIN', 'RRHH']);
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [filter, setFilter] = useState<DrawerFilter>('TODAS');
  const [collapsedBuckets, setCollapsedBuckets] = useState<Record<DayBucket, boolean>>({
    HOY: false,
    AYER: false,
    ANTERIORES: true,
  });

  const [showCreate, setShowCreate] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    movementType: 'ASIGNACION' as TaskMovementType,
    collaboratorName: '',
    cedula: '',
    consecutiveNumber: '',
    serial: '',
    missingDataReason: '',
    observations: '',
  });

  const [editForm, setEditForm] = useState({
    collaboratorName: '',
    cedula: '',
    consecutiveNumber: '',
    serial: '',
    missingDataReason: '',
    observations: '',
  });

  const drawerRef = useRef<HTMLDivElement | null>(null);

  const getStatusLabel = (status: TaskStatus): { text: string; cls: string } => {
    switch (status) {
      case 'PENDIENTE':
        return { text: t.tasks.statusLabels.PENDIENTE, cls: 'text-rose-400' };
      case 'EN_REVISION':
        return { text: t.tasks.statusLabels.EN_REVISION, cls: 'text-amber-300' };
      case 'COMPLETADA':
        return { text: t.tasks.statusLabels.COMPLETADA, cls: 'text-emerald-400' };
      default:
        return { text: t.tasks.statusLabels.DESCARTADA, cls: 'text-[#94A3B8]' };
    }
  };

  const loadTasks = async () => {
    try {
      setTasks(await listTasks());
    } catch {
      // ignore initial read failures
    }
  };

  useEffect(() => {
    void loadTasks();
    const onUpdated = () => void loadTasks();
    window.addEventListener(TASKS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(TASKS_UPDATED_EVENT, onUpdated);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingTask) setEditingTask(null);
        else setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editingTask]);

  const counts = useMemo(() => {
    let pending = 0;
    let review = 0;
    let completed = 0;
    for (const task of tasks) {
      if (task.status === 'PENDIENTE') pending++;
      else if (task.status === 'EN_REVISION') review++;
      else if (task.status === 'COMPLETADA') completed++;
    }
    return { pending, review, completed, total: tasks.length };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    if (filter === 'TODAS') return tasks;
    return tasks.filter((task) => task.status === filter);
  }, [tasks, filter]);

  const grouped = useMemo(() => {
    const out: Record<DayBucket, TaskItem[]> = {
      HOY: [],
      AYER: [],
      ANTERIORES: [],
    };
    for (const task of filteredTasks) {
      out[getManaguaDayBucket(task.createdAt)].push(task);
    }
    return out;
  }, [filteredTasks]);

  const toggleBucket = (b: DayBucket) => {
    setCollapsedBuckets((prev) => ({ ...prev, [b]: !prev[b] }));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { merged } = await createOrMergeTask({
        ...createForm,
        source: 'MANUAL',
        responsibleName: session?.fullName,
      });
      toast.success(merged ? t.tasks.mergedToast : t.tasks.createdToast);
      setCreateForm({
        movementType: 'ASIGNACION',
        collaboratorName: '',
        cedula: '',
        consecutiveNumber: '',
        serial: '',
        missingDataReason: '',
        observations: '',
      });
      setShowCreate(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.actionError);
    }
  };

  const openEdit = (task: TaskItem) => {
    setEditingTask(task);
    setEditForm({
      collaboratorName: task.collaboratorName,
      cedula: task.cedula,
      consecutiveNumber: task.consecutiveNumber,
      serial: task.serial,
      missingDataReason: '',
      observations: task.observations,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    setBusyId(editingTask.id);
    try {
      await updateTaskDetails({ taskId: editingTask.id, ...editForm });
      toast.success(t.tasks.updatedToast);
      setEditingTask(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.actionError);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirm = async (task: TaskItem) => {
    setBusyId(task.id);
    try {
      await confirmTask(task.id);
      toast.success(
        formatMessage(t.tasks.confirmedToast, {
          type: t.tasks.movementLabels[task.movementType],
        })
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.actionError);
      await loadTasks();
    } finally {
      setBusyId(null);
    }
  };

  const handleDiscard = async (task: TaskItem) => {
    setBusyId(task.id);
    try {
      await discardTask(task.id, t.tasks.discardedToast);
      toast.info(t.tasks.discardedToast);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.actionError);
    } finally {
      setBusyId(null);
    }
  };

  const handleReopen = async (task: TaskItem) => {
    setBusyId(task.id);
    try {
      await reopenTask(task.id);
      toast.info(t.tasks.reopenedToast);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.actionError);
    } finally {
      setBusyId(null);
    }
  };

  const bellBadgeStyle =
    counts.pending > 0
      ? 'bg-rose-500/90 text-white'
      : counts.review > 0
      ? 'bg-amber-500/90 text-slate-950'
      : 'bg-[#162442] text-[#94A3B8]';

  const badgeCount = counts.pending + counts.review;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${t.tasks.bellTitle} (${counts.pending} ${t.tasks.pending}, ${counts.review} ${t.tasks.inReview})`}
        title={t.tasks.bellTitle}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#334155] bg-[#111C33] hover:bg-[#162442] text-[#F1F5F9] transition-colors shrink-0"
      >
        <Bell className="w-4 h-4" />
        {badgeCount > 0 ? (
          <span
            className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums shadow ${bellBadgeStyle}`}
          >
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        ) : (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#64748B]/70"
          />
        )}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#070D19]/70 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t.tasks.drawerAria}
            className="w-full max-w-[460px] h-full bg-[#0B1324] border-l border-[#334155] shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#334155] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#3B82F6]" />
                  {t.tasks.drawerTitle}
                </h2>
                <p className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
                  {tr('Total', 'Total', '总计')}: <strong className="text-[#F1F5F9]">{counts.total}</strong> ·{' '}
                  {t.tasks.pending}: <strong className="text-rose-400">{counts.pending}</strong> · {t.tasks.inReview}:{' '}
                  <strong className="text-amber-300">{counts.review}</strong> · {t.tasks.completed}:{' '}
                  <strong className="text-emerald-400">{counts.completed}</strong>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowCreate((s) => !s)}
                  title={t.tasks.newTooltip}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t.tasks.newBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t.tasks.closePanel}
                  className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="px-4 py-2.5 border-b border-[#334155] flex flex-wrap gap-1.5 shrink-0 bg-[#111C33]/60">
              {(
                [
                  { id: 'TODAS', label: formatMessage(t.tasks.tabAll, { count: counts.total }) },
                  { id: 'PENDIENTE', label: formatMessage(t.tasks.tabPending, { count: counts.pending }) },
                  { id: 'EN_REVISION', label: formatMessage(t.tasks.tabReview, { count: counts.review }) },
                  { id: 'COMPLETADA', label: formatMessage(t.tasks.tabCompleted, { count: counts.completed }) },
                ] as { id: DrawerFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors ${
                    filter === tab.id
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#0B1324] text-[#94A3B8] border border-[#334155] hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {showCreate && (
                <form
                  onSubmit={handleCreateSubmit}
                  className="rounded-xl border border-[#3B82F6]/40 bg-[#111C33] p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#F1F5F9]">{t.tasks.createTitle}</span>
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="text-[#94A3B8] hover:text-[#F1F5F9]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <select
                    value={createForm.movementType}
                    onChange={(e) =>
                      setCreateForm({
                        ...createForm,
                        movementType: e.target.value as TaskMovementType,
                      })
                    }
                    className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 text-[#F1F5F9]"
                  >
                    {MOVEMENT_TYPES.map((mt) => (
                      <option key={mt} value={mt}>
                        {t.tasks.movementLabels[mt]}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      placeholder={t.tasks.serialPlaceholder}
                      value={createForm.serial}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, serial: e.target.value.toUpperCase() })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 font-mono text-[#F1F5F9] placeholder-[#64748B]"
                    />
                    <input
                      placeholder={t.tasks.consecutivePlaceholder}
                      value={createForm.consecutiveNumber}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          consecutiveNumber: e.target.value.replace(/[^0-9]/g, ''),
                        })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 font-mono text-[#F1F5F9] placeholder-[#64748B]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      placeholder={t.tasks.collaboratorPlaceholder}
                      value={createForm.collaboratorName}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, collaboratorName: e.target.value })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 text-[#F1F5F9] placeholder-[#64748B]"
                    />
                    <input
                      placeholder={t.tasks.cedulaPlaceholder}
                      value={createForm.cedula}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, cedula: e.target.value.toUpperCase() })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 font-mono text-[#F1F5F9] placeholder-[#64748B]"
                    />
                  </div>
                  <input
                    placeholder={t.tasks.missingPlaceholder}
                    value={createForm.missingDataReason}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, missingDataReason: e.target.value })
                    }
                    className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 text-[#F1F5F9] placeholder-[#64748B]"
                  />
                  <textarea
                    rows={2}
                    placeholder={t.tasks.obsPlaceholder}
                    value={createForm.observations}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, observations: e.target.value })
                    }
                    className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 text-[#F1F5F9] placeholder-[#64748B]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="px-3 py-1.5 rounded-lg border border-[#334155] text-[#94A3B8]"
                    >
                      {t.common.cancel}
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-semibold"
                    >
                      {t.tasks.saveTask}
                    </button>
                  </div>
                  <p className="text-[10px] text-[#64748B]">{t.tasks.dedupHint}</p>
                </form>
              )}

              {editingTask && (
                <form
                  onSubmit={handleSaveEdit}
                  className="rounded-xl border border-amber-500/40 bg-[#111C33] p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-300">
                      {formatMessage(t.tasks.editTitle, {
                        type: t.tasks.movementLabels[editingTask.movementType],
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingTask(null)}
                      className="text-[#94A3B8] hover:text-[#F1F5F9]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      placeholder={t.inventory.detail.serial}
                      value={editForm.serial}
                      onChange={(e) =>
                        setEditForm({ ...editForm, serial: e.target.value.toUpperCase() })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 font-mono text-[#F1F5F9]"
                    />
                    <input
                      placeholder={t.tasks.consecutivePlaceholder}
                      value={editForm.consecutiveNumber}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          consecutiveNumber: e.target.value.replace(/[^0-9]/g, ''),
                        })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 font-mono text-[#F1F5F9]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      placeholder={t.tasks.collaboratorPlaceholder}
                      value={editForm.collaboratorName}
                      onChange={(e) =>
                        setEditForm({ ...editForm, collaboratorName: e.target.value })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 text-[#F1F5F9]"
                    />
                    <input
                      placeholder={t.inventory.detail.cedula}
                      value={editForm.cedula}
                      onChange={(e) =>
                        setEditForm({ ...editForm, cedula: e.target.value.toUpperCase() })
                      }
                      className="rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 font-mono text-[#F1F5F9]"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder={t.tasks.obsPlaceholder}
                    value={editForm.observations}
                    onChange={(e) =>
                      setEditForm({ ...editForm, observations: e.target.value })
                    }
                    className="w-full rounded-lg bg-[#0B1324] border border-[#334155] px-2.5 py-1.5 text-[#F1F5F9]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingTask(null)}
                      className="px-3 py-1.5 rounded-lg border border-[#334155] text-[#94A3B8]"
                    >
                      {t.common.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={busyId === editingTask.id}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold"
                    >
                      {t.tasks.saveData}
                    </button>
                  </div>
                </form>
              )}

              {filteredTasks.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2 border border-dashed border-[#334155] rounded-xl">
                  <Bell className="w-7 h-7 text-[#64748B] mx-auto" />
                  <div className="text-sm font-medium text-[#F1F5F9]">{t.tasks.emptyTitle}</div>
                  <p className="text-xs text-[#94A3B8]">{t.tasks.emptyDesc}</p>
                </div>
              ) : (
                (['HOY', 'AYER', 'ANTERIORES'] as DayBucket[]).map((bucket) => {
                  const list = grouped[bucket];
                  if (list.length === 0) return null;
                  const isCollapsed = collapsedBuckets[bucket];
                  return (
                    <section key={bucket} className="space-y-2">
                      <button
                        type="button"
                        onClick={() => toggleBucket(bucket)}
                        className="w-full flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] hover:text-[#F1F5F9]"
                      >
                        <span className="flex items-center gap-1.5">
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          {t.tasks.buckets[bucket]}
                        </span>
                        <span className="font-mono tabular-nums">{list.length}</span>
                      </button>

                      {!isCollapsed && (
                        <div className="space-y-2.5">
                          {list.map((task) => {
                            const st = getStatusLabel(task.status);
                            const isDossierTask = isDossierTaskType(task.movementType);
                            const isOpTask = isOperationalAutoTaskType(task.movementType);
                            const isSystemTask = isDossierTask || isOpTask;
                            const isPhotoTask = task.movementType === MISSING_PHOTO_TASK_TYPE;
                            const isCedulaTask = task.movementType === MISSING_CEDULA_TASK_TYPE;
                            const isOpen =
                              task.status === 'PENDIENTE' || task.status === 'EN_REVISION';

                            const handleOpenDossierTarget = () => {
                              setOpen(false);
                              if (isPhotoTask) {
                                openPhotoModal({
                                  collaboratorId: task.collaboratorId,
                                  assetId: task.assetId,
                                });
                              } else if (isCedulaTask) {
                                openCedulaModal({
                                  collaboratorId: task.collaboratorId,
                                  assetId: task.assetId,
                                });
                              }
                            };

                            const handleOpenOperationalTarget = () => {
                              setOpen(false);
                              if (task.targetRoute) {
                                navigate(task.targetRoute);
                              }
                            };

                            const priorityBadge =
                              task.priority === 'ALTA'
                                ? { label: tr('ALTA', 'HIGH', '高'), cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' }
                                : task.priority === 'MEDIA'
                                ? { label: tr('MEDIA', 'MED', '中'), cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' }
                                : task.priority === 'BAJA'
                                ? { label: tr('BAJA', 'LOW', '低'), cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' }
                                : null;

                            return (
                              <article
                                key={task.id}
                                onClick={
                                  isDossierTask && isOpen
                                    ? handleOpenDossierTarget
                                    : isOpTask && isOpen && task.targetRoute
                                    ? handleOpenOperationalTarget
                                    : undefined
                                }
                                className={`rounded-xl border p-3.5 space-y-2 text-xs ${getStatusClasses(task.status)} ${
                                  isSystemTask && isOpen
                                    ? 'cursor-pointer hover:border-[#3B82F6] transition-colors'
                                    : ''
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="font-semibold text-[#F1F5F9] flex items-center gap-1.5 flex-wrap">
                                      {isPhotoTask && (
                                        <CameraOff className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                                      )}
                                      {isCedulaTask && (
                                        <CreditCard className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                      )}
                                      {task.movementType === 'MANTENIMIENTO_SEGUIMIENTO' && (
                                        <Wrench className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                      )}
                                      {task.movementType === 'GARANTIA_ATENCION' && (
                                        <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                      )}
                                      <span>{task.title || t.tasks.movementLabels[task.movementType]}</span>
                                      {priorityBadge && (
                                        <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold tracking-wide ${priorityBadge.cls}`}>
                                          {priorityBadge.label}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-[#94A3B8]">
                                      {t.tasks.originLabel} {t.tasks.sourceLabels[task.source]}
                                      {isDossierTask && (
                                        <span className="text-[#64748B]">
                                          {' '}· {t.dossier.linkedToDossier}
                                        </span>
                                      )}
                                      {isOpTask && (
                                        <span className="text-sky-400/90">
                                          {' '}· {t.tasks.movementLabels[task.movementType]}
                                        </span>
                                      )}
                                      {!isSystemTask && task.linkedSources.length > 1 && (
                                        <span className="text-sky-400">
                                          {' '}· {formatMessage(t.tasks.linkedSuffix, { count: task.linkedSources.length - 1 })}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <span className={`text-[11px] font-semibold shrink-0 ${st.cls}`}>
                                    {st.text}
                                  </span>
                                </div>

                                {task.description && (
                                  <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                                    {task.description}
                                  </p>
                                )}

                                <div className="flex gap-3">
                                  {task.photoUrl && (
                                    <img
                                      src={task.photoUrl}
                                      alt={task.collaboratorName || ''}
                                      referrerPolicy="no-referrer"
                                      className="w-12 h-12 rounded-lg object-cover border border-[#334155] shrink-0"
                                    />
                                  )}
                                  <div className="space-y-0.5 min-w-0 flex-1">
                                    {(task.collaboratorName || !isOpTask) && (
                                      <div className="flex items-center gap-1.5 text-[#F1F5F9] font-medium truncate">
                                        <User className="w-3 h-3 text-[#64748B] shrink-0" />
                                        {task.collaboratorName || t.tasks.noCollaborator}
                                      </div>
                                    )}
                                    {(task.cedula || !isOpTask) && (
                                      <div className="text-[11px] font-mono text-[#94A3B8]">
                                        {task.cedula || t.tasks.noCedula}
                                      </div>
                                    )}
                                    <div className="text-[11px] font-mono text-sky-400">
                                      {task.consecutiveNumber ? `#${task.consecutiveNumber}` : t.tasks.noConsec} ·{' '}
                                      {task.serial || t.tasks.noSerial}
                                      {task.relatedAssetIds && task.relatedAssetIds.length > 1 && (
                                        <span className="text-[#94A3B8] font-sans ml-1">
                                          (+{task.relatedAssetIds.length - 1})
                                        </span>
                                      )}
                                    </div>
                                    {task.dueDate && (
                                      <div className="text-[10px] text-amber-300 font-medium tabular-nums">
                                        {tr('Vence / límite:', 'Due:', '截止日期:')} {task.dueDate}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {task.missingDataReason && task.status !== 'COMPLETADA' && (
                                  <div className="flex items-start gap-1.5 text-[11px] text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                    <span>{t.tasks.pendingFix} {task.missingDataReason}</span>
                                  </div>
                                )}

                                {task.observations && (
                                  <p className="text-[11px] text-[#CBD5E1]">{task.observations}</p>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#94A3B8] pt-1 border-t border-[#334155]/50">
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock className="w-3 h-3" />
                                    {formatNicaraguaDateTime(task.createdAt, language)} {t.timezoneShort}
                                  </span>
                                  <span>{t.tasks.respLabel} {task.responsibleName}</span>
                                </div>

                                {task.status === 'COMPLETADA' && task.completedBy && (
                                  <div className="text-[11px] text-emerald-400 flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    {t.tasks.confirmedBy} {task.completedBy.fullName} ·{' '}
                                    {formatNicaraguaDateTime(task.completedAt, language)}
                                  </div>
                                )}

                                <div
                                  className="flex flex-wrap items-center gap-1.5 pt-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {isDossierTask && isOpen ? (
                                    canManageDossier ? (
                                      <button
                                        type="button"
                                        onClick={handleOpenDossierTarget}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white font-semibold ${
                                          isPhotoTask
                                            ? 'bg-orange-600 hover:bg-orange-500'
                                            : 'bg-rose-600 hover:bg-rose-500'
                                        }`}
                                      >
                                        {isPhotoTask ? (
                                          <CameraOff className="w-3.5 h-3.5" />
                                        ) : (
                                          <CreditCard className="w-3.5 h-3.5" />
                                        )}
                                        {isPhotoTask
                                          ? t.dossier.completePhotoBtn
                                          : t.dossier.completeCedulaBtn}
                                      </button>
                                    ) : (
                                      <div className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                                        <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                        <span>{t.dossier.readOnlyNotice}</span>
                                      </div>
                                    )
                                  ) : isOpTask && isOpen ? (
                                    <button
                                      type="button"
                                      onClick={handleOpenOperationalTarget}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#3B82F6] text-white font-semibold"
                                    >
                                      {tr('Ir a resolver', 'Go to resolve', '前往处理')}
                                      <ArrowRight className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <>
                                      {isOpen && !isSystemTask && (
                                        <>
                                          <button
                                            type="button"
                                            disabled={busyId === task.id}
                                            onClick={() => handleConfirm(task)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold disabled:opacity-50"
                                          >
                                            <CheckCircle2 className="w-3 h-3" />
                                            {t.tasks.confirmApply}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => openEdit(task)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155]"
                                          >
                                            <Edit3 className="w-3 h-3" />
                                            {t.tasks.completeData}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busyId === task.id}
                                            onClick={() => handleDiscard(task)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#162442] hover:bg-[#1e3157] text-rose-400 border border-[#334155]"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                            {t.tasks.discard}
                                          </button>
                                        </>
                                      )}
                                      {!isSystemTask &&
                                        (task.status === 'COMPLETADA' ||
                                          task.status === 'DESCARTADA') && (
                                          <button
                                            type="button"
                                            disabled={busyId === task.id}
                                            onClick={() => handleReopen(task)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#162442] hover:bg-[#1e3157] text-sky-400 border border-[#334155]"
                                          >
                                            <RotateCcw className="w-3 h-3" />
                                            {t.tasks.reopen}
                                          </button>
                                        )}
                                    </>
                                  )}
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
