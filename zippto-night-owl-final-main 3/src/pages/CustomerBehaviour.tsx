import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
} from 'recharts';
import { Repeat, Users, ShoppingCart, Activity } from 'lucide-react';
import {
  CityName,
  ExperimentGroupFilter,
  ExperimentSummaryCell,
  WeeklyRetentionFile,
} from '../types/analytics';
import {
  computeCityExperimentBreakdown,
  computeExperimentSummary,
  computeNightOrderFrequencyBuckets,
} from '../data/experimentMetrics';
import { CHART_COLORS, CITY_ORDER } from '../data/constants';
import { KpiCard } from '../components/KpiCard';
import { ChartCard } from '../components/ChartCard';
import { ChartTooltip } from '../components/ChartTooltip';
import { formatCount, formatINR, formatPct } from '../utils/format';

interface CustomerBehaviourProps {
  filteredCells: ExperimentSummaryCell[];
  selectedCities: CityName[];
  experimentGroup: ExperimentGroupFilter;
  weeklyRetention: WeeklyRetentionFile;
  highlightedCity: CityName | null;
  onHighlightCity: (city: CityName | null) => void;
  onToggleCityExclusive: (city: CityName) => void;
  onChangeExperimentGroup: (group: ExperimentGroupFilter) => void;
  onResetFilters?: () => void;
  reducedMotion?: boolean;
}

export function CustomerBehaviour({
  filteredCells,
  selectedCities,
  experimentGroup,
  weeklyRetention,
  highlightedCity,
  onHighlightCity,
  onToggleCityExclusive,
  onChangeExperimentGroup,
  onResetFilters,
  reducedMotion = false,
}: CustomerBehaviourProps) {
  const summary = useMemo(() => computeExperimentSummary(filteredCells), [filteredCells]);
  const buckets = useMemo(() => computeNightOrderFrequencyBuckets(filteredCells), [filteredCells]);
  const cityBreakdown = useMemo(
    () => computeCityExperimentBreakdown(filteredCells, selectedCities),
    [filteredCells, selectedCities]
  );

  // Combine per-city cohort retention dynamically from weekly_retention.json
  const retentionSeries = useMemo(() => {
    const useAll = selectedCities.length === CITY_ORDER.length;
    if (useAll && weeklyRetention.seriesByCity.all) {
      return weeklyRetention.seriesByCity.all;
    }
    const base = [0, 1, 2, 3, 4].map((wk) => {
      let cohortSize = 0;
      let retainedUsers = 0;
      for (const city of selectedCities) {
        const pt = weeklyRetention.seriesByCity[city]?.find((p) => p.weeksLater === wk);
        if (pt) {
          cohortSize += pt.cohortSize;
          retainedUsers += pt.retainedUsers;
        }
      }
      return {
        weeksLater: wk,
        label: `Week ${wk}`,
        cohortSize,
        retainedUsers,
        retentionPct: cohortSize > 0 ? Number(((100 * retainedUsers) / cohortSize).toFixed(2)) : 0,
      };
    });
    return base;
  }, [selectedCities, weeklyRetention]);

  const cityHabitRows = useMemo(() => {
    const cities = CITY_ORDER.filter((c) => selectedCities.includes(c));
    return cities
      .map((city) => {
        const cityCells = filteredCells.filter((c) => c.city === city);
        const total = cityCells.reduce((s, c) => s + c.users, 0);
        if (total === 0) return null;
        const active = cityCells.reduce((s, c) => s + c.activeNightUsers, 0);
        const repeaters = cityCells.reduce((s, c) => s + c.repeatNightUsers, 0);
        const nightSum = cityCells.reduce((s, c) => s + c.night_orders.sum, 0);
        const daySum = cityCells.reduce((s, c) => s + c.day_orders.sum, 0);
        const cmAllSum = cityCells.reduce((s, c) => s + c.cm_all.sum, 0);
        return {
          city,
          assignedUsers: total,
          activeNightUsers: active,
          triedPct: (100 * active) / total,
          repeatRatePct: active > 0 ? (100 * repeaters) / active : 0,
          avgNightOrdersPerUser: nightSum / total,
          avgDayOrdersPerUser: daySum / total,
          avgCmAll: cmAllSum / total,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [filteredCells, selectedCities]);

  const week1Retention = retentionSeries.find((p) => p.weeksLater === 1)?.retentionPct ?? 0;
  const week4Retention = retentionSeries.find((p) => p.weeksLater === 4)?.retentionPct ?? 0;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          hero
          staggerIndex={0}
          label="Night repeat rate"
          value={summary.activeNightUsers > 0 ? formatPct(summary.overallRepeatRatePct) : '—'}
          accentNote={`${formatCount(summary.repeatNightUsers)} repeaters`}
          accentTone="positive"
          sublabel={`of ${formatCount(summary.activeNightUsers)} night users`}
          icon={<Repeat className="h-4 w-4" />}
          footer="Share of night customers placing 2 or more night orders"
        />

        <KpiCard
          staggerIndex={1}
          label="Assigned users"
          value={formatCount(summary.totalUsers)}
          accentNote={`${formatCount(summary.activeNightUsers)} tried night`}
          icon={<Users className="h-4 w-4" />}
          footer="Computed from compact sufficient-statistic aggregates (no PII)"
        />

        <KpiCard
          staggerIndex={2}
          label="Share who tried night"
          value={summary.totalUsers > 0 ? formatPct(summary.overallTriedNightPct) : '—'}
          accentNote={formatPct(summary.free.triedNightPct, 1)}
          sublabel={`free vs ${formatPct(summary.control.triedNightPct, 1)} control`}
          icon={<Activity className="h-4 w-4" />}
          footer="At least 1 night order placed since launch"
        />

        <KpiCard
          staggerIndex={3}
          label="Night orders per active user"
          value={
            summary.activeNightUsers > 0
              ? summary.avgNightOrdersPerActiveUser.toFixed(2)
              : '—'
          }
          accentNote={`${formatCount(summary.totalNightOrders)} night orders`}
          icon={<ShoppingCart className="h-4 w-4" />}
          footer="Conditional on ≥1 night order since launch"
        />
      </div>

      {/* Charts Row 1: Order Frequency Buckets + Dynamic Weekly Cohort Retention */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-7"
          title="Night order frequency among active night users"
          subtitle="Count of assigned users placing 1, 2–3, 4–6, or 7+ night orders since launch"
          summary={`Night order frequency distribution for ${formatCount(
            summary.activeNightUsers
          )} active night users, with ${formatPct(
            summary.overallRepeatRatePct
          )} repeat rate (2 or more night orders).`}
          isEmpty={summary.activeNightUsers === 0}
          emptyTitle="No active night customers"
          emptyMessage="Select at least one city with post-launch night orders to view frequency buckets."
          onEmptyAction={onResetFilters}
          footnote="Source: experiment_summary.json (generated from raw orders by scripts/buildData.ts)."
        >
          <div className="h-[285px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={buckets}
                margin={{ top: 10, right: 12, left: -4, bottom: 4 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(126, 34, 59, 0.05)' }}
                  content={
                    <ChartTooltip
                      labelFormatter={(label) => `${label} night orders`}
                      valueFormatter={(val) => `${formatCount(val)} users`}
                      definition="Distribution of total post-launch night orders (00:00–04:00 IST) placed per active night user."
                      hint="Use legend buttons below to filter by arm"
                    />
                  }
                />
                <Bar
                  dataKey="control"
                  name="Control (₹25 fee)"
                  fill={CHART_COLORS.day}
                  fillOpacity={experimentGroup === 'free_delivery' ? 0.2 : 1}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={!reducedMotion}
                  animationDuration={440}
                  animationEasing="ease-out"
                />
                <Bar
                  dataKey="free"
                  name="Free delivery"
                  fill={CHART_COLORS.night}
                  fillOpacity={experimentGroup === 'control' ? 0.2 : 1}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={!reducedMotion}
                  animationDuration={440}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] text-[#5C4348]">
            <button
              type="button"
              onClick={() => onChangeExperimentGroup('control')}
              aria-pressed={experimentGroup === 'control'}
              className={`inline-flex items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-white/75 ${
                experimentGroup === 'control' ? 'bg-white font-semibold text-[#211216] shadow-xs' : ''
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS.day }} />
              <span>Control (₹25 night fee)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeExperimentGroup('free_delivery')}
              aria-pressed={experimentGroup === 'free_delivery'}
              className={`inline-flex items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-white/75 ${
                experimentGroup === 'free_delivery' ? 'bg-white font-semibold text-[#7E223B] shadow-xs' : ''
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS.night }} />
              <span>Free delivery</span>
            </button>
          </div>
        </ChartCard>

        <ChartCard
          className="xl:col-span-5"
          title="Weekly night user retention"
          subtitle={`Filtered cohort (n = ${formatCount(
            retentionSeries[0]?.cohortSize ?? 0
          )}) · started by week of 19 Oct 2026`}
          summary={`Weekly retention curve from Week 0 to Week 4 for ${formatCount(
            retentionSeries[0]?.cohortSize ?? 0
          )} users, retaining ${formatPct(week1Retention, 1)} at Week 1 and ${formatPct(
            week4Retention,
            1
          )} at Week 4.`}
          isEmpty={(retentionSeries[0]?.cohortSize ?? 0) === 0}
          emptyTitle="No cohort retention data"
          emptyMessage="No cohort members match the selected cities."
          onEmptyAction={onResetFilters}
          footnote="Source: weekly_retention.json · City filter updates cohort size and retention dynamically."
        >
          <div className="h-[285px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={retentionSeries}
                margin={{ top: 14, right: 16, left: -10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 105]}
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(val) => formatPct(val, 2)}
                      footerFormatter={(payload) => {
                        const pt = payload[0]?.payload as
                          | { retainedUsers?: number; cohortSize?: number }
                          | undefined;
                        if (
                          !pt ||
                          typeof pt.retainedUsers !== 'number' ||
                          typeof pt.cohortSize !== 'number'
                        ) {
                          return null;
                        }
                        return `${formatCount(pt.retainedUsers)} / ${formatCount(
                          pt.cohortSize
                        )} users retained`;
                      }}
                      definition="Share of first-time night users (who started by week of 19 Oct 2026) placing at least 1 night order N weeks later. City-level only."
                    />
                  }
                />
                <Line
                  type="monotone"
                  dataKey="retentionPct"
                  name="Active retention"
                  stroke={CHART_COLORS.night}
                  strokeWidth={2.5}
                  dot={{ r: 5, fill: CHART_COLORS.night, strokeWidth: 2, stroke: '#fff' }}
                  activeDot={{ r: 6 }}
                  isAnimationActive={!reducedMotion}
                  animationDuration={460}
                  animationEasing="ease-out"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-[12px] text-[#5C4348]">
            Week 1 to Week 4 active retention holds at{' '}
            <strong className="font-mono-num">
              {formatPct(week4Retention, 1)}–{formatPct(week1Retention, 1)}
            </strong>{' '}
            for selected {selectedCities.length === 1 ? 'city' : 'cities'}.
          </p>
        </ChartCard>
      </div>

      {/* City Engagement Table */}
      <ChartCard
        title="Customer habit summary by city"
        subtitle="Strict assigned-user grain · Includes users with zero post-launch orders"
        isEmpty={cityHabitRows.length === 0}
        emptyTitle="No city habit records"
        onEmptyAction={onResetFilters}
        footnote={`Post-launch city comparison covers ${cityBreakdown.length} selected ${
          cityBreakdown.length === 1 ? 'market' : 'markets'
        }. Margin shown before fixed night store overhead.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#44222A]/12 text-[11.5px] font-medium text-[#7A6166]">
                <th className="py-2.5 pr-3">City</th>
                <th className="px-3 py-2.5 text-right">Assigned users</th>
                <th className="px-3 py-2.5 text-right">Active night</th>
                <th className="px-3 py-2.5 text-right">Tried night %</th>
                <th className="px-3 py-2.5 text-right">Repeat rate %</th>
                <th className="px-3 py-2.5 text-right">Night / user</th>
                <th className="px-3 py-2.5 text-right">Day / user</th>
                <th className="pl-3 py-2.5 text-right">CM all / user</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#44222A]/8">
              {cityHabitRows.map((row) => {
                const isHl = highlightedCity === row.city;
                const isOnly = selectedCities.length === 1 && selectedCities[0] === row.city;
                return (
                  <tr
                    key={row.city}
                    onMouseEnter={() => onHighlightCity(row.city)}
                    onMouseLeave={() => onHighlightCity(null)}
                    className={`transition-colors ${
                      isHl ? 'bg-white/65' : 'hover:bg-white/45'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() => onToggleCityExclusive(row.city)}
                        aria-pressed={isOnly}
                        className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${
                          isOnly
                            ? 'bg-[#7E223B] text-white'
                            : 'text-[#241418] hover:bg-[#7E223B]/10 hover:text-[#7E223B]'
                        }`}
                      >
                        {row.city}
                      </button>
                    </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                    {formatCount(row.assignedUsers)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#241418]">
                    {formatCount(row.activeNightUsers)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                    {formatPct(row.triedPct, 2)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right font-semibold text-[#245C42]">
                    {formatPct(row.repeatRatePct, 2)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#241418]">
                    {row.avgNightOrdersPerUser.toFixed(3)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                    {row.avgDayOrdersPerUser.toFixed(2)}
                  </td>
                  <td className="font-mono-num pl-3 py-3 text-right text-[#241418]">
                    {formatINR(row.avgCmAll)}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>
  );
}
