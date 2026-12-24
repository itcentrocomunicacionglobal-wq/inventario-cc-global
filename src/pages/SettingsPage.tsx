import { useState } from 'react';
import { BackToDashboardButton } from '../components/ui/BackToDashboardButton';
import { Link } from 'react-router-dom';
import { Clock, Database, FlaskConical, Globe, KeyRound, Layers, Monitor, Moon, Palette, Sun, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useInventory } from '../contexts/InventoryContext';
import { useTheme, type AppTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { formatMessage } from '../i18n/translations';
import { clearDemoDataset, insertDemoDataset } from '../services/demoSeedService';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

const THEME_META: { id: AppTheme; swatch: string; icon: typeof Monitor }[] = [
  { id: 'blue', swatch: 'bg-[#0B1324] border-[#3B82F6]', icon: Monitor },
  { id: 'dark', swatch: 'bg-zinc-950 border-zinc-500', icon: Moon },
  { id: 'light', swatch: 'bg-white border-slate-400', icon: Sun },
];

export default function SettingsPage() {
  const { session, hasRole } = useAuth();
  const {
    activeAssets,
    deletedAssets,
    historyEvents,
    loans,
    warranties,
    maintenanceExpeditions,
    incidents,
    refreshAll,
  } = useInventory();
  const { language, setLanguage, t } = useLanguage();
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const canManageDemo = hasRole(['SUPER_ADMIN', 'IT']);
  const canDeleteDemo = hasRole(['SUPER_ADMIN']);
  const demoAssetCount = activeAssets.filter((a) => a.isDemo).length;
  const [clearDemoOpen, setClearDemoOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const handleLoadDemo = async () => {
    setDemoBusy(true);
    try {
      const added = await insertDemoDataset();
      await refreshAll();
      toast.success(
        added > 0
          ? formatMessage(t.settings.demoLoadedMsg, { count: added })
          : t.settings.demoAlreadyMsg
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.common.actionError);
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2.5">
          <BackToDashboardButton />
          <h1 className="text-2xl font-bold text-[#F1F5F9]">{t.settings.title}</h1>
        </div>
        <p className="text-sm text-[#94A3B8] mt-1">{t.settings.subtitle}</p>
      </div>

      {/* Appearance Theme Selector */}
      <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
          <Palette className="w-4 h-4 text-[#3B82F6]" /> {t.settings.appearanceTitle}
        </div>
        <p className="text-xs text-[#94A3B8]">{t.settings.appearanceDesc}</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {THEME_META.map((opt) => {
            const Icon = opt.icon;
            const selected = theme === opt.id;
            const copy = t.settings.themes[opt.id];
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                aria-pressed={selected}
                className={`text-left p-4 rounded-xl border transition-colors flex flex-col gap-2 ${
                  selected
                    ? 'bg-[#162442] border-[#3B82F6] ring-1 ring-[#3B82F6]/40'
                    : 'bg-[#0B1324] border-[#334155] hover:border-[#3B82F6]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[#F1F5F9]">
                    <Icon className="w-4 h-4 text-[#3B82F6]" />
                    {copy.label}
                  </span>
                  <span className={`w-5 h-5 rounded-full border-2 ${opt.swatch}`} />
                </div>
                <span className="text-[11px] text-[#94A3B8] leading-snug">
                  {copy.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <Globe className="w-4 h-4 text-[#3B82F6]" /> {t.settings.langTzTitle}
          </div>
          <div className="flex items-center justify-between gap-4 text-xs">
            <span className="text-[#94A3B8]">{t.settings.interfaceLanguage}</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
              className="rounded-lg bg-[#0B1324] border border-[#334155] px-3 py-1.5 text-[#F1F5F9]"
            >
              <option value="ES">Español (ES)</option>
              <option value="EN">English (EN)</option>
              <option value="ZH">简体中文 (ZH-CN)</option>
              <option value="ZH-TW">繁體中文 (ZH-TW)</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-4 text-xs border-t border-[#334155] pt-3">
            <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
              <Clock className="w-3.5 h-3.5" /> {t.settings.officialTz}
            </span>
            <span className="font-mono text-[#F1F5F9]">America/Managua (UTC-6)</span>
          </div>
        </div>

        <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <KeyRound className="w-4 h-4 text-amber-400" /> {t.settings.sessionTitle}
          </div>
          <div className="text-xs space-y-1.5 text-[#94A3B8]">
            <div>{t.settings.activeUser} <strong className="text-[#F1F5F9] font-mono">{session?.username}</strong> ({session?.fullName})</div>
            <div>{t.settings.assignedRole} <strong className="text-sky-400">{session?.role}</strong></div>
            <div>{t.settings.department} <strong className="text-[#F1F5F9]">{session?.department}</strong></div>
          </div>
          <Link
            to="/cambiar-clave"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg"
          >
            {t.settings.changePassword}
          </Link>
        </div>

        <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <Database className="w-4 h-4 text-emerald-400" /> {t.settings.storageTitle}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="bg-[#0B1324] border border-[#334155] rounded-lg p-2.5 flex justify-between">
              <span className="text-[#94A3B8] font-sans">{t.settings.activeAssets}</span>
              <span className="text-[#F1F5F9]">{activeAssets.length}</span>
            </div>
            <div className="bg-[#0B1324] border border-[#334155] rounded-lg p-2.5 flex justify-between">
              <span className="text-[#94A3B8] font-sans">{t.settings.inTrash}</span>
              <span className="text-[#F1F5F9]">{deletedAssets.length}</span>
            </div>
            <div className="bg-[#0B1324] border border-[#334155] rounded-lg p-2.5 flex justify-between">
              <span className="text-[#94A3B8] font-sans">{t.settings.loans}</span>
              <span className="text-[#F1F5F9]">{loans.length}</span>
            </div>
            <div className="bg-[#0B1324] border border-[#334155] rounded-lg p-2.5 flex justify-between">
              <span className="text-[#94A3B8] font-sans">{t.settings.warranties}</span>
              <span className="text-[#F1F5F9]">{warranties.length}</span>
            </div>
            <div className="bg-[#0B1324] border border-[#334155] rounded-lg p-2.5 flex justify-between">
              <span className="text-[#94A3B8] font-sans">{t.settings.maintenance}</span>
              <span className="text-[#F1F5F9]">{maintenanceExpeditions.length}</span>
            </div>
            <div className="bg-[#0B1324] border border-[#334155] rounded-lg p-2.5 flex justify-between">
              <span className="text-[#94A3B8] font-sans">{t.settings.incidents}</span>
              <span className="text-[#F1F5F9]">{incidents.length}</span>
            </div>
            <div className="col-span-2 bg-[#0B1324] border border-[#334155] rounded-lg p-2.5 flex justify-between">
              <span className="text-[#94A3B8] font-sans">{t.settings.auditEvents}</span>
              <span className="text-[#F1F5F9]">{historyEvents.length}</span>
            </div>
          </div>
          <p className="text-[11px] text-[#94A3B8]">{t.settings.storageNote}</p>
        </div>

        <div className="bg-[#111C33] border border-[#334155] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
            <Layers className="w-4 h-4 text-indigo-400" /> {t.settings.backendTitle}
          </div>
          <p className="text-xs text-[#94A3B8] leading-relaxed">{t.settings.backendDesc}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              to="/asistente-excel-rouji"
              className="px-3 py-1.5 text-xs font-medium bg-[#0B1324] hover:bg-[#162442] text-[#94A3B8] hover:text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors"
            >
              {t.nav.assistantExcelRouji}
            </Link>
            <Link
              to="/whatsapp"
              className="px-3 py-1.5 text-xs font-medium bg-[#0B1324] hover:bg-[#162442] text-[#94A3B8] hover:text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors"
            >
              {t.nav.assistantWhatsapp}
            </Link>
          </div>
        </div>
      </div>

      {/* Controlled DEMO Dataset Panel */}
      {canManageDemo && (
        <div className="bg-[#111C33] border border-amber-500/40 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
              <FlaskConical className="w-4 h-4" /> {t.settings.demoTitle}
            </div>
            <span className="font-mono text-xs text-[#F1F5F9]">
              {t.settings.demoCount} <strong>{demoAssetCount}</strong> / 10
            </span>
          </div>
          <p className="text-xs text-[#94A3B8] leading-relaxed">{t.settings.demoDesc}</p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={demoBusy}
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#3B82F6] text-white rounded-lg disabled:opacity-50"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {demoBusy ? t.common.processing : t.settings.loadDemo}
            </button>
            {canDeleteDemo && (
              <button
                type="button"
                disabled={demoBusy || demoAssetCount === 0}
                onClick={() => setClearDemoOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#162442] hover:bg-rose-950/60 text-amber-200 hover:text-rose-300 border border-[#334155] rounded-lg disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.settings.clearDemo}
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={clearDemoOpen}
        onClose={() => setClearDemoOpen(false)}
        title={t.settings.clearDemoTitle}
        description={t.settings.clearDemoDesc}
        confirmLabel={t.inventory.clearDemoConfirm}
        destructive
        onConfirm={async () => {
          const res = await clearDemoDataset();
          await refreshAll();
          toast.success(formatMessage(t.settings.demoRemovedMsg, { count: res.removedAssets }));
        }}
      />
    </div>
  );
}
