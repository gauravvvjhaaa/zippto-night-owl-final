import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronLeft, ChevronRight, Clock, Info, Moon, TrendingUp, Wallet, X } from 'lucide-react';
import {
  CostSheet,
  DashboardFilters,
  HourlyCityRow,
  StoreDimension,
} from '../types/analytics';
import { computeHourlyEconomics } from '../data/hourlyMetrics';
import {
  countPostLaunchNights,
  getNightStoreCountMap,
} from '../data/dailyStoreMetrics';
import {
  formatCount,
  formatINR,
  formatINRCompact,
  formatPct,
} from '../utils/format';
import { KpiCard } from '../components/KpiCard';
import { ChartCard } from '../components/ChartCard';
import { ChartTooltip } from '../components/ChartTooltip';

interface HourlyEconomicsProps {
  filteredHourlyRows: HourlyCityRow[];
  filters: DashboardFilters;
  stores: StoreDimension[];
  costSheet: CostSheet;
  selectedStoreInfo: StoreDimension | null;
  onResetFilters: () => void;
  onClearStore: () => void;
  onClearExperiment: () => void;
  onResetDate: () => void;
  reducedMotion: boolean;
}

export function HourlyEconomics({
  filteredHourlyRows,
  filters,
  stores,
  costSheet,
  selectedStoreInfo,
  onResetFilters,
  onClearStore,
  onClearExperiment,
  onResetDate,
  reducedMotion,
}: HourlyEconomicsProps) {
  const [selectedHour, setSelectedHour] = useState<number | null>(null);

  const activeDaypart = filters.daypart ?? 'all';
  const activeExperiment = filters.experimentGroup ?? 'all';
  const isDayOnly = activeDaypart === 'day';
  const hasGrainPause = Boolean(filters.storeId) || activeExperiment !== 'all';

  const hourlyRows = useMemo(
    () => computeHourlyEconomics(filteredHourlyRows),
    [filteredHourlyRows]
  );

  const chartRows24 = useMemo(
    () =>
      hourlyRows.map((r) => {
        const excludedByDaypart =
          (activeDaypart === 'night' && !r.isNight) || (activeDaypart === 'day' && r.isNight);
        const status: 'reported' | 'unavailable' | 'filtered_out' = excludedByDaypart
          ? 'filtered_out'
          : r.hasSourceRows
          ? 'reported'
          : 'unavailable';
        return {
          ...r,
          excludedByDaypart,
          status,
          ordersPlot: excludedByDaypart ? null : r.ordersDisplay,
          variableCmTotalPlot: excludedByDaypart ? null : r.variableCmTotalDisplay,
          variableCmPerOrderPlot: excludedByDaypart ? null : r.variableCmPerOrder,
          onTimePctPlot: excludedByDaypart ? null : r.onTimePct,
        };
      }),
    [hourlyRows, activeDaypart]
  );

  const visibleHourlyRows = useMemo(
    () => chartRows24.filter((r) => !r.excludedByDaypart),
    [chartRows24]
  );

  const unavailableHours = useMemo(
    () => chartRows24.filter((r) => r.status === 'unavailable'),
    [chartRows24]
  );

  const activeSelectedHour = useMemo(() => {
    if (selectedHour === null) return null;
    return chartRows24.find((r) => r.hour === selectedHour) ?? null;
  }, [selectedHour, chartRows24]);

  const selectHourToggle = (hour: number) => {
    setSelectedHour((prev) => (prev === hour ? null : hour));
  };

  const stepHour = (delta: number) => {
    if (chartRows24.length === 0) return;
    if (activeSelectedHour === null) {
      setSelectedHour(chartRows24[0].hour);
      return;
    }
    const idx = chartRows24.findIndex((r) => r.hour === activeSelectedHour.hour);
    const nextIdx = (idx + delta + chartRows24.length) % chartRows24.length;
    setSelectedHour(chartRows24[nextIdx].hour);
  };

  const summary = useMemo(() => {
    const nightRows = hourlyRows.filter((r) => r.isNight);
    const nightOrders = nightRows.reduce((s, r) => s + r.orders, 0);
    const nightVariableCm = nightRows.reduce((s, r) => s + r.variableCmTotal, 0);
    const nightVariableCmPerOrder =
      nightOrders > 0 ? nightVariableCm / nightOrders : null;

    const totalOrders = hourlyRows.reduce((s, r) => s + r.orders, 0);
    const totalGmv = hourlyRows.reduce((s, r) => s + r.gmv, 0);
    const totalRefunds = hourlyRows.reduce((s, r) => s + r.refunds, 0);
    const totalNetRevenue = hourlyRows.reduce((s, r) => s + r.netRevenue, 0);
    const totalRiderCost = hourlyRows.reduce((s, r) => s + r.riderCost, 0);
    const totalPackaging = hourlyRows.reduce((s, r) => s + r.packaging, 0);
    const totalVariableCm = hourlyRows.reduce((s, r) => s + r.variableCmTotal, 0);
    const totalOnTime = hourlyRows.reduce((s, r) => s + r.onTimeCount, 0);

    const nights = countPostLaunchNights(filters.startDate, filters.endDate);
    const nightStoreMap = getNightStoreCountMap(stores);
    const activeNightStores = filters.cities.reduce(
      (s, city) => s + (nightStoreMap[city] ?? 0),
      0
    );
    const storeNights = isDayOnly ? 0 : nights * activeNightStores;
    const fixedNightCost =
      storeNights * costSheet.night_store_cost_per_store_per_night_inr;
    const netNightCm = nightVariableCm - fixedNightCost;

    const populated = visibleHourlyRows.filter((r) => r.orders > 0);
    const peakHour =
      populated.length > 0
        ? populated.reduce((best, cur) => (cur.orders > best.orders ? cur : best))
        : null;
    const bestMarginHour =
      populated.length > 0
        ? populated.reduce((best, cur) =>
            (cur.variableCmPerOrder ?? -Infinity) >
            (best.variableCmPerOrder ?? -Infinity)
              ? cur
              : best
          )
        : null;

    return {
      nightOrders,
      nightVariableCm,
      nightVariableCmPerOrder,
      totalOrders,
      totalGmv,
      totalRefunds,
      totalNetRevenue,
      totalRiderCost,
      totalPackaging,
      totalVariableCm,
      totalOnTime,
      totalAov: totalOrders > 0 ? totalGmv / totalOrders : null,
      totalVarCmPerOrder: totalOrders > 0 ? totalVariableCm / totalOrders : null,
      totalOnTimePct: totalOrders > 0 ? (100 * totalOnTime) / totalOrders : null,
      totalRefundPct: totalGmv > 0 ? (100 * totalRefunds) / totalGmv : null,
      nights,
      activeNightStores,
      storeNights,
      fixedNightCost,
      netNightCm,
      peakHour,
      bestMarginHour,
    };
  }, [hourlyRows, visibleHourlyRows, filters.startDate, filters.endDate, filters.cities, stores, costSheet, isDayOnly]);

  const hasAnyOrders = summary.totalOrders > 0;

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Honest city-level grain context banner when drilled from store or experiment arm */}
      {hasGrainPause && (
        <div
          role="note"
          className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#7E223B]/20 px-4 py-3 text-[12.5px] text-[#4A3438]"
        >
          <p className="flex items-start gap-2 leading-snug">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#7E223B]" aria-hidden="true" />
            <span>
              <strong>Showing city-level hourly data:</strong>{' '}
              <code>hourly_city.csv</code> aggregates at <code>date × city × hour</code> grain and has no{' '}
              <code>store_id</code> or <code>experiment_group</code> column.
              {selectedStoreInfo ? ` Displaying ${selectedStoreInfo.city} city hours while ${selectedStoreInfo.store_id} remains selected elsewhere.` : ''}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {filters.storeId && (
              <button
                type="button"
                onClick={onClearStore}
                className="btn-press rounded-lg border border-[#44222A]/12 bg-white/75 px-2.5 py-1 text-[11.5px] font-medium text-[#241418] hover:bg-white"
              >
                Clear store ({filters.storeId})
              </button>
            )}
            {activeExperiment !== 'all' && (
              <button
                type="button"
                onClick={onClearExperiment}
                className="btn-press rounded-lg border border-[#44222A]/12 bg-white/75 px-2.5 py-1 text-[11.5px] font-medium text-[#241418] hover:bg-white"
              >
                Show all arms
              </button>
            )}
            {filters.datePreset === 'custom' && filters.startDate === filters.endDate && (
              <button
                type="button"
                onClick={onResetDate}
                className="btn-press rounded-lg border border-[#44222A]/12 bg-white/75 px-2.5 py-1 text-[11.5px] font-medium text-[#241418] hover:bg-white"
              >
                Back to Since Launch
              </button>
            )}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          hero
          staggerIndex={0}
          label="00:00–04:00 Variable CM"
          value={isDayOnly ? 'N/A' : formatINR(summary.nightVariableCm, 0)}
          accentNote={isDayOnly ? 'Day-only filter' : 'Before fixed cost'}
          accentTone={isDayOnly ? 'neutral' : summary.nightVariableCm >= 0 ? 'positive' : 'negative'}
          sublabel={isDayOnly ? 'Hidden by daypart' : `${formatCount(summary.nightOrders)} night orders`}
          icon={<Moon className="h-4 w-4" />}
          footer={
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span>Fixed overhead (separate): {formatINR(summary.fixedNightCost, 0)}</span>
              <span className="font-mono-num font-medium text-white">
                Net: {formatINR(summary.netNightCm, 0)}
              </span>
            </div>
          }
        />

        <KpiCard
          staggerIndex={1}
          label="Night Variable CM / Order"
          value={
            !isDayOnly && summary.nightVariableCmPerOrder !== null
              ? formatINR(summary.nightVariableCmPerOrder, 2)
              : 'N/A'
          }
          accentNote="00:00–04:00 IST (04:00 excluded)"
          accentTone={
            isDayOnly || summary.nightVariableCmPerOrder === null
              ? 'neutral'
              : summary.nightVariableCmPerOrder >= 0
              ? 'positive'
              : 'negative'
          }
          sublabel={
            isDayOnly
              ? 'Switch to Night or All hours'
              : summary.nightOrders > 0
              ? 'Excludes unallocated store cost'
              : 'Zero confirmed night orders'
          }
          icon={<Wallet className="h-4 w-4" />}
          footer={
            <span>
              Selected window avg var CM:{' '}
              <span className="font-mono-num font-medium text-[#211216]">
                {summary.totalVarCmPerOrder !== null
                  ? `${formatINR(summary.totalVarCmPerOrder, 2)} / order`
                  : 'N/A'}
              </span>
            </span>
          }
        />

        <KpiCard
          staggerIndex={2}
          label="Peak Volume Hour"
          value={summary.peakHour ? `${summary.peakHour.label}` : 'N/A'}
          accentNote={
            summary.peakHour
              ? `${formatCount(summary.peakHour.orders)} orders`
              : undefined
          }
          sublabel="IST order timestamp"
          icon={<Clock className="h-4 w-4" />}
          footer={
            <span>
              Peak hour AOV:{' '}
              <span className="font-mono-num font-medium text-[#211216]">
                {summary.peakHour && summary.peakHour.aov !== null
                  ? formatINR(summary.peakHour.aov, 2)
                  : 'N/A'}
              </span>
            </span>
          }
        />

        <KpiCard
          staggerIndex={3}
          label="Top Variable CM / Order Hour"
          value={
            summary.bestMarginHour && summary.bestMarginHour.variableCmPerOrder !== null
              ? formatINR(summary.bestMarginHour.variableCmPerOrder, 2)
              : 'N/A'
          }
          accentNote={summary.bestMarginHour ? summary.bestMarginHour.label : undefined}
          accentTone={
            summary.bestMarginHour &&
            summary.bestMarginHour.variableCmPerOrder !== null &&
            summary.bestMarginHour.variableCmPerOrder >= 0
              ? 'positive'
              : 'neutral'
          }
          sublabel={
            summary.bestMarginHour
              ? `${formatCount(summary.bestMarginHour.orders)} orders`
              : 'No orders in range'
          }
          icon={<TrendingUp className="h-4 w-4" />}
          footer={
            <span>
              Filtered delivered orders:{' '}
              <span className="font-mono-num font-medium text-[#211216]">
                {formatCount(summary.totalOrders)}
              </span>
            </span>
          }
        />
      </div>

      {/* Strict Night Overhead Separation Reconciliation Strip */}
      <section
        aria-label="Night fixed cost separation"
        className="glass-panel rounded-[22px] p-5 lg:p-6"
      >
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="max-w-lg">
            <h2 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-[#211216]">
              00:00–04:00 IST (04:00 excluded) Fixed Store Cost Is Kept Strictly Separate
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#664D52]">
              Hourly figures below show <strong>variable contribution only</strong> (net revenue minus rider cost and ₹7 packaging) from actual <span className="font-mono-num">date × city × hour</span> aggregates. The ₹2,300/store-night fixed overhead applies to the entire 4-hour night window and is never artificially split across individual hours.
            </p>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#44222A]/[0.09] sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:min-w-[480px] xl:shrink-0">
            <div className="pb-3 sm:pb-0 sm:pr-5">
              <p className="text-[11px] font-medium text-[#755C61]">00–04 Variable CM</p>
              <p className="mt-1 font-display font-mono-num text-[18px] font-semibold text-[#245C42]">
                {formatINR(summary.nightVariableCm, 0)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#755C61] tabular-nums">
                {formatCount(summary.nightOrders)} orders
              </p>
            </div>

            <div className="py-3 sm:px-5 sm:py-0">
              <p className="text-[11px] font-medium text-[#755C61]">
                − Fixed Overhead (Unallocated)
              </p>
              <p className="mt-1 font-display font-mono-num text-[18px] font-semibold text-[#8C1D38]">
                −{formatINR(summary.fixedNightCost, 0)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#755C61] tabular-nums">
                {isDayOnly
                  ? 'Day-only active'
                  : `${summary.activeNightStores} stores × ${summary.nights} nights`}
              </p>
            </div>

            <div className="pt-3 sm:pl-5 sm:pt-0">
              <p className="text-[11px] font-medium text-[#755C61]">= Net Night Contribution</p>
              <p
                className={`mt-1 font-display font-mono-num text-[18px] font-semibold ${
                  summary.netNightCm < 0 ? 'text-[#8C1D38]' : 'text-[#245C42]'
                }`}
              >
                {formatINR(summary.netNightCm, 0)}
              </p>
              <p className="mt-0.5 text-[11px] text-[#664D52] tabular-nums">
                {summary.nightOrders > 0
                  ? `${formatINR(summary.netNightCm / summary.nightOrders, 2)} / night order`
                  : 'N/A per order'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Hour Detail Inspector */}
      {activeSelectedHour && (
        <section
          aria-label={`Detailed economics for ${activeSelectedHour.label} IST`}
          className="glass-panel rounded-[22px] border border-[#7E223B]/25 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7E223B]">
                Hour Detail Inspector · IST
              </p>
              <h2 className="mt-0.5 font-display text-[19px] font-bold text-[#211216]">
                <span className="font-mono-num">{activeSelectedHour.label}</span>–
                <span className="font-mono-num">
                  {String((activeSelectedHour.hour + 1) % 24).padStart(2, '0')}:00
                </span>{' '}
                <span className="text-[13px] font-medium text-[#664D52]">
                  · {activeSelectedHour.isNight ? 'Night window (15m SLA)' : 'Day window (10m SLA)'}
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepHour(-1)}
                className="btn-press inline-flex h-8 items-center gap-1 rounded-lg border border-[#44222A]/12 bg-white/75 px-2.5 text-[11.5px] font-medium text-[#241418] hover:bg-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => stepHour(1)}
                className="btn-press inline-flex h-8 items-center gap-1 rounded-lg border border-[#44222A]/12 bg-white/75 px-2.5 text-[11.5px] font-medium text-[#241418] hover:bg-white"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedHour(null)}
                className="btn-press inline-flex h-8 items-center gap-1 rounded-lg border border-[#7E223B]/20 bg-white/75 px-2.5 text-[11.5px] font-medium text-[#7E223B] hover:bg-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[#44222A]/10 pt-4 sm:grid-cols-4 lg:grid-cols-8">
            <div>
              <dt className="text-[11px] text-[#755C61]">Orders</dt>
              <dd className="font-mono-num text-[15px] font-semibold text-[#211216]">
                {activeSelectedHour.status === 'reported'
                  ? formatCount(activeSelectedHour.orders)
                  : activeSelectedHour.status === 'filtered_out'
                  ? 'Filtered out'
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#755C61]">AOV</dt>
              <dd className="font-mono-num text-[15px] font-semibold text-[#211216]">
                {activeSelectedHour.aov !== null
                  ? formatINR(activeSelectedHour.aov, 2)
                  : activeSelectedHour.status === 'reported'
                  ? 'N/A'
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#755C61]">Net Revenue</dt>
              <dd className="font-mono-num text-[15px] font-semibold text-[#211216]">
                {activeSelectedHour.netRevenueDisplay !== null && !activeSelectedHour.excludedByDaypart
                  ? formatINR(activeSelectedHour.netRevenueDisplay, 0)
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#755C61]">Rider Cost</dt>
              <dd className="font-mono-num text-[15px] font-semibold text-[#211216]">
                {activeSelectedHour.riderCostDisplay !== null && !activeSelectedHour.excludedByDaypart
                  ? formatINR(activeSelectedHour.riderCostDisplay, 0)
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#755C61]">Packaging</dt>
              <dd className="font-mono-num text-[15px] font-semibold text-[#211216]">
                {activeSelectedHour.packagingDisplay !== null && !activeSelectedHour.excludedByDaypart
                  ? formatINR(activeSelectedHour.packagingDisplay, 0)
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#755C61]">Var CM / order</dt>
              <dd
                className={`font-mono-num text-[15px] font-semibold ${
                  activeSelectedHour.variableCmPerOrder === null || activeSelectedHour.excludedByDaypart
                    ? 'text-[#7A6166]'
                    : activeSelectedHour.variableCmPerOrder < 0
                    ? 'text-[#8C1D38]'
                    : 'text-[#245C42]'
                }`}
              >
                {activeSelectedHour.variableCmPerOrder !== null && !activeSelectedHour.excludedByDaypart
                  ? formatINR(activeSelectedHour.variableCmPerOrder, 2)
                  : activeSelectedHour.status === 'reported'
                  ? 'N/A'
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#755C61]">On-time %</dt>
              <dd className="font-mono-num text-[15px] font-semibold text-[#211216]">
                {activeSelectedHour.onTimePct !== null && !activeSelectedHour.excludedByDaypart
                  ? formatPct(activeSelectedHour.onTimePct, 2)
                  : activeSelectedHour.status === 'reported'
                  ? 'N/A'
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#755C61]">Refund %</dt>
              <dd className="font-mono-num text-[15px] font-semibold text-[#211216]">
                {activeSelectedHour.refundRatePct !== null && !activeSelectedHour.excludedByDaypart
                  ? formatPct(activeSelectedHour.refundRatePct, 2)
                  : activeSelectedHour.status === 'reported'
                  ? 'N/A'
                  : 'Unavailable'}
              </dd>
            </div>
          </dl>
          {activeSelectedHour.status === 'unavailable' && (
            <p className="mt-3 rounded-lg border border-dashed border-[#44222A]/20 bg-white/60 px-3 py-2 text-[12px] text-[#634A4F]">
              No source rows exist for <strong>{activeSelectedHour.label} IST</strong> in{' '}
              <code>hourly_city.csv</code> for the active selection — displayed as{' '}
              <strong>Unavailable</strong> rather than zero.
            </p>
          )}
        </section>
      )}

      {/* Primary Hourly Composed Chart — always represents all 24 IST hours */}
      <ChartCard
        title="Hourly Orders & Variable Contribution per Order (24h IST)"
        subtitle="All 24 IST hours shown explicitly. Missing source rows remain blank (Unavailable) — zero is shown only when source confirms 0."
        summary={`Hourly IST volume and variable contribution chart across all 24 hours totaling ${formatCount(
          summary.totalOrders
        )} orders. ${unavailableHours.length} hour(s) have no source row in hourly_city.csv (${unavailableHours
          .map((h) => h.label)
          .join(', ') || 'none'}). Peak volume hour is ${
          summary.peakHour ? `${summary.peakHour.label} (${formatCount(summary.peakHour.orders)} orders)` : 'N/A'
        }. Night window 00:00–04:00 IST (04:00 excluded) variable CM is ${formatINR(
          summary.nightVariableCm,
          0
        )}, separate from ${formatINR(summary.fixedNightCost, 0)} fixed overhead.`}
        isEmpty={!hasAnyOrders}
        emptyTitle="No hourly orders in selection"
        emptyActionLabel="Reset to Since Launch"
        onEmptyAction={onResetFilters}
        footnote={`Night = 00:00–04:00 IST (04:00 excluded). Missing source hours are omitted from bars/lines rather than coerced to 0. ${
          unavailableHours.length > 0
            ? `Unavailable in active source rows: ${unavailableHours.map((h) => h.label).join(', ')}.`
            : 'All hours reported.'
        } Source: hourly_city.csv.`}
      >
        <div className="h-[328px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartRows24}
              margin={{ top: 26, right: 16, left: 4, bottom: 4 }}
              onClick={(state) => {
                const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                const row = idx >= 0 ? chartRows24[idx] : undefined;
                if (row) selectHourToggle(row.hour);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(68,34,42,0.09)" vertical={false} />
              <XAxis
                dataKey="label"
                interval={0}
                tickFormatter={(v: string) => v.slice(0, 2)}
                tick={{ fill: '#6E555B', fontSize: 10.5 }}
                tickLine={false}
                axisLine={{ stroke: 'rgba(68,34,42,0.14)' }}
              />
              <YAxis
                yAxisId="orders"
                tick={{ fill: '#6E555B', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                tickFormatter={(v) => formatCount(Number(v))}
              />
              <YAxis
                yAxisId="cm"
                orientation="right"
                tick={{ fill: '#241418', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) =>
                  Number(v) < 0 ? `−₹${Math.abs(Number(v))}` : `₹${v}`
                }
              />
              <ReferenceLine
                yAxisId="orders"
                x="04:00"
                stroke="#7E223B"
                strokeDasharray="4 4"
                strokeOpacity={0.62}
                label={{
                  value: '04:00 excluded from night',
                  position: 'top',
                  fill: '#7E223B',
                  fontSize: 10.5,
                  fontWeight: 600,
                }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(126, 34, 59, 0.06)' }}
                content={({ active, payload, label }) => {
                  const row = payload?.[0]?.payload as (typeof chartRows24)[number] | undefined;
                  if (active && row && row.status !== 'reported') {
                    return (
                      <div className="rounded-xl border border-[#44222A]/12 bg-[#FCF8F4]/98 px-3.5 py-2.5 text-[12px] shadow-lg">
                        <p className="font-mono-num font-semibold text-[#211216]">
                          {String(label)} IST · {row.isNight ? 'Night (00:00–04:00, 04:00 excl.)' : 'Day (04:00–24:00)'}
                        </p>
                        <p className="mt-1 text-[#634A4F]">
                          {row.status === 'filtered_out'
                            ? 'Excluded by active daypart filter'
                            : 'Unavailable — no source row in hourly_city.csv (not confirmed 0)'}
                        </p>
                      </div>
                    );
                  }
                  return (
                    <ChartTooltip
                      active={active}
                      payload={
                        payload
                          ? [...payload].map((item) => ({
                              name: item.name !== undefined ? String(item.name) : undefined,
                              value: item.value as number | string | undefined,
                              color: item.color,
                              payload: item.payload as Record<string, unknown> | undefined,
                            }))
                          : undefined
                      }
                      label={label !== undefined ? String(label) : undefined}
                      labelFormatter={(lbl, pl) => {
                        const r = pl?.[0]?.payload as { isNight?: boolean } | undefined;
                        return `${lbl} IST · ${r?.isNight ? 'Night (15m SLA)' : 'Day (10m SLA)'}`;
                      }}
                      valueFormatter={(val, name) =>
                        name.includes('CM') ? formatINR(val, 2) : `${formatCount(val)} orders`
                      }
                      footerFormatter={(pl) => {
                        const r = pl[0]?.payload as { aov?: number | null } | undefined;
                        return r?.aov != null ? `AOV: ${formatINR(r.aov, 2)}` : null;
                      }}
                      definition="Variable CM/order = (22% of net merchandise + delivery fees − rider payout − ₹7 packaging) ÷ orders. Excludes fixed store cost."
                      hint="Click hour to open detail inspector"
                    />
                  );
                }}
              />
              <Bar
                yAxisId="orders"
                dataKey="ordersPlot"
                name="Orders"
                radius={[6, 6, 0, 0]}
                maxBarSize={26}
                className="cursor-pointer"
                isAnimationActive={!reducedMotion}
                animationDuration={420}
                animationEasing="ease-out"
              >
                {chartRows24.map((row) => (
                  <Cell
                    key={`orders-${row.hour}`}
                    fill={row.isNight ? '#7E223B' : '#C88A56'}
                    fillOpacity={
                      activeSelectedHour && activeSelectedHour.hour !== row.hour
                        ? 0.28
                        : row.isNight
                        ? 0.94
                        : 0.8
                    }
                  />
                ))}
              </Bar>
              <Line
                yAxisId="cm"
                type="monotone"
                dataKey="variableCmPerOrderPlot"
                name="Variable CM / order"
                stroke="#241B1E"
                strokeWidth={2.2}
                dot={{ r: 2.5, fill: '#241B1E' }}
                activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={!reducedMotion}
                animationDuration={480}
                animationEasing="ease-out"
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        {unavailableHours.length > 0 && (
          <p className="mt-2.5 text-[11.5px] text-[#6B5257]">
            <span className="font-semibold text-[#211216]">Missing source hours (shown blank, not ₹0):</span>{' '}
            <span className="font-mono-num">{unavailableHours.map((h) => h.label).join(', ')}</span> IST
            — <code>hourly_city.csv</code> contains no row for these hours in the active selection.
          </p>
        )}
      </ChartCard>

      {/* Secondary 2-Column Chart Grid — all 24 IST hours shown */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:gap-5 xl:grid-cols-2">
        <ChartCard
          title="Total Variable Contribution by Hour (24h IST)"
          subtitle="Click any hour to inspect. Missing source hours remain blank (Unavailable)."
          summary={`Total variable contribution across filtered IST hours equals ${formatINR(
            summary.totalVariableCm,
            0
          )}, including ${formatINR(summary.nightVariableCm, 0)} during 00:00–04:00 IST (04:00 excluded) before fixed night store overhead.`}
          isEmpty={!hasAnyOrders}
          emptyActionLabel="Reset to Since Launch"
          onEmptyAction={onResetFilters}
          footnote="00:00–04:00 IST (04:00 excluded) total excludes ₹2,300/store-night fixed overhead (reconciled above)."
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartRows24}
                margin={{ top: 10, right: 10, left: 4, bottom: 4 }}
                onClick={(state) => {
                  const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                  const row = idx >= 0 ? chartRows24[idx] : undefined;
                  if (row) selectHourToggle(row.hour);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(68,34,42,0.09)" vertical={false} />
                <XAxis
                  dataKey="label"
                  interval={0}
                  tickFormatter={(v: string) => v.slice(0, 2)}
                  tick={{ fill: '#6E555B', fontSize: 10 }}
                  tickLine={false}
                  axisLine={{ stroke: 'rgba(68,34,42,0.14)' }}
                />
                <YAxis
                  tick={{ fill: '#6E555B', fontSize: 10.5 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                />
                <ReferenceLine y={0} stroke="rgba(68,34,42,0.32)" />
                <Tooltip
                  cursor={{ fill: 'rgba(126, 34, 59, 0.05)' }}
                  content={
                    <ChartTooltip
                      labelFormatter={(lbl) => `${lbl} IST`}
                      valueFormatter={(val) => formatINR(val, 0)}
                      definition="Sum of (Net revenue − Rider cost − Packaging) across all orders placed in this IST hour."
                      hint="Click bar to inspect hour"
                    />
                  }
                />
                <Bar
                  dataKey="variableCmTotalPlot"
                  name="Variable CM (total)"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={420}
                  animationEasing="ease-out"
                >
                  {chartRows24.map((row) => (
                    <Cell
                      key={`vcm-${row.hour}`}
                      fill={
                        row.variableCmTotal < 0
                          ? '#8C1D38'
                          : row.isNight
                          ? '#7E223B'
                          : '#3F6F57'
                      }
                      fillOpacity={
                        activeSelectedHour && activeSelectedHour.hour !== row.hour ? 0.28 : 0.88
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="On-Time Delivery Rate by Hour (24h IST)"
          subtitle="Percentage of orders delivered within SLA (15m night, 10m day)."
          summary={`Hourly on-time delivery percentage averaging ${
            summary.totalOnTimePct !== null ? formatPct(summary.totalOnTimePct, 2) : 'N/A'
          } against 15-minute night and 10-minute day SLAs.`}
          isEmpty={!hasAnyOrders}
          emptyActionLabel="Reset to Since Launch"
          onEmptyAction={onResetFilters}
          footnote="On-time % reflects different promised windows: 15 minutes during 00:00–04:00 IST (04:00 excluded) and 10 minutes during 04:00–24:00 IST."
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartRows24}
                margin={{ top: 10, right: 10, left: 4, bottom: 4 }}
                onClick={(state) => {
                  const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                  const row = idx >= 0 ? chartRows24[idx] : undefined;
                  if (row) selectHourToggle(row.hour);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(68,34,42,0.09)" vertical={false} />
                <XAxis
                  dataKey="label"
                  interval={0}
                  tickFormatter={(v: string) => v.slice(0, 2)}
                  tick={{ fill: '#6E555B', fontSize: 10 }}
                  tickLine={false}
                  axisLine={{ stroke: 'rgba(68,34,42,0.14)' }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fill: '#6E555B', fontSize: 10.5 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(126, 34, 59, 0.05)' }}
                  content={
                    <ChartTooltip
                      labelFormatter={(lbl, pl) => {
                        const row = pl?.[0]?.payload as { isNight?: boolean } | undefined;
                        return `${lbl} IST · ${row?.isNight ? '15-min SLA' : '10-min SLA'}`;
                      }}
                      valueFormatter={(val) => formatPct(val, 2)}
                      definition="Orders delivered within promised SLA ÷ total delivered orders in this hour."
                      hint="Click bar to inspect hour"
                    />
                  }
                />
                <Bar
                  dataKey="onTimePctPlot"
                  name="On-time %"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={22}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={420}
                  animationEasing="ease-out"
                >
                  {chartRows24.map((row) => (
                    <Cell
                      key={`ot-${row.hour}`}
                      fill={row.isNight ? '#7E223B' : '#B58A68'}
                      fillOpacity={
                        activeSelectedHour && activeSelectedHour.hour !== row.hour ? 0.28 : 0.88
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Complete Hourly Table — all 24 IST hours represented explicitly */}
      <ChartCard
        title="Complete 24-Hour Economics Table (IST)"
        subtitle="Zero is displayed only when the source confirms 0 orders. Hours with no source row show Unavailable."
        footnote={`Night window (00:00–04:00 IST, 04:00 excluded) fixed store overhead of ${formatINR(summary.fixedNightCost, 0)} (${summary.activeNightStores} stores × ${summary.nights} nights × ₹${formatCount(costSheet.night_store_cost_per_store_per_night_inr)}) is excluded from hourly rows and reconciled above.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#44222A]/12 text-[11px] font-semibold tracking-[0.02em] text-[#73595E]">
                <th className="py-2.5 pr-3">Hour (IST)</th>
                <th className="px-3 py-2.5">Window</th>
                <th className="px-3 py-2.5 text-right">Orders</th>
                <th className="px-3 py-2.5 text-right">AOV</th>
                <th className="px-3 py-2.5 text-right">Net Revenue</th>
                <th className="px-3 py-2.5 text-right">Rider Cost</th>
                <th className="px-3 py-2.5 text-right">Packaging</th>
                <th className="px-3 py-2.5 text-right">Variable CM</th>
                <th className="px-3 py-2.5 text-right">Var CM / Order</th>
                <th className="px-3 py-2.5 text-right">On-time %</th>
                <th className="py-2.5 pl-3 text-right">Refund %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#44222A]/7">
              {chartRows24.map((row) => {
                const negVar = row.status === 'reported' && row.variableCmTotal < 0;
                const isSelected = activeSelectedHour?.hour === row.hour;
                const missingLabel =
                  row.status === 'filtered_out' ? 'Filtered out' : 'Unavailable';
                return (
                  <tr
                    key={row.hour}
                    className={
                      isSelected
                        ? 'bg-[#7E223B]/14'
                        : row.status !== 'reported'
                        ? 'bg-[#F5ECE8]/55 text-[#7A6166]'
                        : row.isNight
                        ? 'bg-[#7E223B]/[0.045] hover:bg-[#7E223B]/[0.08]'
                        : 'hover:bg-white/45'
                    }
                  >
                    <td className="py-2 pr-3 font-mono-num">
                      <button
                        type="button"
                        onClick={() => selectHourToggle(row.hour)}
                        aria-pressed={isSelected}
                        className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                          isSelected
                            ? 'bg-[#7E223B] text-white'
                            : 'text-[#241418] hover:bg-[#7E223B]/12 hover:text-[#7E223B]'
                        }`}
                      >
                        {row.label}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-[11.5px] font-medium text-[#5C4348]">
                      {row.isNight ? 'Night (15m SLA)' : 'Day (10m SLA)'}
                    </td>
                    {row.status !== 'reported' ? (
                      <td
                        colSpan={9}
                        className="px-3 py-2.5 text-[11.5px] italic text-[#7A6166]"
                      >
                        {missingLabel}
                        {row.status === 'unavailable'
                          ? ' — no source row in hourly_city.csv (not confirmed zero)'
                          : ' — excluded by active daypart filter'}
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#241418]">
                          {formatCount(row.orders)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#5C4348]">
                          {row.aov !== null ? formatINR(row.aov, 2) : 'N/A'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#5C4348]">
                          {formatINR(row.netRevenue, 0)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#5C4348]">
                          {formatINR(row.riderCost, 0)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#5C4348]">
                          {formatINR(row.packaging, 0)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono-num font-medium ${
                            negVar ? 'text-[#8C1D38]' : 'text-[#245C42]'
                          }`}
                        >
                          {formatINR(row.variableCmTotal, 0)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono-num font-medium ${
                            row.variableCmPerOrder === null
                              ? 'text-[#7A6166]'
                              : row.variableCmPerOrder < 0
                              ? 'text-[#8C1D38]'
                              : 'text-[#245C42]'
                          }`}
                        >
                          {row.variableCmPerOrder !== null
                            ? formatINR(row.variableCmPerOrder, 2)
                            : 'N/A'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#5C4348]">
                          {row.onTimePct !== null ? formatPct(row.onTimePct, 2) : 'N/A'}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono-num text-[#5C4348]">
                          {row.refundRatePct !== null ? formatPct(row.refundRatePct, 2) : 'N/A'}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#44222A]/16 bg-white/45 font-semibold text-[#241418]">
                <td className="py-3 pr-3" colSpan={2}>
                  Filtered Hours (Variable Only)
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {formatCount(summary.totalOrders)}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {summary.totalAov !== null ? formatINR(summary.totalAov, 2) : 'N/A'}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {formatINR(summary.totalNetRevenue, 0)}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {formatINR(summary.totalRiderCost, 0)}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {formatINR(summary.totalPackaging, 0)}
                </td>
                <td className="px-3 py-3 text-right font-mono-num text-[#245C42]">
                  {formatINR(summary.totalVariableCm, 0)}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {summary.totalVarCmPerOrder !== null
                    ? formatINR(summary.totalVarCmPerOrder, 2)
                    : 'N/A'}
                </td>
                <td className="px-3 py-3 text-right font-mono-num">
                  {summary.totalOnTimePct !== null
                    ? formatPct(summary.totalOnTimePct, 2)
                    : 'N/A'}
                </td>
                <td className="py-3 pl-3 text-right font-mono-num">
                  {summary.totalRefundPct !== null
                    ? formatPct(summary.totalRefundPct, 2)
                    : 'N/A'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </ChartCard>
    </div>
  );
}
