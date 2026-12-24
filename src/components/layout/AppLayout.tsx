import React, { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  Laptop,
  UserCheck,
  ArrowLeftRight,
  ShieldCheck,
  Wrench,
  AlertOctagon,
  Home,
  Barcode,
  ScanBarcode,
  ClipboardCheck,
  History,
  Users,
  Settings,
  Trash2,
  DatabaseBackup,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Clock,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  Boxes,
  UserRound,
  ClipboardList,
  Sparkles,
  FileSpreadsheet,
  MessageSquare,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { LanguageSelector } from '../../i18n/LanguageSelector';
import { formatNicaraguaDate, formatNicaraguaTime } from '../../services/clockService';
import { NotificationBellDrawer } from '../notifications/NotificationBellDrawer';
import type { UserRole } from '../../types';

type GroupKey =
  | 'inicio'
  | 'inventario'
  | 'recursosHumanos'
  | 'asistentesIA'
  | 'controlReportes'
  | 'administracion';

type NavLabelKey = Exclude<
  keyof typeof import('../../i18n/translations').TRANSLATIONS.ES.nav,
  'groups'
>;

interface NavItem {
  to: string;
  labelKey: NavLabelKey;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

interface NavGroup {
  groupKey: GroupKey;
  icon: React.ComponentType<{ className?: string }>;
  directLink?: boolean;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupKey: 'inicio',
    icon: Home,
    directLink: true,
    items: [{ to: '/', labelKey: 'dashboard', icon: Home }],
  },
  {
    groupKey: 'inventario',
    icon: Boxes,
    items: [
      { to: '/inventario', labelKey: 'inventory', icon: Laptop },
      { to: '/asignaciones', labelKey: 'assignments', icon: UserCheck },
      { to: '/prestamos', labelKey: 'loans', icon: ArrowLeftRight, roles: ['SUPER_ADMIN', 'IT'] },
      { to: '/garantias', labelKey: 'warranties', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'IT'] },
      { to: '/mantenimiento', labelKey: 'maintenance', icon: Wrench, roles: ['SUPER_ADMIN', 'IT'] },
      { to: '/perdidos', labelKey: 'lost', icon: AlertOctagon },
      { to: '/etiquetas', labelKey: 'labels', icon: Barcode, roles: ['SUPER_ADMIN', 'IT'] },
    ],
  },
  {
    groupKey: 'recursosHumanos',
    icon: UserRound,
    items: [{ to: '/teletrabajo', labelKey: 'telework', icon: Home }],
  },
  {
    groupKey: 'asistentesIA',
    icon: Sparkles,
    items: [
      {
        to: '/asistente-excel-rouji',
        labelKey: 'assistantExcelRouji',
        icon: FileSpreadsheet,
        roles: ['SUPER_ADMIN', 'IT'],
      },
      {
        to: '/whatsapp',
        labelKey: 'assistantWhatsapp',
        icon: MessageSquare,
        roles: ['SUPER_ADMIN', 'IT', 'RRHH'],
      },
    ],
  },
  {
    groupKey: 'controlReportes',
    icon: ClipboardList,
    items: [
      { to: '/conteo-fisico', labelKey: 'physicalCount', icon: ScanBarcode, roles: ['SUPER_ADMIN', 'IT'] },
      { to: '/auditoria-fisica', labelKey: 'physicalAudit', icon: ClipboardCheck, roles: ['SUPER_ADMIN', 'IT'] },
      { to: '/historial', labelKey: 'history', icon: History },
    ],
  },
  {
    groupKey: 'administracion',
    icon: SlidersHorizontal,
    items: [
      { to: '/importacion', labelKey: 'importRouji', icon: Upload, roles: ['SUPER_ADMIN', 'IT'] },
      { to: '/usuarios', labelKey: 'users', icon: Users, roles: ['SUPER_ADMIN'] },
      { to: '/respaldos', labelKey: 'backups', icon: DatabaseBackup, roles: ['SUPER_ADMIN', 'IT'] },
      { to: '/papelera', labelKey: 'trash', icon: Trash2, roles: ['SUPER_ADMIN'] },
      { to: '/configuracion', labelKey: 'settings', icon: Settings, roles: ['SUPER_ADMIN', 'IT'] },
    ],
  },
];

function isItemActive(to: string, pathname: string): boolean {
  if (to === '/') return pathname === '/';
  return pathname === to;
}

export function AppLayout() {
  const { session, signOut, hasRole } = useAuth();
  const { language, t, tr } = useLanguage();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.roles || hasRole(item.roles)),
      })).filter((group) => group.items.length > 0),
    [hasRole]
  );

  const activeGroupKey = useMemo<GroupKey | null>(() => {
    for (const group of visibleGroups) {
      if (group.items.some((item) => isItemActive(item.to, location.pathname))) {
        return group.groupKey;
      }
    }
    return null;
  }, [visibleGroups, location.pathname]);

  const [expandedGroup, setExpandedGroup] = useState<GroupKey | null>(() => {
    if (activeGroupKey) return activeGroupKey;
    return session?.role === 'RRHH' ? 'recursosHumanos' : null;
  });

  useEffect(() => {
    if (activeGroupKey) {
      const target = visibleGroups.find((g) => g.groupKey === activeGroupKey);
      if (target && !target.directLink) {
        setExpandedGroup(activeGroupKey);
      }
    }
  }, [activeGroupKey, visibleGroups]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  const handleToggleGroup = (key: GroupKey, isMobile: boolean) => {
    if (collapsed && !isMobile) {
      setCollapsed(false);
      setExpandedGroup(key);
      return;
    }
    setExpandedGroup((prev) => (prev === key ? null : key));
  };

  const renderNavContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 h-16 border-b border-[#334155] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg overflow-hidden bg-white shrink-0 border border-[#334155]">
            <img
              src="/assets/aistudio/image_0282b765.png"
              alt="INVENTARIO CC-GLOBAL"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#F1F5F9] leading-tight truncate">
                CC-GLOBAL
              </div>
              <div className="text-[11px] text-[#94A3B8] truncate">
                Global Comunicaciones
              </div>
            </div>
          )}
        </div>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label={t.common.closeMenu}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? t.common.expandSidebar : t.common.collapseSidebar}
            title={collapsed ? t.common.expandSidebar : t.common.collapseSidebar}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav aria-label={t.common.mainMenu} className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        {visibleGroups.map((group) => {
          const GroupIcon = group.icon;
          const groupLabel = t.nav.groups[group.groupKey];
          const isExpanded = expandedGroup === group.groupKey;
          const hasActiveItem = group.groupKey === activeGroupKey;

          if (collapsed && !isMobile) {
            if (group.directLink) {
              const directItem = group.items[0];
              const active = isItemActive(directItem.to, location.pathname);
              return (
                <Link
                  key={group.groupKey}
                  to={directItem.to}
                  title={groupLabel}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-center p-2.5 rounded-lg transition-colors ${
                    active
                      ? 'bg-[#2563EB] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]'
                  }`}
                >
                  <GroupIcon className="w-4 h-4 shrink-0" />
                </Link>
              );
            }

            return (
              <button
                key={group.groupKey}
                type="button"
                onClick={() => handleToggleGroup(group.groupKey, false)}
                title={groupLabel}
                aria-label={`${t.common.openGroup} ${groupLabel}`}
                className={`w-full flex items-center justify-center p-2.5 rounded-lg transition-colors ${
                  hasActiveItem
                    ? 'bg-[#162442] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]'
                }`}
              >
                <GroupIcon className="w-4 h-4 shrink-0" />
              </button>
            );
          }

          if (group.directLink) {
            const directItem = group.items[0];
            const active = isItemActive(directItem.to, location.pathname);
            return (
              <Link
                key={group.groupKey}
                to={directItem.to}
                title={groupLabel}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[11px] font-semibold tracking-wider transition-colors ${
                  active
                    ? 'bg-[#2563EB] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]'
                }`}
              >
                <GroupIcon className="w-4 h-4 shrink-0" />
                <span className="truncate">{groupLabel}</span>
              </Link>
            );
          }

          return (
            <div key={group.groupKey} className="space-y-0.5">
              <button
                type="button"
                onClick={() => handleToggleGroup(group.groupKey, isMobile)}
                aria-expanded={isExpanded}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[11px] font-semibold tracking-wider transition-colors ${
                  hasActiveItem && !isExpanded
                    ? 'text-[#F1F5F9] bg-[#162442]/70'
                    : isExpanded
                    ? 'text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]/50'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <GroupIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{groupLabel}</span>
                </span>
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                )}
              </button>

              {isExpanded && (
                <div className="pl-3 space-y-0.5 pb-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const label = String(t.nav[item.labelKey]);
                    const active = isItemActive(item.to, location.pathname);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        aria-current={active ? 'page' : undefined}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#2563EB] text-[#F1F5F9]'
                            : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Active User Footer */}
      {session && (
        <div className="border-t border-[#334155] p-3 shrink-0">
          {!collapsed || isMobile ? (
            <div className="flex items-center justify-between gap-2 px-1.5 py-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F1F5F9] truncate">
                  {session.fullName}
                </div>
                <div className="text-[11px] text-[#94A3B8] truncate">
                  {session.username} ·{' '}
                  {session.role === 'SUPER_ADMIN'
                    ? tr('Super Admin', 'Super Admin', '超级管理员')
                    : session.role === 'RRHH'
                    ? tr('RRHH', 'HR', '人力资源')
                    : 'IT'}
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                title={t.common.logout}
                className="p-2 rounded-lg text-[#94A3B8] hover:text-rose-400 hover:bg-[#162442] transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={signOut}
              title={t.common.logout}
              className="w-full flex justify-center p-2 rounded-lg text-[#94A3B8] hover:text-rose-400 hover:bg-[#162442] transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#070D19] text-[#F1F5F9]">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col bg-[#0B1324] border-r border-[#334155] sticky top-0 h-screen shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden bg-[#070D19]/80 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="w-[272px] max-w-[85vw] h-full bg-[#0B1324] border-r border-[#334155]">
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="no-print sticky top-0 z-30 h-16 bg-[#0B1324]/95 backdrop-blur border-b border-[#334155] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t.common.openMenu}
              className="lg:hidden p-2 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#162442] shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F1F5F9] truncate">
                {t.appName}
              </div>
              <div className="hidden sm:block text-xs text-[#94A3B8] truncate">
                {t.appSubtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {/* Live Nicaragua Clock */}
            <div
              className="hidden md:flex items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums whitespace-nowrap"
              title={t.timezoneTooltip}
            >
              <Clock className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
              <span className="text-[#F1F5F9]">{formatNicaraguaDate(now, language)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#F1F5F9]">{formatNicaraguaTime(now, language)}</span>
              <span className="text-[10px] text-[#64748B]">{t.timezoneShort}</span>
            </div>

            {/* Central Task Bell Drawer */}
            <NotificationBellDrawer />

            {/* Language Selector */}
            <LanguageSelector />
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
