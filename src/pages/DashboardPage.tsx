import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Laptop,
  UserCheck,
  PackageCheck,
  Wrench,
  ArrowLeftRight,
  ShieldCheck,
  AlertOctagon,
  Home,
  Upload,
} from 'lucide-react';
import { useInventory } from '../contexts/InventoryContext';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useLanguage } from '../i18n/LanguageContext';
import type { InventoryFilters, PrimaryStatus, SubcategoryKey } from '../types';

interface ChartBarEntry {
  id: string;
  name: string;
  count: number;
  category: 'ESTADO PRINCIPAL' | 'INDICADOR INDEPENDIENTE';
  color: string;
  filter: Partial<InventoryFilters>;
}

interface BrandSlice {
  name: string;
  count: number;
  percent: number;
  color: string;
}

interface ModelSlice {
  key: string;
  name: string;
  brand: string;
  modelPart: string;
  isUnspecified: boolean;
  count: number;
  percent: number;
  color: string;
}

const BRAND_COLORS = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#06B6D4',
  '#F43F5E',
  '#EC4899',
  '#14B8A6',
  '#6366F1',
  '#84CC16',
  '#F97316',
  '#64748B',
];

const TOOLTIP_STYLE = {
  backgroundColor: '#0B1324',
  border: '1px solid #334155',
  borderRadius: '8px',
  color: '#F1F5F9',
  fontSize: '12px',
};

function formatPercent(part: number, total: number): string {
  if (total <= 0) return '0%';
  const raw = (part / total) * 100;
  return raw >= 10 || Number.isInteger(raw) ? `${Math.round(raw)}%` : `${raw.toFixed(1)}%`;
}

export function DashboardPage() {
  const { activeAssets, stats, loading, applyQuickFilter } = useInventory();
  const { hasRole } = useAuth();
  const { theme } = useTheme();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const chartColors = useMemo(() => {
    if (theme === 'light') {
      return {
        grid: '#E2E8F0',
        tick: '#475569',
        tooltip: {
          backgroundColor: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '8px',
          color: '#0F172A',
          fontSize: '12px',
        },
      };
    }
    if (theme === 'dark') {
      return {
        grid: '#27272A',
        tick: '#A1A1AA',
        tooltip: {
          backgroundColor: '#111113',
          border: '1px solid #3F3F46',
          borderRadius: '8px',
          color: '#F4F4F5',
          fontSize: '12px',
        },
      };
    }
    return {
      grid: '#1E293B',
      tick: '#94A3B8',
      tooltip: TOOLTIP_STYLE,
    };
  }, [theme]);

  const openFilteredInventory = (partial: Partial<InventoryFilters>) => {
    applyQuickFilter(partial);
    navigate('/inventario');
  };

  const primaryStatusCards: {
    status: PrimaryStatus;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
    textColor: string;
    borderHover: string;
  }[] = useMemo(
    () => [
      {
        status: 'ASIGNADO',
        label: t.dashboard.assigned,
        count: stats.assigned,
        icon: UserCheck,
        textColor: 'text-blue-400',
        borderHover: 'hover:border-blue-400',
      },
      {
        status: 'DISPONIBLE',
        label: t.dashboard.available,
        count: stats.available,
        icon: PackageCheck,
        textColor: 'text-emerald-400',
        borderHover: 'hover:border-emerald-400',
      },
      {
        status: 'MANTENIMIENTO_INTERIOR',
        label: t.dashboard.maintenance,
        count: stats.maintenance,
        icon: Wrench,
        textColor: 'text-amber-400',
        borderHover: 'hover:border-amber-400',
      },
    ],
    [stats.assigned, stats.available, stats.maintenance, t.dashboard]
  );

  const independentIndicators: {
    key: SubcategoryKey;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
  }[] = useMemo(
    () => [
      {
        key: 'LOANED',
        label: t.dashboard.loaned,
        count: stats.loaned,
        icon: ArrowLeftRight,
        color: 'text-sky-400',
      },
      {
        key: 'WARRANTY',
        label: t.dashboard.warranty,
        count: stats.warranty,
        icon: ShieldCheck,
        color: 'text-indigo-400',
      },
      {
        key: 'LOST',
        label: t.dashboard.lost,
        count: stats.lost,
        icon: AlertOctagon,
        color: 'text-rose-400',
      },
      {
        key: 'TELEWORK',
        label: t.dashboard.telework,
        count: stats.telework,
        icon: Home,
        color: 'text-teal-400',
      },
    ],
    [stats.loaned, stats.warranty, stats.lost, stats.telework, t.dashboard]
  );

  const barChartData: ChartBarEntry[] = useMemo(
    () => [
      {
        id: 'bar-assigned',
        name: t.dashboard.assigned,
        count: stats.assigned,
        category: 'ESTADO PRINCIPAL',
        color: '#3B82F6',
        filter: { statusFilter: 'ASIGNADO' },
      },
      {
        id: 'bar-available',
        name: t.dashboard.availablePlural,
        count: stats.available,
        category: 'ESTADO PRINCIPAL',
        color: '#10B981',
        filter: { statusFilter: 'DISPONIBLE' },
      },
      {
        id: 'bar-maintenance',
        name: t.dashboard.maintenanceShort,
        count: stats.maintenance,
        category: 'ESTADO PRINCIPAL',
        color: '#F59E0B',
        filter: { statusFilter: 'MANTENIMIENTO_INTERIOR' },
      },
      {
        id: 'bar-loaned',
        name: t.dashboard.loaned,
        count: stats.loaned,
        category: 'INDICADOR INDEPENDIENTE',
        color: '#0EA5E9',
        filter: { subcategoryFilter: 'LOANED' },
      },
      {
        id: 'bar-warranty',
        name: t.dashboard.warranty,
        count: stats.warranty,
        category: 'INDICADOR INDEPENDIENTE',
        color: '#6366F1',
        filter: { subcategoryFilter: 'WARRANTY' },
      },
      {
        id: 'bar-lost',
        name: t.dashboard.lostShort,
        count: stats.lost,
        category: 'INDICADOR INDEPENDIENTE',
        color: '#F43F5E',
        filter: { subcategoryFilter: 'LOST' },
      },
      {
        id: 'bar-telework',
        name: t.dashboard.telework,
        count: stats.telework,
        category: 'INDICADOR INDEPENDIENTE',
        color: '#14B8A6',
        filter: { subcategoryFilter: 'TELEWORK' },
      },
    ],
    [
      stats.assigned,
      stats.available,
      stats.maintenance,
      stats.loaned,
      stats.warranty,
      stats.lost,
      stats.telework,
      t.dashboard,
    ]
  );

  const brandSlices: BrandSlice[] = useMemo(
    () =>
      stats.byBrand.map((b, idx) => ({
        name: b.name,
        count: b.count,
        percent: stats.total > 0 ? Number(((b.count / stats.total) * 100).toFixed(1)) : 0,
        color: BRAND_COLORS[idx % BRAND_COLORS.length],
      })),
    [stats.byBrand, stats.total]
  );

  const modelSlices: ModelSlice[] = useMemo(
    () =>
      stats.byModel.map((m, idx) => {
        const displayName = m.isUnspecified
          ? `${m.brand} — ${t.dashboard.unspecifiedModel}`
          : m.name;
        return {
          key: `${m.brand}::${m.isUnspecified ? '__unspecified__' : m.modelPart}`,
          name: displayName,
          brand: m.brand,
          modelPart: m.modelPart,
          isUnspecified: Boolean(m.isUnspecified),
          count: m.count,
          percent: stats.total > 0 ? Number(((m.count / stats.total) * 100).toFixed(1)) : 0,
          color: BRAND_COLORS[idx % BRAND_COLORS.length],
        };
      }),
    [stats.byModel, stats.total, t.dashboard.unspecifiedModel]
  );

  const openModelFilter = (slice: ModelSlice) => {
    openFilteredInventory({
      brandQuery: slice.brand,
      modelQuery: slice.isUnspecified ? '__UNSPECIFIED_MODEL__' : slice.modelPart,
    });
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-xl bg-[#111C33] border border-[#334155] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-[#111C33] border border-[#334155] animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 rounded-xl bg-[#111C33] border border-[#334155] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Home className="w-5 h-5 text-[#3B82F6] shrink-0" />
          <h1 className="text-xl font-bold text-[#F1F5F9] tracking-tight">{t.dashboard.homeTitle}</h1>
        </div>
        {activeAssets.length === 0 && hasRole(['SUPER_ADMIN', 'IT']) && (
          <button
            type="button"
            onClick={() => navigate('/importacion')}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium bg-[#162442] hover:bg-[#1e3157] text-[#F1F5F9] border border-[#334155] rounded-lg transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {t.dashboard.importCsv}
          </button>
        )}
      </div>

      {/* 1. WIDGET PRINCIPAL: INVENTARIO PRINCIPAL */}
      <section>
        <button
          type="button"
          onClick={() => openFilteredInventory({ statusFilter: 'TODOS' })}
          className="w-full text-left rounded-xl bg-[#111C33] border border-[#334155] hover:border-[#3B82F6] transition-colors p-5 flex items-center justify-between gap-4 group"
        >
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#94A3B8]">
              {t.dashboard.mainInventory}
            </div>
            <div className="mt-1.5 flex items-baseline gap-3">
              <span className="text-4xl font-bold text-[#F1F5F9] font-mono tabular-nums">
                {stats.total}
              </span>
              <span className="text-xs text-[#94A3B8]">
                {t.dashboard.registeredActiveAssets}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-medium text-[#3B82F6] group-hover:text-[#60A5FA]">
              {t.dashboard.viewInventory}
            </span>
            <div className="w-11 h-11 rounded-lg bg-[#0B1324] border border-[#334155] flex items-center justify-center">
              <Laptop className="w-5 h-5 text-[#3B82F6]" />
            </div>
          </div>
        </button>
      </section>

      {/* 2. TRES SUBWIDGETS DE ESTADOS PRINCIPALES */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {primaryStatusCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.status}
              type="button"
              onClick={() => openFilteredInventory({ statusFilter: card.status })}
              className={`text-left rounded-xl bg-[#111C33] border border-[#334155] ${card.borderHover} transition-colors p-4 flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#94A3B8]">
                <span>{card.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${card.textColor}`} />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <span className={`text-3xl font-bold font-mono tabular-nums ${card.textColor}`}>
                  {card.count}
                </span>
                <span className="text-xs text-[#94A3B8] font-mono tabular-nums">
                  {formatPercent(card.count, stats.total)}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* 3. INDICADORES INDEPENDIENTES */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-wider text-[#94A3B8]">
            {t.dashboard.independentIndicators}
          </h2>
          <span className="text-[11px] text-[#64748B]">
            {t.dashboard.nonExclusiveShort}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {independentIndicators.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => openFilteredInventory({ subcategoryFilter: item.key })}
                className="text-left rounded-xl bg-[#0B1324] border border-[#334155] hover:border-[#3B82F6] transition-colors p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#94A3B8] truncate">
                    {item.label}
                  </div>
                  <div className={`mt-1 text-2xl font-bold font-mono tabular-nums ${item.color}`}>
                    {item.count}
                  </div>
                </div>
                <Icon className={`w-5 h-5 shrink-0 ${item.color}`} />
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. PRIMER DIAGRAMA: GRÁFICA DE BARRAS */}
      <section className="rounded-xl bg-[#111C33] border border-[#334155] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              {t.dashboard.barChartTitle}
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {t.dashboard.barChartSubtitle}
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#3B82F6]" />
              {t.dashboard.legendPrimary}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0EA5E9]" />
              {t.dashboard.legendIndependent}
            </span>
          </div>
        </div>

        <div className="h-[290px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={barChartData}
              margin={{ top: 10, right: 16, left: -10, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} />
              <XAxis
                dataKey="name"
                tick={{ fill: chartColors.tick, fontSize: 11 }}
                interval={0}
                angle={-12}
                textAnchor="end"
                height={48}
              />
              <YAxis allowDecimals={false} tick={{ fill: chartColors.tick, fontSize: 11 }} />
              <Tooltip
                contentStyle={chartColors.tooltip}
                itemStyle={{ color: chartColors.tooltip.color }}
                labelStyle={{ color: chartColors.tooltip.color, fontWeight: 600 }}
                formatter={(value, _name, item) => {
                  const entry = item?.payload as ChartBarEntry | undefined;
                  return [
                    `${value ?? 0} ${t.common.units}`,
                    entry?.category === 'ESTADO PRINCIPAL'
                      ? t.dashboard.categoryPrimary
                      : t.dashboard.categoryIndependent,
                  ];
                }}
              />
              <Bar
                dataKey="count"
                radius={[5, 5, 0, 0]}
                className="cursor-pointer"
                onClick={(data) => {
                  const payload = data?.payload as ChartBarEntry | undefined;
                  if (payload?.filter) {
                    openFilteredInventory(payload.filter);
                  }
                }}
              >
                {barChartData.map((entry) => (
                  <Cell key={entry.id} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 5. SEGUNDO DIAGRAMA: GRÁFICA CIRCULAR POR MODELO COMPLETO */}
      <section className="rounded-xl bg-[#111C33] border border-[#334155] p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F1F5F9]">
            {t.dashboard.modelChartTitle}
          </h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            {t.dashboard.modelChartSubtitle}
          </p>
        </div>

        {modelSlices.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#334155] rounded-lg">
            {t.dashboard.noModels}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
            <div className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={modelSlices}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={105}
                    paddingAngle={1.5}
                    label={({
                      cx,
                      cy,
                      midAngle,
                      outerRadius,
                      percent,
                      index,
                    }) => {
                      const slice = modelSlices[index ?? 0];
                      const pct = slice ? slice.percent : Math.round((percent ?? 0) * 100);
                      if (!slice || pct < 7) return null;
                      const rad = Math.PI / 180;
                      const radius = Number(outerRadius ?? 100) + 18;
                      const x = Number(cx ?? 0) + radius * Math.cos(-(midAngle ?? 0) * rad);
                      const y = Number(cy ?? 0) + radius * Math.sin(-(midAngle ?? 0) * rad);
                      return (
                        <text
                          x={x}
                          y={y}
                          fill={chartColors.tick}
                          textAnchor={x > Number(cx ?? 0) ? 'start' : 'end'}
                          dominantBaseline="central"
                          fontSize={11}
                          fontWeight={600}
                        >
                          {`${slice.count} (${pct}%)`}
                        </text>
                      );
                    }}
                    labelLine={{ stroke: chartColors.tick, strokeWidth: 1, strokeOpacity: 0.55 }}
                    className="cursor-pointer"
                    onClick={(_data, idx) => {
                      const slice = modelSlices[idx];
                      if (slice) openModelFilter(slice);
                    }}
                  >
                    {modelSlices.map((slice) => (
                      <Cell key={slice.key} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={chartColors.tooltip}
                    itemStyle={{ color: chartColors.tooltip.color }}
                    labelStyle={{ color: chartColors.tooltip.color, fontWeight: 600 }}
                    formatter={(value, name, item) => {
                      const slice = item?.payload as ModelSlice | undefined;
                      return [
                        `${value ?? 0} ${t.common.units} (${slice?.percent ?? 0}%)`,
                        String(name ?? ''),
                      ];
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
              {modelSlices.map((slice) => (
                <button
                  key={slice.key}
                  type="button"
                  onClick={() => openModelFilter(slice)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0B1324] hover:bg-[#162442] border border-[#334155]/70 hover:border-[#3B82F6] transition-colors text-xs text-left"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span className="text-[#F1F5F9] font-medium truncate" title={slice.name}>
                      {slice.name}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums shrink-0 text-[#CBD5E1]">
                    <strong className="text-[#F1F5F9]">{slice.count}</strong>{' '}
                    <span className="text-[#94A3B8]">({slice.percent}%)</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 6. DISTRIBUCIÓN POR MARCA (SEPARADA, NORMALIZADA) */}
      <section className="rounded-xl bg-[#111C33] border border-[#334155] p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F1F5F9]">
            {t.dashboard.brandChartTitle}
          </h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            {t.dashboard.brandChartSubtitle}
          </p>
        </div>

        {brandSlices.length === 0 ? (
          <div className="h-[120px] flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#334155] rounded-lg">
            {t.dashboard.noBrands}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {brandSlices.map((slice) => (
              <button
                key={slice.name}
                type="button"
                onClick={() => openFilteredInventory({ brandQuery: slice.name })}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#0B1324] hover:bg-[#162442] border border-[#334155]/70 hover:border-[#3B82F6] transition-colors text-xs text-left"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="text-[#F1F5F9] font-semibold truncate">
                    {slice.name}
                  </span>
                </span>
                <span className="font-mono tabular-nums shrink-0 text-[#CBD5E1]">
                  <strong className="text-[#F1F5F9]">{slice.count}</strong>{' '}
                  <span className="text-[#94A3B8]">({slice.percent}%)</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
