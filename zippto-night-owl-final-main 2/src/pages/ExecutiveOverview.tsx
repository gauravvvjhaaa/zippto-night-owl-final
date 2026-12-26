import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  ReferenceLine,
} from 'recharts';
import {
  ArrowRight,
  Info,
  Layers,
  Moon,
  PieChart as PieIcon,
  ShoppingBag,
  Sun,
} from 'lucide-react';
import {
  CityName,
  CostSheet,
  DailyStoreRow,
  DashboardFilters,
  DaypartFilter,
  StoreDimension,
} from '../types/analytics';
import {
  DAY_MS,
  computeDailyTrend,
  computeDaypartStats,
  computeWeeklyVolume,
  countPostLaunchNights,
  getNightStoreCountMap,
} from '../data/dailyStoreMetrics';
import { CHART_COLORS, LAUNCH_DATE } from '../data/constants';
import { KpiCard } from '../components/KpiCard';
import { ChartCard } from '../components/ChartCard';
import { ChartTooltip } from '../components/ChartTooltip';
import {
  formatCount,
  formatINR,
  formatINRCompact,
  formatPct,
} from '../utils/format';

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setTime(d.getTime() + days * DAY_MS);
  return d.toISOString().slice(0, 10);
}

interface ExecutiveOverviewProps {
  filteredRows: DailyStoreRow[];
  filters: DashboardFilters;
  stores: StoreDimension[];
  costSheet: CostSheet;
  deliveredOrders16Weeks: number;
  onNavigate: (section: 'unit-economics' | 'cities' | 'experiment' | 'hourly') => void;
  onResetFilters: () => void;
  onSetDaypart: (daypart: DaypartFilter) => void;
  onSelectDateRange: (start: string, end: string) => void;
  onDrillToHour: (date: string, city?: CityName) => void;
  onInspectMetric?: (metricId: string) => void;
  reducedMotion: boolean;
}

export function ExecutiveOverview({
  filteredRows,
  filters,
  stores,
  costSheet,
  deliveredOrders16Weeks,
  onNavigate,
  onResetFilters,
  onSetDaypart,
  onSelectDateRange,
  onDrillToHour,
  onInspectMetric,
  reducedMotion,
}: ExecutiveOverviewProps) {
  const activeDaypart = filters.daypart ?? 'all';
  const activeExperiment = filters.experimentGroup ?? 'all';
  const isSingleArm = activeExperiment !== 'all';
  const isDayOnly = activeDaypart === 'day';

  const nights = useMemo(
    () => countPostLaunchNights(filters.startDate, filters.endDate),
    [filters.startDate, filters.endDate]
  );

  const nightStoreCountMap = useMemo(() => getNightStoreCountMap(stores), [stores]);

  const activeNightStores = useMemo(() => {
    if (filters.storeId) {
      const store = stores.find((s) => s.store_id === filters.storeId);
      return store?.night_enabled ? 1 : 0;
    }
    return filters.cities.reduce((sum, city: CityName) => sum + (nightStoreCountMap[city] ?? 0), 0);
  }, [filters.cities, filters.storeId, nightStoreCountMap, stores]);

  const storeNights = isDayOnly ? 0 : nights * activeNightStores;
  // Never allocate store-level fixed overhead to a single user-level experiment arm
  const fixedNightCost =
    isDayOnly || isSingleArm
      ? 0
      : storeNights * costSheet.night_store_cost_per_store_per_night_inr;

  const nightRows = useMemo(
    () => filteredRows.filter((r) => r.daypart === 'night'),
    [filteredRows]
  );
  const dayRows = useMemo(
    () => filteredRows.filter((r) => r.daypart === 'day'),
    [filteredRows]
  );

  const nightStats = useMemo(
    () => computeDaypartStats(nightRows, fixedNightCost),
    [nightRows, fixedNightCost]
  );
  const dayStats = useMemo(() => computeDaypartStats(dayRows, 0), [dayRows]);

  const totalOrders = nightStats.orders + dayStats.orders;
  const nightSharePct = totalOrders > 0 ? (100 * nightStats.orders) / totalOrders : 0;

  const weeklySeries = useMemo(() => computeWeeklyVolume(filteredRows), [filteredRows]);

  const dailySeries = useMemo(
    () =>
      computeDailyTrend(
        filteredRows,
        isSingleArm || isDayOnly ? 0 : costSheet.night_store_cost_per_store_per_night_inr,
        activeNightStores
      ),
    [filteredRows, costSheet.night_store_cost_per_store_per_night_inr, activeNightStores, isSingleArm, isDayOnly]
  );

  const postLaunchDailyNight = useMemo(
    () => dailySeries.filter((d) => d.date >= LAUNCH_DATE && d.nightCmPerOrder !== null),
    [dailySeries]
  );

  const shareData = useMemo(
    () => [
      {
        key: 'night' as const,
        name: 'Night (00–04 IST)',
        value: nightStats.orders,
        color: CHART_COLORS.night,
      },
      {
        key: 'day' as const,
        name: 'Day (04–00 IST)',
        value: dayStats.orders,
        color: CHART_COLORS.day,
      },
    ],
    [nightStats.orders, dayStats.orders]
  );

  const hasNightOrders = nightStats.orders > 0;
  const hasDayOrders = dayStats.orders > 0;
  const hasPostLaunchExposure = fixedNightCost > 0;
  const isLosing = nightStats.cmAfterStoreCost < 0;

  const launchWeekPoint = useMemo(() => {
    const hasPre = weeklySeries.some((w) => !w.isPostLaunch);
    const launch = weeklySeries.find((w) => w.weekStart === LAUNCH_DATE);
    return hasPre && launch ? launch.label : null;
  }, [weeklySeries]);

  const snapshotRows = [
    {
      label: 'Delivered orders',
      night: formatCount(nightStats.orders),
      day: formatCount(dayStats.orders),
    },
    {
      label: 'AOV (GMV)',
      night: nightStats.aov !== null ? formatINR(nightStats.aov) : 'N/A',
      day: dayStats.aov !== null ? formatINR(dayStats.aov) : 'N/A',
    },
    {
      label: 'On-time delivery',
      night: nightStats.onTimePct !== null ? `${formatPct(nightStats.onTimePct)} (15m)` : 'N/A',
      day: dayStats.onTimePct !== null ? `${formatPct(dayStats.onTimePct)} (10m)` : 'N/A',
    },
    {
      label: 'Refund rate',
      night: nightStats.refundRatePct !== null ? formatPct(nightStats.refundRatePct) : 'N/A',
      day: dayStats.refundRatePct !== null ? formatPct(dayStats.refundRatePct) : 'N/A',
    },
    {
      label: 'Variable CM / order',
      night:
        nightStats.cmBeforeStorePerOrder !== null
          ? formatINR(nightStats.cmBeforeStorePerOrder)
          : 'N/A',
      day:
        dayStats.cmBeforeStorePerOrder !== null
          ? formatINR(dayStats.cmBeforeStorePerOrder)
          : 'N/A',
    },
    {
      label: 'Net CM / order',
      night: nightStats.cmPerOrder !== null ? formatINR(nightStats.cmPerOrder) : 'N/A',
      day: dayStats.cmPerOrder !== null ? formatINR(dayStats.cmPerOrder) : 'N/A',
      emphasis: true,
    },
  ];

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Row 1: Prominent Night Profitability Hero Verdict + 2x2 Frosted KPI Grid */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:gap-5 xl:grid-cols-12">
        <section
          aria-label="Night profitability summary"
          className="charcoal-hero-card glass-card-interactive kpi-reveal kpi-stagger-0 flex flex-col justify-between rounded-[26px] p-6 text-white lg:p-7 xl:col-span-5"
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] font-medium tracking-[0.015em] text-white/68">
                  Night profitability result · 00:00–04:00 IST
                </p>
                <p className="mt-1.5 text-[14.5px] font-medium leading-snug text-white/88">
                  {isDayOnly
                    ? 'Day-only view active — switch to Night or All hours'
                    : isSingleArm
                    ? `Variable contribution only (${activeExperiment === 'control' ? 'Control ₹25' : 'Free delivery'} arm)`
                    : hasNightOrders
                    ? isLosing
                      ? 'Losing money after fixed dark-store overhead'
                      : 'Profitable after fixed dark-store overhead'
                    : hasPostLaunchExposure
                    ? 'Fixed dark-store loss with zero night orders'
                    : 'Select post-launch dates to evaluate profitability'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {onInspectMetric && (
                  <button
                    type="button"
                    onClick={() => onInspectMetric('night_cm_per_order')}
                    aria-label="Inspect Night CM per order definition and formula"
                    title="Inspect metric definition, formula & source"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/14 bg-white/[0.08] text-white/75 transition-colors hover:bg-white/[0.16] hover:text-white print:hidden"
                  >
                    <Info className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.08] text-white/90">
                  <Moon className="h-[18px] w-[18px]" />
                </div>
              </div>
            </div>

            <div className="mt-6">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="font-display font-mono-num text-[clamp(2.35rem,3.6vw,3.1rem)] font-semibold leading-none tracking-[-0.035em] text-white">
                  {hasNightOrders && nightStats.cmPerOrder !== null
                    ? formatINR(nightStats.cmPerOrder)
                    : hasPostLaunchExposure
                    ? 'N/A'
                    : '—'}
                </span>
                <span className="text-[13.5px] font-medium text-white/62">
                  {hasNightOrders
                    ? isSingleArm
                      ? 'var. CM / order'
                      : 'per night order'
                    : hasPostLaunchExposure
                    ? 'per order'
                    : ''}
                </span>
              </div>

              {(hasNightOrders || hasPostLaunchExposure) && (
                <p
                  className={`mt-2.5 font-mono-num text-[13px] font-medium ${
                    isLosing ? 'text-[#F6B8C5]' : 'text-[#A6E0C6]'
                  }`}
                >
                  {isSingleArm
                    ? `Variable CM: ${formatINR(nightStats.cmAfterStoreCost, 0)} (${formatINRCompact(nightStats.cmAfterStoreCost)})`
                    : `${isLosing ? 'Net loss' : 'Net profit'}: ${formatINR(nightStats.cmAfterStoreCost, 0)} (${formatINRCompact(nightStats.cmAfterStoreCost)})`}{' '}
                  across {formatCount(nightStats.orders)} orders
                </p>
              )}
            </div>

            {/* Clean Hairline Margin Bridge */}
            <dl className="mt-6 divide-y divide-white/10 border-y border-white/10 text-[12.5px]">
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-white/66">Variable CM / order (before store cost)</dt>
                <dd className="font-mono-num font-medium text-[#A6E0C6]">
                  {hasNightOrders && nightStats.cmBeforeStorePerOrder !== null
                    ? formatINR(nightStats.cmBeforeStorePerOrder)
                    : 'N/A'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-white/66">
                  {isSingleArm
                    ? 'Fixed store overhead (store-level, excluded)'
                    : `Fixed store overhead (${formatCount(storeNights)} store-nights)`}
                </dt>
                <dd className="font-mono-num font-medium text-[#F6B8C5]">
                  {isSingleArm
                    ? 'N/A'
                    : hasNightOrders && nightStats.storeCostPerOrder !== null
                    ? `−${formatINR(nightStats.storeCostPerOrder)}`
                    : hasPostLaunchExposure
                    ? `−${formatINRCompact(fixedNightCost)}`
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('unit-economics')}
              className="btn-press inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/14 bg-white/[0.10] px-3.5 text-[12px] font-medium text-white hover:bg-white/[0.18] whitespace-nowrap"
            >
              <span>Cost bridge</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cities')}
              className="btn-press inline-flex h-9 items-center rounded-xl border border-white/10 bg-white/[0.05] px-3.5 text-[12px] font-medium text-white/85 hover:bg-white/[0.14] hover:text-white whitespace-nowrap"
            >
              City breakdown
            </button>
            <button
              type="button"
              onClick={() => onNavigate('experiment')}
              className="btn-press inline-flex h-9 items-center rounded-xl border border-white/10 bg-white/[0.05] px-3.5 text-[12px] font-medium text-white/85 hover:bg-white/[0.14] hover:text-white whitespace-nowrap"
            >
              Fee test
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-7">
          <KpiCard
            staggerIndex={1}
            label="Day margin per order"
            value={hasDayOrders && dayStats.cmPerOrder !== null ? formatINR(dayStats.cmPerOrder) : 'N/A'}
            accentNote={hasDayOrders ? formatINRCompact(dayStats.cmAfterStoreCost) : '0 orders'}
            accentTone={
              hasDayOrders && dayStats.cmPerOrder !== null && dayStats.cmPerOrder >= 0
                ? 'positive'
                : 'neutral'
            }
            sublabel={hasDayOrders ? `${formatCount(dayStats.orders)} orders` : undefined}
            icon={<Sun className="h-4 w-4" />}
            footer={
              hasDayOrders && dayStats.aov !== null
                ? `Avg order value ${formatINR(dayStats.aov)}`
                : 'No day orders in selected window'
            }
            onInspect={onInspectMetric ? () => onInspectMetric('unit_economics_bridge') : undefined}
          />

          <KpiCard
            staggerIndex={2}
            label="Night share of orders"
            value={totalOrders > 0 ? formatPct(nightSharePct) : '—'}
            accentNote={formatCount(nightStats.orders)}
            sublabel={`of ${formatCount(totalOrders)} total`}
            icon={<PieIcon className="h-4 w-4" />}
            footer={
              hasPostLaunchExposure
                ? `${activeNightStores} night-enabled ${activeNightStores === 1 ? 'store' : 'stores'} · ${nights} nights`
                : isSingleArm
                ? 'Share within selected experiment arm'
                : 'Select post-launch dates to inspect share'
            }
            onInspect={onInspectMetric ? () => onInspectMetric('night_share_pct') : undefined}
          />

          <KpiCard
            staggerIndex={3}
            label="Average order value (AOV)"
            value={
              hasNightOrders && nightStats.aov !== null
                ? formatINR(nightStats.aov)
                : hasDayOrders && dayStats.aov !== null
                ? formatINR(dayStats.aov)
                : 'N/A'
            }
            accentNote={hasNightOrders ? 'Night' : hasDayOrders ? 'Day' : 'No orders'}
            sublabel={
              hasNightOrders && hasDayOrders && dayStats.aov !== null
                ? `vs ${formatINR(dayStats.aov)} day`
                : undefined
            }
            icon={<ShoppingBag className="h-4 w-4" />}
            footer={
              hasNightOrders && hasDayOrders && nightStats.aov !== null && dayStats.aov !== null
                ? `Basket gap: ${formatINR(nightStats.aov - dayStats.aov)} (${formatPct(
                    ((nightStats.aov - dayStats.aov) / dayStats.aov) * 100,
                    1
                  )})`
                : hasPostLaunchExposure
                ? 'CM/order and AOV are N/A with zero night orders'
                : 'GMV divided by delivered orders'
            }
            onInspect={onInspectMetric ? () => onInspectMetric('order_aov') : undefined}
          />

          <KpiCard
            staggerIndex={4}
            label="Fixed night store cost"
            value={isSingleArm ? 'Excluded' : formatINRCompact(fixedNightCost)}
            accentNote={
              isSingleArm
                ? 'Store-level cost'
                : hasNightOrders && nightStats.storeCostPerOrder !== null
                ? `${formatINR(nightStats.storeCostPerOrder)} / order`
                : hasPostLaunchExposure
                ? 'Incurred at 0 orders'
                : isDayOnly
                ? 'Day-only filter'
                : 'Pre-launch'
            }
            accentTone={hasPostLaunchExposure ? 'negative' : 'neutral'}
            icon={<Layers className="h-4 w-4" />}
            footer={
              isSingleArm
                ? 'Clear experiment filter to include ₹2,300/store-night overhead'
                : hasPostLaunchExposure
                ? `${formatINR(costSheet.night_store_cost_per_store_per_night_inr, 0)} × ${activeNightStores} ${activeNightStores === 1 ? 'store' : 'stores'} × ${nights} nights`
                : `Night delivery launched ${LAUNCH_DATE}`
            }
            onInspect={onInspectMetric ? () => onInspectMetric('night_total_cm') : undefined}
          />
        </div>
      </div>

      {/* Row 2: Hairline-Divided Operational Comparison Strip */}
      <div className="glass-panel rounded-[22px] px-5 py-4 lg:px-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4 md:gap-x-0 md:divide-x md:divide-[#44222A]/[0.09]">
          <div className="md:pr-6">
            <p className="text-[11.5px] font-medium text-[#755C61]">On-time delivery</p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono-num text-[18px] font-semibold tracking-[-0.02em] text-[#211216]">
                {hasNightOrders && nightStats.onTimePct !== null
                  ? formatPct(nightStats.onTimePct)
                  : 'N/A'}
              </span>
              <span className="text-[11.5px] text-[#755C61]">night (15m SLA)</span>
            </div>
            <p className="mt-0.5 font-mono-num text-[11.5px] text-[#664D52]">
              Day: {hasDayOrders && dayStats.onTimePct !== null ? formatPct(dayStats.onTimePct) : 'N/A'} (10m SLA)
            </p>
          </div>

          <div className="md:px-6">
            <p className="text-[11.5px] font-medium text-[#755C61]">Refund rate (% of GMV)</p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono-num text-[18px] font-semibold tracking-[-0.02em] text-[#211216]">
                {nightStats.refundRatePct !== null ? formatPct(nightStats.refundRatePct) : 'N/A'}
              </span>
              <span className="text-[11.5px] text-[#755C61]">night</span>
            </div>
            <p className="mt-0.5 font-mono-num text-[11.5px] text-[#664D52]">
              Day: {dayStats.refundRatePct !== null ? formatPct(dayStats.refundRatePct) : 'N/A'}
            </p>
          </div>

          <div className="md:px-6">
            <p className="text-[11.5px] font-medium text-[#755C61]">Net GMV (GMV − refunds)</p>
            <p className="mt-1 font-mono-num text-[18px] font-semibold tracking-[-0.02em] text-[#211216]">
              {formatINRCompact(nightStats.netGmv + dayStats.netGmv)}
            </p>
            <p className="mt-0.5 font-mono-num text-[11.5px] text-[#664D52]">
              Night: {formatINRCompact(nightStats.netGmv)}
            </p>
          </div>

          <div className="md:pl-6">
            <p className="text-[11.5px] font-medium text-[#755C61]">Active night store-nights</p>
            <p className="mt-1 font-mono-num text-[18px] font-semibold tracking-[-0.02em] text-[#211216]">
              {formatCount(storeNights)}
            </p>
            <p className="mt-0.5 font-mono-num text-[11.5px] text-[#664D52]">
              {storeNights > 0
                ? `${(nightStats.orders / storeNights).toFixed(1)} orders / store-night`
                : isDayOnly
                ? 'Day-only selected'
                : 'Pre-launch range'}
            </p>
          </div>
        </div>
      </div>

      {/* Row 3: Weekly Volume Bar Chart + Night Share Donut */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:gap-5 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-8"
          title="Weekly order volume by daypart"
          subtitle="Click any week bar to zoom the global date range into that Monday–Sunday window"
          summary={`Weekly order volume chart across ${weeklySeries.length} weeks totaling ${formatCount(
            totalOrders
          )} orders: ${formatCount(nightStats.orders)} night (${formatPct(
            nightSharePct
          )}) and ${formatCount(dayStats.orders)} day.`}
          isEmpty={weeklySeries.length === 0}
          emptyTitle="No weekly volume to display"
          emptyActionLabel="Reset to Since Launch"
          onEmptyAction={onResetFilters}
          onInspect={onInspectMetric ? () => onInspectMetric('weekly_volume_chart') : undefined}
          footnote="Source: daily_store.csv · Weekly buckets start Monday (IST). Night = 00:00–04:00 IST."
        >
          <div className="h-[296px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weeklySeries}
                margin={{ top: 26, right: 16, left: -4, bottom: 4 }}
                barGap={3}
                onClick={(state) => {
                  const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                  const point = idx >= 0 ? weeklySeries[idx] : undefined;
                  if (point) {
                    onSelectDateRange(point.weekStart, addDaysIso(point.weekStart, 6));
                  }
                }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: CHART_COLORS.axis }}
                  axisLine={{ stroke: 'rgba(68,34,42,0.12)' }}
                  tickLine={false}
                  minTickGap={18}
                />
                <YAxis
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tickFormatter={(v: number) =>
                    v >= 1000
                      ? Number.isInteger(v / 1000)
                        ? `${v / 1000}k`
                        : `${(v / 1000).toFixed(1)}k`
                      : String(v)
                  }
                />
                {launchWeekPoint && (
                  <ReferenceLine
                    x={launchWeekPoint}
                    stroke={CHART_COLORS.night}
                    strokeDasharray="4 4"
                    strokeOpacity={0.78}
                    label={{
                      value: 'Night launch · 28 Sep',
                      position: 'top',
                      fill: CHART_COLORS.night,
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  />
                )}
                <Tooltip
                  cursor={{ fill: 'rgba(126, 34, 59, 0.06)' }}
                  content={
                    <ChartTooltip
                      labelFormatter={(lbl, pl) => {
                        const row = pl?.[0]?.payload as { isPostLaunch?: boolean } | undefined;
                        return `Week of ${lbl} · ${row?.isPostLaunch ? 'Post-launch' : 'Pre-launch'}`;
                      }}
                      valueFormatter={(val) => `${formatCount(val)} orders`}
                      footerFormatter={(pl) => {
                        const row = pl[0]?.payload as { total?: number; nightSharePct?: number } | undefined;
                        if (!row || !row.total) return null;
                        return `Total: ${formatCount(row.total)} · Night share: ${formatPct(row.nightSharePct ?? 0, 1)}`;
                      }}
                      definition="Delivered, deduplicated orders grouped by Monday–Sunday IST week."
                      hint="Click bar to filter this 7-day week"
                    />
                  }
                />
                <Bar
                  dataKey="day"
                  name="Day orders"
                  fill={CHART_COLORS.day}
                  fillOpacity={activeDaypart === 'night' ? 0.25 : 1}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={26}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={420}
                  animationEasing="ease-out"
                />
                <Bar
                  dataKey="night"
                  name="Night orders"
                  fill={CHART_COLORS.night}
                  fillOpacity={activeDaypart === 'day' ? 0.25 : 1}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={26}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={460}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] text-[#584045]">
            <button
              type="button"
              onClick={() => onSetDaypart(activeDaypart === 'day' ? 'all' : 'day')}
              aria-pressed={activeDaypart === 'day'}
              className={`inline-flex items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-white/75 ${
                activeDaypart === 'day' ? 'bg-white font-semibold text-[#211216] shadow-xs' : ''
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: CHART_COLORS.day }} />
              <span>Day (04:00–00:00 IST)</span>
            </button>
            <button
              type="button"
              onClick={() => onSetDaypart(activeDaypart === 'night' ? 'all' : 'night')}
              aria-pressed={activeDaypart === 'night'}
              className={`inline-flex items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-white/75 ${
                activeDaypart === 'night' ? 'bg-white font-semibold text-[#7E223B] shadow-xs' : ''
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: CHART_COLORS.night }} />
              <span>Night (00:00–04:00 IST)</span>
            </button>
            {launchWeekPoint && (
              <div className="flex items-center gap-2 text-[#7E223B]">
                <span className="inline-block w-3.5 border-t border-dashed border-[#7E223B]" />
                <span>Launch date (28 Sep 2026)</span>
              </div>
            )}
          </div>
        </ChartCard>

        <ChartCard
          className="xl:col-span-4"
          title="Order mix"
          subtitle="Click a slice or row to filter the entire dashboard by daypart"
          summary={`Order mix donut chart: night accounts for ${formatPct(
            nightSharePct
          )} (${formatCount(nightStats.orders)} orders) and day accounts for ${formatPct(
            100 - nightSharePct
          )} (${formatCount(dayStats.orders)} orders).`}
          isEmpty={totalOrders === 0}
          emptyTitle="No delivered orders in range"
          emptyActionLabel="Reset to Since Launch"
          onEmptyAction={onResetFilters}
          onInspect={onInspectMetric ? () => onInspectMetric('night_share_pct') : undefined}
          footnote={`Full 16-week cleaned dataset total: ${formatCount(
            deliveredOrders16Weeks
          )} orders.`}
        >
          <div className="relative flex h-[232px] items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={shareData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={66}
                  outerRadius={94}
                  paddingAngle={hasNightOrders && hasDayOrders ? 2 : 0}
                  strokeWidth={0}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const key = (entry as { key?: 'night' | 'day' })?.key;
                    if (key) onSetDaypart(activeDaypart === key ? 'all' : key);
                  }}
                  isAnimationActive={!reducedMotion}
                  animationDuration={460}
                  animationEasing="ease-out"
                >
                  {shareData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill={entry.color}
                      fillOpacity={
                        activeDaypart === 'all' || activeDaypart === entry.key ? 1 : 0.3
                      }
                    />
                  ))}
                </Pie>
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(val) =>
                        `${formatCount(val)} (${totalOrders > 0 ? formatPct((100 * val) / totalOrders, 1) : '0%'})`
                      }
                      definition="Share of delivered orders in the Night (00:00–04:00) vs Day (04:00–00:00) IST window."
                      hint="Click slice to filter global daypart"
                    />
                  }
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <p className="font-mono-num text-[25px] font-bold tracking-[-0.03em] text-[#211216]">
                {formatPct(nightSharePct, 1)}
              </p>
              <p className="text-[11px] font-medium text-[#755C61]">Night share</p>
            </div>
          </div>

          <div className="mt-2 space-y-1.5 border-t border-[#44222A]/[0.09] pt-3 text-[12.5px]">
            {shareData.map((item) => {
              const isActive = activeDaypart === item.key;
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => onSetDaypart(isActive ? 'all' : item.key)}
                  aria-pressed={isActive}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors ${
                    isActive
                      ? 'bg-[#7E223B]/8 ring-1 ring-[#7E223B]/25'
                      : 'hover:bg-white/65'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[#584045]">
                    <span
                      className="h-2.5 w-2.5 rounded-[3px]"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className={isActive ? 'font-semibold text-[#211216]' : ''}>
                      {item.name}
                    </span>
                  </div>
                  <span className="font-mono-num font-semibold text-[#211216]">
                    {formatCount(item.value)}
                  </span>
                </button>
              );
            })}
          </div>
        </ChartCard>
      </div>

      {/* Row 4: Daily Night Profitability Trend + Side-by-Side Comparison Table */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:gap-5 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-7"
          title="Daily night contribution margin per order"
          subtitle={
            isSingleArm
              ? 'Variable CM/order only (fixed store cost excluded for single arm) · Click a date to inspect hourly IST'
              : `After ${formatINR(costSheet.night_store_cost_per_store_per_night_inr, 0)} fixed store-night cost · Click a date to drill into Hourly Economics`
          }
          summary={`Daily night contribution margin trend across ${postLaunchDailyNight.length} post-launch days. Overall night CM per order is ${
            nightStats.cmPerOrder !== null ? formatINR(nightStats.cmPerOrder) : 'N/A'
          }, with net total ${formatINR(nightStats.cmAfterStoreCost, 0)}.`}
          isEmpty={postLaunchDailyNight.length === 0}
          emptyTitle={
            isDayOnly
              ? 'Day-only filter active'
              : hasPostLaunchExposure
              ? 'Zero night orders recorded'
              : 'Pre-launch date range'
          }
          emptyMessage={
            isDayOnly
              ? 'Night profitability is hidden while Day (04:00–00:00) is selected. Clear the daypart filter to inspect midnight margins.'
              : hasPostLaunchExposure
              ? `Fixed cost loss of ${formatINR(nightStats.cmAfterStoreCost, 0)} still applies for this post-launch window.`
              : 'Night delivery launched on 28 Sep 2026. Switch to Since Launch or Full 16 Weeks to inspect daily night margins.'
          }
          emptyActionLabel={isDayOnly ? 'Reset all filters' : 'Switch to Since Launch'}
          onEmptyAction={onResetFilters}
          onInspect={onInspectMetric ? () => onInspectMetric('daily_night_cm_chart') : undefined}
          footnote="Dashed line marks ₹0 break-even. Click any day on the curve to jump directly to Hourly Economics for that date."
        >
          <div className="h-[252px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={postLaunchDailyNight}
                margin={{ top: 18, right: 20, left: -2, bottom: 4 }}
                onClick={(state) => {
                  const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : -1;
                  const point = idx >= 0 ? postLaunchDailyNight[idx] : undefined;
                  if (point) {
                    onDrillToHour(
                      point.date,
                      filters.cities.length === 1 ? filters.cities[0] : undefined
                    );
                  }
                }}
              >
                <defs>
                  <linearGradient id="nightCmGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={CHART_COLORS.night} stopOpacity={0.26} />
                    <stop offset="95%" stopColor={CHART_COLORS.night} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: CHART_COLORS.axis }}
                  axisLine={{ stroke: 'rgba(68,34,42,0.12)' }}
                  tickLine={false}
                  minTickGap={22}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    v < 0 ? `−₹${Math.abs(v).toFixed(0)}` : `₹${v.toFixed(0)}`
                  }
                />
                <ReferenceLine
                  y={0}
                  stroke="#21181B"
                  strokeDasharray="4 4"
                  strokeOpacity={0.55}
                  label={{
                    value: 'Break-even (₹0)',
                    position: 'insideTopRight',
                    fill: '#584045',
                    fontSize: 10.5,
                    fontWeight: 500,
                  }}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      labelFormatter={(lbl) => `${lbl} · Night window (00–04 IST)`}
                      valueFormatter={(val) => formatINR(val)}
                      footerFormatter={(pl) => {
                        const row = pl[0]?.payload as { nightOrders?: number } | undefined;
                        return row?.nightOrders !== undefined
                          ? `${formatCount(row.nightOrders)} night orders delivered`
                          : null;
                      }}
                      definition={
                        isSingleArm
                          ? 'Net revenue − rider cost − packaging, divided by night orders. Excludes store-level fixed overhead.'
                          : '(Net revenue − rider cost − packaging − fixed store-night cost) ÷ delivered night orders.'
                      }
                      hint="Click point to open Hourly Economics for this date"
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="nightCmPerOrder"
                  name={isSingleArm ? 'Night Var CM / order' : 'Night CM / order'}
                  stroke={CHART_COLORS.night}
                  strokeWidth={2}
                  fill="url(#nightCmGrad)"
                  className="cursor-pointer"
                  dot={false}
                  activeDot={{ r: 5, fill: CHART_COLORS.night, stroke: '#fff', strokeWidth: 2 }}
                  isAnimationActive={!reducedMotion}
                  animationDuration={460}
                  animationEasing="ease-out"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          className="xl:col-span-5"
          title="Night vs day snapshot"
          subtitle="Direct comparison for the active city and date filters"
          footnote={
            hasNightOrders
              ? 'Fixed dark-store overhead applies exclusively to the 00:00–04:00 IST night window.'
              : hasPostLaunchExposure
              ? `Fixed cost of ${formatINR(fixedNightCost, 0)} is incurred even with zero night orders.`
              : `Pre-launch baseline prior to ${LAUNCH_DATE}.`
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-[#44222A]/12 text-[11px] font-semibold tracking-[0.02em] text-[#755C61]">
                  <th className="py-2 pr-3">Metric</th>
                  <th className="px-3 py-2 text-right">Night</th>
                  <th className="py-2 pl-3 text-right">Day</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#44222A]/[0.08]">
                {snapshotRows.map((row) => (
                  <tr
                    key={row.label}
                    className={row.emphasis ? 'bg-[#7E223B]/[0.045]' : undefined}
                  >
                    <td
                      className={`py-2.5 pr-3 ${
                        row.emphasis
                          ? 'font-semibold text-[#211216]'
                          : 'text-[#584045]'
                      }`}
                    >
                      {row.label}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono-num ${
                        row.emphasis
                          ? nightStats.cmPerOrder !== null && nightStats.cmPerOrder < 0
                            ? 'font-semibold text-[#8C1D38]'
                            : 'font-semibold text-[#245C42]'
                          : 'font-medium text-[#211216]'
                      }`}
                    >
                      {row.night}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-mono-num ${
                        row.emphasis
                          ? 'font-semibold text-[#245C42]'
                          : 'text-[#584045]'
                      }`}
                    >
                      {row.day}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
