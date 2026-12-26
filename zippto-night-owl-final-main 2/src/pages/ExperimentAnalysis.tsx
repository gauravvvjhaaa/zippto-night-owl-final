import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts';
import { FlaskConical, TrendingUp, Moon, IndianRupee, Info } from 'lucide-react';
import {
  CityName,
  CostSheet,
  DailyStoreRow,
  ExperimentGroupFilter,
  ExperimentSummaryCell,
  StoreDimension,
} from '../types/analytics';
import {
  computeCityAllocationBalance,
  computeCityExperimentBreakdown,
  computeControlFeeScenario,
  computeExperimentSummary,
  computeWeeklyExperimentComparison,
} from '../data/experimentMetrics';
import { CHART_COLORS } from '../data/constants';
import { KpiCard } from '../components/KpiCard';
import { ChartCard } from '../components/ChartCard';
import { ChartTooltip } from '../components/ChartTooltip';
import {
  formatCount,
  formatINR,
  formatINRCompact,
  formatPct,
  formatSignedDecimal,
} from '../utils/format';
import { formatPValue } from '../utils/stats';

interface ExperimentAnalysisProps {
  filteredCells: ExperimentSummaryCell[];
  dailyStore: DailyStoreRow[];
  selectedCities: CityName[];
  experimentGroup: ExperimentGroupFilter;
  stores: StoreDimension[];
  costSheet: CostSheet;
  highlightedCity: CityName | null;
  onHighlightCity: (city: CityName | null) => void;
  onToggleCityExclusive: (city: CityName) => void;
  onChangeExperimentGroup: (group: ExperimentGroupFilter) => void;
  onShowBothArms: () => void;
  onResetFilters?: () => void;
  reducedMotion?: boolean;
}

export function ExperimentAnalysis({
  filteredCells,
  dailyStore,
  selectedCities,
  experimentGroup,
  stores,
  costSheet,
  highlightedCity,
  onHighlightCity,
  onToggleCityExclusive,
  onChangeExperimentGroup,
  onShowBothArms,
  onResetFilters,
  reducedMotion = false,
}: ExperimentAnalysisProps) {
  const isSingleArm = experimentGroup !== 'all';
  const summary = useMemo(() => computeExperimentSummary(filteredCells), [filteredCells]);
  const allocation = useMemo(
    () => computeCityAllocationBalance(filteredCells, selectedCities),
    [filteredCells, selectedCities]
  );
  const cityRows = useMemo(
    () => computeCityExperimentBreakdown(filteredCells, selectedCities),
    [filteredCells, selectedCities]
  );
  const weeklyNovelty = useMemo(
    () =>
      isSingleArm
        ? []
        : computeWeeklyExperimentComparison(dailyStore, filteredCells, selectedCities),
    [dailyStore, filteredCells, selectedCities, isSingleArm]
  );
  const scenarios = useMemo(
    () =>
      computeControlFeeScenario(
        filteredCells,
        selectedCities,
        stores,
        costSheet.night_store_cost_per_store_per_night_inr,
        56
      ),
    [filteredCells, selectedCities, stores, costSheet.night_store_cost_per_store_per_night_inr]
  );

  const marginComparison = useMemo(
    () => [
      {
        group: 'Control (₹25 fee)',
        cmAll: Number(summary.control.cmAllPerUser.toFixed(2)),
        cmNight: Number(summary.control.cmNightPerUser.toFixed(2)),
        fill: CHART_COLORS.day,
      },
      {
        group: 'Free delivery',
        cmAll: Number(summary.free.cmAllPerUser.toFixed(2)),
        cmNight: Number(summary.free.cmNightPerUser.toFixed(2)),
        fill: CHART_COLORS.night,
      },
    ],
    [summary]
  );

  const totalActualScenario = scenarios.reduce((s, r) => s + r.actualMargin8Weeks, 0);
  const totalControlScenario = scenarios.reduce((s, r) => s + r.scenarioMargin8Weeks, 0);

  const ittEffects = [
    {
      label: 'Night orders / assigned user',
      role: 'Primary' as const,
      controlMean: summary.control.nightPerUser.toFixed(4),
      freeMean: summary.free.nightPerUser.toFixed(4),
      diffText: formatSignedDecimal(summary.nightOrdersCi.diff, 5),
      ciText: `${formatSignedDecimal(summary.nightOrdersCi.low, 5)} to ${formatSignedDecimal(
        summary.nightOrdersCi.high,
        5
      )}`,
      df: summary.nightOrdersCi.df,
      rawP: summary.nightOrdersCi.pValue,
      holmP: null as number | null,
      significant: summary.nightOrdersCi.significant,
      tone: 'positive' as const,
      note: 'Pre-specified primary demand outcome · volume lifts under free delivery',
    },
    {
      label: 'Night CM / assigned user',
      role: 'Secondary' as const,
      controlMean: formatINR(summary.control.cmNightPerUser),
      freeMean: formatINR(summary.free.cmNightPerUser),
      diffText: formatINR(summary.cmNightCi.diff),
      ciText: `${formatINR(summary.cmNightCi.low)} to ${formatINR(summary.cmNightCi.high)}`,
      df: summary.cmNightCi.df,
      rawP: summary.cmNightCi.pValue,
      holmP: summary.secondaryHolm.cmNightAdjustedP,
      significant: summary.secondaryHolm.cmNightSignificant,
      tone: summary.cmNightCi.diff < 0 ? ('negative' as const) : ('positive' as const),
      note: 'Secondary financial outcome (before fixed store cost) · fee waiver erodes profit',
    },
    {
      label: 'All-order CM / assigned user',
      role: 'Secondary' as const,
      controlMean: formatINR(summary.control.cmAllPerUser),
      freeMean: formatINR(summary.free.cmAllPerUser),
      diffText: formatINR(summary.marginCi.diff),
      ciText: `${formatINR(summary.marginCi.low)} to ${formatINR(summary.marginCi.high)}`,
      df: summary.marginCi.df,
      rawP: summary.marginCi.pValue,
      holmP: summary.secondaryHolm.cmAllAdjustedP,
      significant: summary.secondaryHolm.cmAllSignificant,
      tone: summary.marginCi.diff < 0 ? ('negative' as const) : ('positive' as const),
      note: 'Secondary financial outcome (before fixed store cost) · total margin diluted',
    },
  ];

  const firstWeek = weeklyNovelty[0] ?? null;
  const lastWeek = weeklyNovelty.length > 0 ? weeklyNovelty[weeklyNovelty.length - 1] : null;

  return (
    <div className="space-y-6">
      {/* Single-arm honesty banner */}
      {isSingleArm && (
        <div
          role="alert"
          className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#7E223B]/25 px-5 py-3.5 text-[12.5px] text-[#4A3438]"
        >
          <p className="flex items-start gap-2 leading-snug">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#7E223B]" aria-hidden="true" />
            <span>
              <strong>Single experiment arm selected ({experimentGroup === 'control' ? 'Control ₹25 fee' : 'Free delivery'}):</strong>{' '}
              Welch–Satterthwaite two-sample confidence intervals, p-values, and counterfactual comparisons require both arms.
            </span>
          </p>
          <button
            type="button"
            onClick={onShowBothArms}
            className="btn-press rounded-lg bg-[#7E223B] px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#64192E]"
          >
            Show both arms
          </button>
        </div>
      )}

      {/* ITT framing banner */}
      <div className="glass-panel rounded-[20px] px-5 py-3.5 text-[12.5px] leading-relaxed text-[#4A3438]">
        <strong className="text-[#241418]">Intention-to-treat (ITT) basis:</strong>{' '}
        All effects divide by every assigned user—including users with zero orders (
        <span className="font-mono-num font-medium">n = {formatCount(summary.free.users)}</span>{' '}
        free delivery,{' '}
        <span className="font-mono-num font-medium">n = {formatCount(summary.control.users)}</span>{' '}
        control). Confidence intervals and two-sided p-values use exact Welch–Satterthwaite
        degrees of freedom. Higher order volume does not mean higher profitability: free delivery
        lifts night orders, but reduces both night and total contribution margin per assigned user.
      </div>

      {/* KPI Cards: Primary Demand Outcome + Secondary Financial Outcomes + Sample */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          hero
          staggerIndex={0}
          label="Primary: Night orders / user lift"
          value={`${summary.liftPct >= 0 ? '+' : '−'}${Math.abs(summary.liftPct).toFixed(2)}%`}
          accentNote={`${formatSignedDecimal(summary.nightOrdersCi.diff, 4)} / user`}
          accentTone={summary.nightOrdersCi.significant ? 'positive' : 'neutral'}
          sublabel={summary.nightOrdersCi.significant ? 'p < 0.05' : 'p ≥ 0.05'}
          icon={<TrendingUp className="h-4 w-4" />}
          footer={`95% CI: ${formatSignedDecimal(
            summary.nightOrdersCi.low,
            4
          )} to ${formatSignedDecimal(summary.nightOrdersCi.high, 4)} · p = ${formatPValue(
            summary.nightOrdersCi.pValue
          )}`}
        />

        <KpiCard
          staggerIndex={1}
          label="Secondary: Night CM / user"
          value={formatINR(summary.cmNightCi.diff)}
          accentNote={
            summary.secondaryHolm.cmNightSignificant
              ? 'Holm p < 0.05'
              : 'Not sig. (Holm p ≥ 0.05)'
          }
          accentTone={summary.cmNightCi.diff < 0 ? 'negative' : 'positive'}
          icon={<Moon className="h-4 w-4" />}
          footer={`Raw p = ${formatPValue(summary.cmNightCi.pValue)} · Holm p = ${formatPValue(
            summary.secondaryHolm.cmNightAdjustedP
          )}`}
        />

        <KpiCard
          staggerIndex={2}
          label="Secondary: All-order CM / user"
          value={formatINR(summary.marginCi.diff)}
          accentNote={
            summary.secondaryHolm.cmAllSignificant
              ? 'Holm p < 0.05'
              : 'Not sig. (Holm p ≥ 0.05)'
          }
          accentTone={summary.marginCi.diff < 0 ? 'negative' : 'positive'}
          icon={<IndianRupee className="h-4 w-4" />}
          footer={`Raw p = ${formatPValue(summary.marginCi.pValue)} · Holm p = ${formatPValue(
            summary.secondaryHolm.cmAllAdjustedP
          )}`}
        />

        <KpiCard
          staggerIndex={3}
          label="Assigned sample (ITT)"
          value={formatCount(summary.totalUsers)}
          accentNote={`${formatCount(summary.free.users)} free`}
          sublabel={`${formatCount(summary.control.users)} control`}
          icon={<FlaskConical className="h-4 w-4" />}
          footer={`Tried night: ${formatPct(summary.free.triedNightPct, 2)} free vs ${formatPct(
            summary.control.triedNightPct,
            2
          )} ctrl`}
        />
      </div>

      {/* Primary & Secondary Welch–Satterthwaite ITT Effects Table */}
      <ChartCard
        title="Primary & secondary intention-to-treat outcomes (Welch–Satterthwaite 95% CI)"
        subtitle={`Free delivery (n = ${formatCount(
          summary.free.users
        )}) minus Control ₹25 fee (n = ${formatCount(
          summary.control.users
        )}) · Secondary financial outcomes Holm–Bonferroni adjusted (m = ${
          summary.secondaryHolm.familySize
        })`}
        isEmpty={summary.totalUsers === 0}
        emptyTitle="No experiment users in selection"
        onEmptyAction={onResetFilters}
        footnote="Night orders per assigned user is evaluated as the single primary outcome at two-sided α = 0.05. The two financial margin tests are secondary outcomes adjusted via step-down Holm–Bonferroni (m = 2) to control family-wise error rate. Margins are before fixed night store cost."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#44222A]/12 text-[11.5px] font-medium text-[#7A6166]">
                <th className="py-2.5 pr-3">Outcome (ITT)</th>
                <th className="px-2.5 py-2.5">Role</th>
                <th className="px-2.5 py-2.5 text-right">Control mean</th>
                <th className="px-2.5 py-2.5 text-right">Free mean</th>
                <th className="px-2.5 py-2.5 text-right">Effect (Free − Ctrl)</th>
                <th className="px-2.5 py-2.5 text-right">95% CI</th>
                <th className="px-2.5 py-2.5 text-right">Raw p</th>
                <th className="px-2.5 py-2.5 text-right">Holm-adj p</th>
                <th className="pl-2.5 py-2.5 text-right">Result (α = 0.05)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#44222A]/8">
              {ittEffects.map((row) => (
                <tr key={row.label} className="transition-colors hover:bg-white/45">
                  <td className="py-3 pr-3">
                    <p className="font-medium text-[#241418]">{row.label}</p>
                    <p className="text-[11px] text-[#7A6166]">{row.note}</p>
                  </td>
                  <td className="px-2.5 py-3 text-[11.5px] font-semibold">
                    <span
                      className={
                        row.role === 'Primary' ? 'text-[#241418]' : 'text-[#7A6166]'
                      }
                    >
                      {row.role}
                    </span>
                  </td>
                  <td className="font-mono-num px-2.5 py-3 text-right text-[#5C4348]">
                    {row.controlMean}
                  </td>
                  <td className="font-mono-num px-2.5 py-3 text-right text-[#241418]">
                    {row.freeMean}
                  </td>
                  <td
                    className={`font-mono-num px-2.5 py-3 text-right font-semibold ${
                      row.tone === 'negative' ? 'text-[#8C1D38]' : 'text-[#245C42]'
                    }`}
                  >
                    {row.diffText}
                  </td>
                  <td className="font-mono-num px-2.5 py-3 text-right text-[#4A3438]">
                    {row.ciText}
                  </td>
                  <td className="font-mono-num px-2.5 py-3 text-right text-[#241418]">
                    {formatPValue(row.rawP)}
                  </td>
                  <td className="font-mono-num px-2.5 py-3 text-right font-medium text-[#241418]">
                    {row.holmP !== null ? formatPValue(row.holmP) : '—'}
                  </td>
                  <td className="pl-2.5 py-3 text-right text-[12px] font-medium">
                    <span
                      className={
                        row.significant
                          ? row.tone === 'negative'
                            ? 'text-[#8C1D38]'
                            : 'text-[#245C42]'
                          : 'text-[#7A6166]'
                      }
                    >
                      {row.significant ? 'Significant' : 'Not significant'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>

      {/* Weekly Treatment vs Control Novelty Check */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-6"
          title="Weekly night orders / user (novelty check)"
          subtitle={
            firstWeek && lastWeek && firstWeek.liftPct !== null && lastWeek.liftPct !== null
              ? `Lift moves from ${firstWeek.liftPct >= 0 ? '+' : '−'}${Math.abs(
                  firstWeek.liftPct
                ).toFixed(2)}% in Wk ${firstWeek.weekNumber} to ${
                  lastWeek.liftPct >= 0 ? '+' : '−'
                }${Math.abs(lastWeek.liftPct).toFixed(2)}% in Wk ${lastWeek.weekNumber}`
              : 'Weekly post-launch night orders per assigned user by arm (Weeks 9–16)'
          }
          summary={
            firstWeek && lastWeek && firstWeek.liftPct !== null && lastWeek.liftPct !== null
              ? `Weekly comparison shows a sharp decay consistent with novelty: free delivery lifts night orders per assigned user by ${firstWeek.liftPct.toFixed(
                  2
                )}% in Week ${firstWeek.weekNumber} versus ${lastWeek.liftPct.toFixed(
                  2
                )}% in Week ${lastWeek.weekNumber}.`
              : 'Weekly comparison requires both experiment arms selected.'
          }
          isEmpty={weeklyNovelty.length === 0}
          emptyTitle={
            isSingleArm
              ? 'Both arms required for weekly comparison'
              : 'No weekly experiment data'
          }
          onEmptyAction={isSingleArm ? onShowBothArms : onResetFilters}
          footnote="Combines weekly daily_store.csv night order totals with fixed randomized assigned-user counts from experiment_summary.json. Because daily_store.csv lacks user-level weekly variance (sumSq), weekly Welch CIs and p-values are not shown."
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={weeklyNovelty}
                margin={{ top: 14, right: 16, left: -4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="weekNumber"
                  tickFormatter={(w: number) => `Wk ${w}`}
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => v.toFixed(3)}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(val) => `${val.toFixed(4)} / user`}
                      footerFormatter={(payload) => {
                        const row = payload[0]?.payload as { liftPct?: number | null } | undefined;
                        if (row?.liftPct === null || row?.liftPct === undefined) return null;
                        return `Weekly lift: ${row.liftPct >= 0 ? '+' : '−'}${Math.abs(
                          row.liftPct
                        ).toFixed(2)}%`;
                      }}
                      definition="Weekly aggregate night orders divided by fixed randomized assigned users per arm."
                    />
                  }
                />
                <Line
                  type="monotone"
                  dataKey="freeOrdersPerUser"
                  name="Free delivery"
                  stroke={CHART_COLORS.night}
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: CHART_COLORS.night }}
                  isAnimationActive={!reducedMotion}
                />
                <Line
                  type="monotone"
                  dataKey="controlOrdersPerUser"
                  name="Control (₹25 fee)"
                  stroke={CHART_COLORS.day}
                  strokeWidth={2.2}
                  strokeDasharray="5 4"
                  dot={{ r: 3.5, fill: CHART_COLORS.day }}
                  isAnimationActive={!reducedMotion}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-5 text-[12px] text-[#5C4348]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: CHART_COLORS.night }} />
              <span>Free delivery</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: CHART_COLORS.day }} />
              <span>Control (₹25 fee)</span>
            </div>
          </div>
        </ChartCard>

        <ChartCard
          className="xl:col-span-6"
          title="Weekly lift % & night CM gap (novelty check)"
          subtitle="Observed post-launch week-by-week treatment minus control (Weeks 9–16)"
          summary="Week-by-week table comparing control and free delivery night orders per assigned user, lift %, and variable night contribution margin difference per user."
          isEmpty={weeklyNovelty.length === 0}
          emptyTitle={
            isSingleArm
              ? 'Both arms required for weekly comparison'
              : 'No weekly experiment data'
          }
          onEmptyAction={isSingleArm ? onShowBothArms : onResetFilters}
          footnote="Variable night CM excludes ₹2,300/store-night fixed overhead. Totals reconcile directly to the 8-week night order counts in experiment_summary.json."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#44222A]/12 text-[11px] font-medium text-[#7A6166]">
                  <th className="py-2 pr-2">Week</th>
                  <th className="px-2 py-2 text-right">Ctrl / user</th>
                  <th className="px-2 py-2 text-right">Free / user</th>
                  <th className="px-2 py-2 text-right">Lift %</th>
                  <th className="pl-2 py-2 text-right">Var CM Δ / user</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#44222A]/8">
                {weeklyNovelty.map((row) => (
                  <tr key={row.weekStart} className="transition-colors hover:bg-white/45">
                    <td className="py-2.5 pr-2 font-medium text-[#241418]">{row.label}</td>
                    <td className="font-mono-num px-2 py-2.5 text-right text-[#5C4348]">
                      {row.controlOrdersPerUser.toFixed(4)}
                    </td>
                    <td className="font-mono-num px-2 py-2.5 text-right text-[#241418]">
                      {row.freeOrdersPerUser.toFixed(4)}
                    </td>
                    <td
                      className={`font-mono-num px-2 py-2.5 text-right font-semibold ${
                        row.liftPct !== null && row.liftPct > 0
                          ? 'text-[#245C42]'
                          : 'text-[#8C1D38]'
                      }`}
                    >
                      {row.liftPct !== null
                        ? `${row.liftPct >= 0 ? '+' : '−'}${Math.abs(row.liftPct).toFixed(2)}%`
                        : 'N/A'}
                    </td>
                    <td
                      className={`font-mono-num pl-2 py-2.5 text-right font-medium ${
                        row.cmDiffPerUser < 0 ? 'text-[#8C1D38]' : 'text-[#245C42]'
                      }`}
                    >
                      {formatINR(row.cmDiffPerUser)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      </div>

      {/* Pre-Period Balance & City Treatment Allocation */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-5"
          title="Pre-period randomization balance"
          subtitle="Pre-launch orders per assigned user (before 28 Sep 2026)"
          isEmpty={summary.totalUsers === 0}
          footnote="A standardized mean difference (SMD) near 0 and p ≥ 0.05 indicate balanced pre-treatment demand across groups."
        >
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-2 divide-x divide-[#44222A]/[0.09] border-b border-[#44222A]/[0.09] pb-4">
              <div className="pr-4">
                <p className="text-[11px] font-medium text-[#755C61]">
                  Control (n = {formatCount(summary.control.users)})
                </p>
                <p className="mt-1 font-mono-num text-[21px] font-semibold tracking-[-0.02em] text-[#211216]">
                  {summary.control.prePerUser.toFixed(4)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#664D52]">pre-orders / user</p>
              </div>
              <div className="pl-4">
                <p className="text-[11px] font-medium text-[#755C61]">
                  Free delivery (n = {formatCount(summary.free.users)})
                </p>
                <p className="mt-1 font-mono-num text-[21px] font-semibold tracking-[-0.02em] text-[#211216]">
                  {summary.free.prePerUser.toFixed(4)}
                </p>
                <p className="mt-0.5 text-[11px] text-[#664D52]">pre-orders / user</p>
              </div>
            </div>

            <div className="divide-y divide-[#44222A]/[0.08]">
              <div className="flex items-center justify-between py-2.5 text-[12px]">
                <span className="text-[#584045]">Difference (Free − Control)</span>
                <span className="font-mono-num font-medium text-[#211216]">
                  {formatSignedDecimal(summary.preOrdersBalanceTest.diff, 4)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5 text-[12px]">
                <span className="text-[#584045]">95% Welch CI</span>
                <span className="font-mono-num text-[#211216]">
                  {formatSignedDecimal(summary.preOrdersBalanceTest.low, 4)} to{' '}
                  {formatSignedDecimal(summary.preOrdersBalanceTest.high, 4)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5 text-[12px]">
                <span className="text-[#584045]">Standardized mean difference (SMD)</span>
                <span className="font-mono-num font-medium text-[#211216]">
                  {formatSignedDecimal(summary.preOrdersBalanceTest.smd, 4)}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5 text-[12px]">
                <span className="text-[#584045]">Two-sided Welch p-value</span>
                <span className="font-mono-num font-medium text-[#211216]">
                  {formatPValue(summary.preOrdersBalanceTest.pValue)} (
                  {summary.preOrdersBalanceTest.significant ? 'imbalance' : 'balanced'})
                </span>
              </div>
            </div>
          </div>
        </ChartCard>

        <ChartCard
          className="xl:col-span-7"
          title="Treatment allocation by city"
          subtitle={
            allocation.rows.length >= 2
              ? `Chi-square independence test: χ² = ${allocation.chiSquare.toFixed(
                  3
                )}, df = ${allocation.df}, p = ${formatPValue(allocation.pValue)} (${
                  allocation.imbalanced ? 'imbalanced' : 'balanced'
                })`
              : 'Single-city allocation split across assigned users'
          }
          isEmpty={allocation.rows.length === 0}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-[#44222A]/12 text-[11.5px] font-medium text-[#7A6166]">
                  <th className="py-2.5 pr-3">City</th>
                  <th className="px-3 py-2.5 text-right">Control (n)</th>
                  <th className="px-3 py-2.5 text-right">Free delivery (n)</th>
                  <th className="px-3 py-2.5 text-right">Total (n)</th>
                  <th className="pl-3 py-2.5 text-right">Free share %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#44222A]/8">
                {allocation.rows.map((row) => (
                  <tr key={row.city} className="transition-colors hover:bg-white/45">
                    <td className="py-3 pr-3 font-medium text-[#241418]">{row.city}</td>
                    <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                      {formatCount(row.controlUsers)}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right text-[#241418]">
                      {formatCount(row.freeUsers)}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                      {formatCount(row.totalUsers)}
                    </td>
                    <td className="font-mono-num pl-3 py-3 text-right font-medium text-[#241418]">
                      {formatPct(row.freeSharePct, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>
      </div>

      {/* Charts Row: All-order & Night Margin Comparison + Control-fee Scenario */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-6"
          title="Contribution margin per assigned user"
          subtitle="All post-launch orders vs night-only orders, before fixed night store overhead"
          summary={`Intention-to-treat contribution margin per assigned user: Control ₹25 fee earns ${formatINR(
            summary.control.cmAllPerUser
          )} all-order and ${formatINR(
            summary.control.cmNightPerUser
          )} night CM; Free delivery earns ${formatINR(
            summary.free.cmAllPerUser
          )} all-order and ${formatINR(summary.free.cmNightPerUser)} night CM.`}
          isEmpty={summary.totalUsers === 0}
          emptyTitle="No experiment margins to compare"
          onEmptyAction={onResetFilters}
          footnote="Free delivery increases night order frequency but lowers contribution margin per assigned user on both night and total orders."
        >
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={marginComparison}
                margin={{ top: 14, right: 16, left: -2, bottom: 4 }}
                barGap={8}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="group"
                  tick={{ fontSize: 12, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => (v < 0 ? `−₹${Math.abs(v)}` : `₹${v}`)}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(126, 34, 59, 0.05)' }}
                  content={
                    <ChartTooltip
                      valueFormatter={(val) => formatINR(val)}
                      footerFormatter={(payload) => {
                        const group = payload[0]?.payload?.group;
                        return group === 'Free delivery'
                          ? `n = ${formatCount(summary.free.users)} assigned users`
                          : `n = ${formatCount(summary.control.users)} assigned users`;
                      }}
                      definition="Intention-to-treat contribution margin per assigned user (including zero-order users), before fixed dark-store overhead."
                      hint="Click bar to filter this experiment arm"
                    />
                  }
                />
                <Bar
                  dataKey="cmAll"
                  name="All-order CM / user"
                  radius={[7, 7, 0, 0]}
                  maxBarSize={44}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={440}
                  animationEasing="ease-out"
                  onClick={(data) => {
                    const g = (data as { group?: string })?.group;
                    if (g === 'Free delivery') onChangeExperimentGroup('free_delivery');
                    else if (g === 'Control (₹25 fee)') onChangeExperimentGroup('control');
                  }}
                >
                  {marginComparison.map((entry) => (
                    <Cell
                      key={`${entry.group}-all`}
                      fill={entry.fill}
                      fillOpacity={
                        experimentGroup === 'all' ||
                        (experimentGroup === 'control' && entry.group === 'Control (₹25 fee)') ||
                        (experimentGroup === 'free_delivery' && entry.group === 'Free delivery')
                          ? 1
                          : 0.28
                      }
                    />
                  ))}
                </Bar>
                <Bar
                  dataKey="cmNight"
                  name="Night CM / user"
                  fill={CHART_COLORS.charcoal}
                  radius={[7, 7, 0, 0]}
                  maxBarSize={44}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={440}
                  animationEasing="ease-out"
                  onClick={(data) => {
                    const g = (data as { group?: string })?.group;
                    if (g === 'Free delivery') onChangeExperimentGroup('free_delivery');
                    else if (g === 'Control (₹25 fee)') onChangeExperimentGroup('control');
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          className="xl:col-span-6"
          title="Control-fee rollout scenario (8 weeks)"
          subtitle="Estimated night profit/loss if all assigned users behaved like the ₹25 control group"
          summary={`8-week night profitability scenario comparing ${formatINRCompact(
            totalActualScenario
          )} actual mixed test against ${formatINRCompact(
            totalControlScenario
          )} if all users faced the ₹25 control fee.`}
          isEmpty={scenarios.length === 0}
          emptyTitle="No scenario estimates available"
          onEmptyAction={onResetFilters}
          footnote={`Selected cities total: ${formatINRCompact(
            totalActualScenario
          )} actual vs ${formatINRCompact(totalControlScenario)} under ₹25 fee across all users.`}
        >
          <div className="h-[265px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={scenarios}
                margin={{ top: 24, right: 16, left: 4, bottom: 4 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_COLORS.grid} />
                <XAxis
                  dataKey="city"
                  tick={{ fontSize: 12, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11.5, fill: CHART_COLORS.axis }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => formatINRCompact(v)}
                />
                <ReferenceLine
                  y={0}
                  stroke="#241B1E"
                  strokeOpacity={0.55}
                  strokeDasharray="4 4"
                  label={{
                    value: 'Break-even (₹0)',
                    position: 'insideTopRight',
                    fill: '#5C4348',
                    fontSize: 10.5,
                  }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(126, 34, 59, 0.05)' }}
                  content={
                    <ChartTooltip
                      valueFormatter={(val) => formatINR(val, 0)}
                      footerFormatter={(payload) => {
                        const city = payload[0]?.payload?.city;
                        const row = scenarios.find((s) => s.city === city);
                        if (!row) return null;
                        const delta = row.scenarioMargin8Weeks - row.actualMargin8Weeks;
                        return `${delta >= 0 ? '+' : '−'}${formatINRCompact(
                          Math.abs(delta)
                        )} impact under ₹25 fee`;
                      }}
                      definition="Estimated 8-week night margin if 100% of assigned users behaved like the ₹25 control group, after fixed store-night cost."
                      hint="Click bar to filter this city globally"
                    />
                  }
                />
                <Bar
                  dataKey="actualMargin8Weeks"
                  name="Actual 8-week margin"
                  radius={[5, 5, 5, 5]}
                  maxBarSize={26}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={440}
                  animationEasing="ease-out"
                  onClick={(data) => {
                    const c = (data as { city?: CityName })?.city;
                    if (c) onToggleCityExclusive(c);
                  }}
                >
                  {scenarios.map((s) => (
                    <Cell
                      key={`act-${s.city}`}
                      fill={CHART_COLORS.nightLight}
                      fillOpacity={highlightedCity && highlightedCity !== s.city ? 0.3 : 1}
                    />
                  ))}
                </Bar>
                <Bar
                  dataKey="scenarioMargin8Weeks"
                  name="Control fee scenario"
                  radius={[5, 5, 5, 5]}
                  maxBarSize={26}
                  className="cursor-pointer"
                  isAnimationActive={!reducedMotion}
                  animationDuration={440}
                  animationEasing="ease-out"
                  onClick={(data) => {
                    const c = (data as { city?: CityName })?.city;
                    if (c) onToggleCityExclusive(c);
                  }}
                >
                  {scenarios.map((s) => (
                    <Cell
                      key={`sc-${s.city}`}
                      fill={CHART_COLORS.charcoal}
                      fillOpacity={highlightedCity && highlightedCity !== s.city ? 0.3 : 1}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-5 text-[12px] text-[#5C4348]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS.nightLight }} />
              <span>Actual (mixed test)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_COLORS.charcoal }} />
              <span>All users at ₹25 fee</span>
            </div>
          </div>
        </ChartCard>
      </div>

      {/* City-Level A/B Comparison Table */}
      <ChartCard
        title="Exploratory subgroup analyses by city (ITT)"
        subtitle={`Primary lift uses raw Welch p; secondary margin outcomes show raw / Holm-adjusted p (m = ${
          cityRows.length * 2
        }) · Exploratory — interpret cautiously alongside the pooled ITT test`}
        isEmpty={cityRows.length === 0}
        emptyTitle="No city-level experiment data"
        onEmptyAction={onResetFilters}
        footnote="Exploratory subgroup breakdown. Margin is before fixed night store cost. Zero-order assigned users are included in all denominators. Secondary Holm–Bonferroni adjustment spans both margin tests across all displayed cities."
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#44222A]/12 text-[11.5px] font-medium text-[#7A6166]">
                <th className="py-2.5 pr-3">City</th>
                <th className="px-2.5 py-2.5 text-right">Night / user (Ctrl / Free)</th>
                <th className="px-2.5 py-2.5 text-right">Primary Lift (p)</th>
                <th className="px-2.5 py-2.5 text-right">Secondary Night CM Δ (raw / Holm)</th>
                <th className="px-2.5 py-2.5 text-right">Secondary All CM Δ (raw / Holm)</th>
                <th className="pl-2.5 py-2.5 text-right">Pre balance (p)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#44222A]/8">
              {cityRows.map((row) => {
                const isOnly = selectedCities.length === 1 && selectedCities[0] === row.city;
                const isHl = highlightedCity === row.city;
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
                    <td className="font-mono-num px-2.5 py-3 text-right text-[#5C4348]">
                      {row.controlNightPerUser.toFixed(4)} / {row.freeNightPerUser.toFixed(4)}
                    </td>
                    <td
                      className={`font-mono-num px-2.5 py-3 text-right font-semibold ${
                        row.nightSignificant ? 'text-[#245C42]' : 'text-[#7A6166]'
                      }`}
                    >
                      {row.liftPct >= 0 ? '+' : '−'}
                      {Math.abs(row.liftPct).toFixed(2)}% ({formatPValue(row.nightPValue)})
                    </td>
                    <td
                      className={`font-mono-num px-2.5 py-3 text-right font-medium ${
                        row.cmNightHolmPValue < 0.05 && row.cmNightDiff < 0
                          ? 'text-[#8C1D38]'
                          : 'text-[#5C4348]'
                      }`}
                    >
                      {formatINR(row.cmNightDiff)} ({formatPValue(row.cmNightPValue)} /{' '}
                      {formatPValue(row.cmNightHolmPValue)})
                    </td>
                    <td
                      className={`font-mono-num px-2.5 py-3 text-right font-medium ${
                        row.cmHolmPValue < 0.05 && row.cmDiff < 0
                          ? 'text-[#8C1D38]'
                          : 'text-[#5C4348]'
                      }`}
                    >
                      {formatINR(row.cmDiff)} ({formatPValue(row.cmPValue)} /{' '}
                      {formatPValue(row.cmHolmPValue)})
                    </td>
                    <td className="font-mono-num pl-2.5 py-3 text-right text-[#5C4348]">
                      {row.controlPrePerUser.toFixed(2)} / {row.freePrePerUser.toFixed(2)} (
                      {formatPValue(row.prePValue)})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ChartCard>

      {/* Scenario Breakdown Table */}
      <ChartCard
        title="Counterfactual store-night break-even (₹25 fee)"
        subtitle="Projected orders per store-night if every user faced the control delivery fee"
        isEmpty={scenarios.length === 0}
        emptyTitle="No counterfactual scenario rows"
        onEmptyAction={onResetFilters}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-[#44222A]/12 text-[11.5px] font-medium text-[#7A6166]">
                <th className="py-2.5 pr-3">City</th>
                <th className="px-3 py-2.5 text-right">Night stores</th>
                <th className="px-3 py-2.5 text-right">Var CM / ctrl order</th>
                <th className="px-3 py-2.5 text-right">Scenario orders / store-night</th>
                <th className="px-3 py-2.5 text-right">Break-even orders / store-night</th>
                <th className="pl-3 py-2.5 text-right">8-week net margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#44222A]/8">
              {scenarios.map((row) => (
                <tr key={row.city} className="transition-colors hover:bg-white/45">
                  <td className="py-3 pr-3 font-medium text-[#241418]">{row.city}</td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                    {row.nightStores}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#241418]">
                    {formatINR(row.varCmPerCtrlOrder)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                    {row.scenarioOrdersPerStoreNight.toFixed(2)}
                  </td>
                  <td className="font-mono-num px-3 py-3 text-right text-[#5C4348]">
                    {row.breakevenOrdersPerStoreNight !== null
                      ? row.breakevenOrdersPerStoreNight.toFixed(2)
                      : 'N/A'}
                  </td>
                  <td
                    className={`font-mono-num pl-3 py-3 text-right font-semibold ${
                      row.scenarioMargin8Weeks < 0 ? 'text-[#8C1D38]' : 'text-[#245C42]'
                    }`}
                  >
                    {formatINR(row.scenarioMargin8Weeks, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>
  );
}
