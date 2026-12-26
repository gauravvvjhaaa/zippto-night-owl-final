import {
  CostSheet,
  DailyStoreRow,
  DashboardFilters,
  ExperimentSummaryCell,
  HourlyCityRow,
  SmartInsight,
  StoreDimension,
} from '../types/analytics';
import {
  computeCityPerformance,
  computeDaypartStats,
  countPostLaunchNights,
  getActiveNightStores,
} from './dailyStoreMetrics';
import { computeHourlyEconomics } from './hourlyMetrics';
import { computeExperimentSummary } from './experimentMetrics';
import {
  formatCount,
  formatDateRange,
  formatINR,
  formatINRCompact,
  formatPct,
} from '../utils/format';
import { formatPValue } from '../utils/stats';
import { DEFAULT_MAX_DATE, LAUNCH_DATE } from './constants';

export interface SmartInsightsParams {
  filteredDailyRows: DailyStoreRow[];
  filteredHourlyRows: HourlyCityRow[];
  filteredExperimentCells: ExperimentSummaryCell[];
  filters: DashboardFilters;
  stores: StoreDimension[];
  costSheet: CostSheet;
}

/**
 * Generates concise, strictly deterministic, evidence-backed business insights
 * from the active dashboard filters. Zero AI calls, zero invented explanations,
 * zero unsupported causal claims.
 */
export function generateSmartInsights(params: SmartInsightsParams): SmartInsight[] {
  const {
    filteredDailyRows,
    filteredHourlyRows,
    filteredExperimentCells,
    filters,
    stores,
    costSheet,
  } = params;

  const insights: SmartInsight[] = [];
  const activeDateRange = formatDateRange(filters.startDate, filters.endDate);
  const expDateRange = formatDateRange(LAUNCH_DATE, DEFAULT_MAX_DATE);
  const activeDaypart = filters.daypart ?? 'all';
  const activeExp = filters.experimentGroup ?? 'all';
  const singleArm = activeExp !== 'all';
  const fixedCostPerStoreNight = costSheet.night_store_cost_per_store_per_night_inr;

  const nightRows = filteredDailyRows.filter((r) => r.daypart === 'night');
  const dayRows = filteredDailyRows.filter((r) => r.daypart === 'day');
  const activeNightStores = filters.storeId
    ? stores.filter((s) => s.store_id === filters.storeId && s.night_enabled)
    : getActiveNightStores(stores, filters.cities);
  const nights = countPostLaunchNights(filters.startDate, filters.endDate);
  const storeNights = activeNightStores.length * nights;
  const fixedNightCost = singleArm ? 0 : storeNights * fixedCostPerStoreNight;

  const nightStats = computeDaypartStats(nightRows, fixedNightCost);
  const dayStats = computeDaypartStats(dayRows, 0);

  // 1. Biggest city-level profitability problem
  const cityRows = computeCityPerformance(
    filteredDailyRows,
    filters.cities,
    stores,
    filters.startDate,
    filters.endDate,
    singleArm ? 0 : fixedCostPerStoreNight,
    filters.storeId ?? null
  );

  if (cityRows.length > 0 && nights > 0 && activeDaypart !== 'day') {
    const worstCity = [...cityRows].sort((a, b) => a.nightTotalCm - b.nightTotalCm)[0];
    const cmOrderLabel =
      worstCity.nightCmPerOrder !== null
        ? `${formatINR(worstCity.nightCmPerOrder)}/order`
        : 'CM/order N/A (0 orders)';
    const vsBeText =
      worstCity.breakevenOrdersPerStoreNight !== null
        ? `${worstCity.ordersPerStoreNight.toFixed(1)} vs ${worstCity.breakevenOrdersPerStoreNight.toFixed(1)} break-even orders/store-night`
        : `Variable CM/order is non-positive (${worstCity.nightCmBeforeStorePerOrder !== null ? formatINR(worstCity.nightCmBeforeStorePerOrder) : 'N/A'})`;

    insights.push({
      id: 'city-problem',
      category: 'city_problem',
      categoryLabel: 'Profitability Risk',
      tone: worstCity.nightTotalCm < 0 ? 'negative' : 'positive',
      title:
        worstCity.nightTotalCm < 0
          ? `${worstCity.city} carries the largest night loss`
          : `${worstCity.city} is the lowest night-margin market`,
      headlineMetric: formatINRCompact(worstCity.nightTotalCm),
      comparison: `${cmOrderLabel} · ${vsBeText}`,
      summary: singleArm
        ? `Across ${formatCount(worstCity.nightOrders)} filtered night orders in ${worstCity.city} (${activeExp} arm only; store-level fixed overhead excluded).`
        : `${worstCity.city} logged ${formatCount(worstCity.nightOrders)} night orders across ${worstCity.nightStores} night stores (${formatCount(worstCity.storeNights)} store-nights) carrying ${formatINRCompact(worstCity.nightFixedCost)} in fixed store cost.`,
      dateRange: activeDateRange,
      sourceMetric: 'City nightTotalCm & nightCmPerOrder',
      sourceDataset: 'daily_store.csv + stores.csv + cost_sheet.json',
      targetSection: 'cities',
      targetLabel: 'Open City Performance',
    });
  } else {
    insights.push({
      id: 'city-problem',
      category: 'city_problem',
      categoryLabel: 'Profitability Risk',
      tone: 'info',
      title: 'No post-launch night store loss in active filter',
      headlineMetric: '₹0',
      comparison:
        activeDaypart === 'day'
          ? 'Daypart filter is set to Day (04–00 IST)'
          : `${nights} applicable post-launch nights in range`,
      summary:
        'Select a post-launch date range (28 Sep – 22 Nov 2026) and include Night hours (00–04 IST) to evaluate city-level night profitability.',
      dateRange: activeDateRange,
      sourceMetric: 'City nightTotalCm',
      sourceDataset: 'daily_store.csv + stores.csv',
      targetSection: 'cities',
      targetLabel: 'Inspect Cities',
    });
  }

  // 2. Most important positive performance
  const hourlyRows = computeHourlyEconomics(filteredHourlyRows).filter((h) => h.orders > 0);
  if (hourlyRows.length > 0) {
    const bestHour = [...hourlyRows].sort(
      (a, b) => (b.variableCmTotal ?? -Infinity) - (a.variableCmTotal ?? -Infinity)
    )[0];
    const bestCityRow =
      cityRows.length > 0 && activeDaypart !== 'day' && nights > 0
        ? [...cityRows].sort((a, b) => b.nightTotalCm - a.nightTotalCm)[0]
        : null;

    if (bestCityRow && bestCityRow.nightTotalCm > 0) {
      insights.push({
        id: 'positive-performance',
        category: 'positive_performance',
        categoryLabel: 'Positive Signal',
        tone: 'positive',
        title: `${bestCityRow.city} is net profitable at night`,
        headlineMetric: formatINRCompact(bestCityRow.nightTotalCm),
        comparison: `${bestCityRow.nightCmPerOrder !== null ? formatINR(bestCityRow.nightCmPerOrder) : 'N/A'}/order · ${bestCityRow.ordersPerStoreNight.toFixed(1)} orders/store-night`,
        summary: `${bestCityRow.city} generated ${formatCount(bestCityRow.nightOrders)} night orders with ${bestCityRow.nightOnTimePct !== null ? formatPct(bestCityRow.nightOnTimePct) : 'N/A'} on-time delivery (15-min SLA).`,
        dateRange: activeDateRange,
        sourceMetric: 'City nightTotalCm & ordersPerStoreNight',
        sourceDataset: 'daily_store.csv + stores.csv',
        targetSection: 'cities',
        targetLabel: 'View City Breakdown',
      });
    } else {
      insights.push({
        id: 'positive-performance',
        category: 'positive_performance',
        categoryLabel: 'Positive Signal',
        tone: 'positive',
        title: `${bestHour.label} IST delivers peak hourly variable contribution`,
        headlineMetric: formatINRCompact(bestHour.variableCmTotal),
        comparison: `${bestHour.variableCmPerOrder !== null ? formatINR(bestHour.variableCmPerOrder) : 'N/A'}/order · ${formatCount(bestHour.orders)} orders`,
        summary: `Highest total variable CM (net revenue minus rider & packaging, excluding 00–04 fixed store cost) in the active window, with ${bestHour.onTimePct !== null ? formatPct(bestHour.onTimePct) : 'N/A'} on-time delivery.`,
        dateRange: activeDateRange,
        sourceMetric: 'Hourly variableCmTotal & variableCmPerOrder',
        sourceDataset: 'hourly_city.csv (date × city × hour IST)',
        targetSection: 'hourly',
        targetLabel: 'Open Hourly Economics',
      });
    }
  } else {
    insights.push({
      id: 'positive-performance',
      category: 'positive_performance',
      categoryLabel: 'Positive Signal',
      tone: 'info',
      title: 'No hourly orders match the active filter',
      headlineMetric: '0 orders',
      comparison: 'Adjust city, date, or daypart filters',
      summary: 'Hourly variable contribution requires at least one delivered order in the selected window.',
      dateRange: activeDateRange,
      sourceMetric: 'Hourly variableCmTotal',
      sourceDataset: 'hourly_city.csv',
      targetSection: 'hourly',
      targetLabel: 'Open Hourly Economics',
    });
  }

  // 3. Night versus day economics
  if (nightStats.orders > 0 && dayStats.orders > 0) {
    const cmGap =
      nightStats.cmPerOrder !== null && dayStats.cmPerOrder !== null
        ? nightStats.cmPerOrder - dayStats.cmPerOrder
        : null;
    const aovGap =
      nightStats.aov !== null && dayStats.aov !== null
        ? nightStats.aov - dayStats.aov
        : null;
    const nightShare =
      (100 * nightStats.orders) / (nightStats.orders + dayStats.orders);

    insights.push({
      id: 'night-vs-day',
      category: 'night_vs_day',
      categoryLabel: 'Night vs Day',
      tone: cmGap !== null && cmGap < 0 ? 'negative' : 'positive',
      title: 'Night unit margin trails daytime operations',
      headlineMetric:
        cmGap !== null ? `${formatINR(cmGap)}/order gap` : 'N/A',
      comparison: `Night ${nightStats.cmPerOrder !== null ? formatINR(nightStats.cmPerOrder) : 'N/A'} vs Day ${dayStats.cmPerOrder !== null ? formatINR(dayStats.cmPerOrder) : 'N/A'}`,
      summary: `Night holds ${formatPct(nightShare)} of orders (${formatCount(nightStats.orders)}), AOV is ${aovGap !== null ? formatINR(aovGap) : 'N/A'} vs day (${nightStats.aov !== null ? formatINR(nightStats.aov) : 'N/A'} vs ${dayStats.aov !== null ? formatINR(dayStats.aov) : 'N/A'}), and on-time SLA is ${nightStats.onTimePct !== null ? formatPct(nightStats.onTimePct) : 'N/A'} (15m) vs ${dayStats.onTimePct !== null ? formatPct(dayStats.onTimePct) : 'N/A'} (10m).`,
      dateRange: activeDateRange,
      sourceMetric: 'Daypart cmPerOrder, aov & onTimePct',
      sourceDataset: 'daily_store.csv + cost_sheet.json',
      targetSection: 'unit-economics',
      targetLabel: 'Open Unit Economics',
    });
  } else {
    insights.push({
      id: 'night-vs-day',
      category: 'night_vs_day',
      categoryLabel: 'Night vs Day',
      tone: 'info',
      title: 'Both day and night orders are needed for comparison',
      headlineMetric: `${formatCount(nightStats.orders)} / ${formatCount(dayStats.orders)}`,
      comparison: 'Night orders vs Day orders in active filter',
      summary: 'Reset the daypart filter to All hours and select a post-launch date range to compare night and day unit economics side by side.',
      dateRange: activeDateRange,
      sourceMetric: 'Daypart cmPerOrder',
      sourceDataset: 'daily_store.csv',
      targetSection: 'unit-economics',
      targetLabel: 'Open Unit Economics',
    });
  }

  // 4. Order growth / volume versus contribution deterioration
  if (nights > 0 && activeDaypart !== 'day') {
    const varCmLabel =
      nightStats.cmBeforeStorePerOrder !== null
        ? `${formatINR(nightStats.cmBeforeStorePerOrder)}/order`
        : 'N/A';
    const fullyLoadedLabel =
      nightStats.cmPerOrder !== null ? `${formatINR(nightStats.cmPerOrder)}/order` : 'N/A';
    const isFixedDragFlip =
      nightStats.cmBeforeStoreCost > 0 && nightStats.cmAfterStoreCost < 0;

    insights.push({
      id: 'volume-vs-margin',
      category: 'volume_vs_margin',
      categoryLabel: 'Volume vs Margin',
      tone:
        nightStats.cmAfterStoreCost < 0
          ? isFixedDragFlip
            ? 'warning'
            : 'negative'
          : 'positive',
      title: singleArm
        ? `${formatCount(nightStats.orders)} night orders (${activeExp} arm)`
        : isFixedDragFlip
        ? 'Positive variable margin wiped out by fixed store cost'
        : nightStats.cmBeforeStoreCost < 0
        ? 'Variable margin negative before fixed store overhead'
        : 'Volume covers both variable and fixed night costs',
      headlineMetric: singleArm
        ? formatINRCompact(nightStats.cmBeforeStoreCost)
        : formatINRCompact(nightStats.cmAfterStoreCost),
      comparison: singleArm
        ? `Variable CM ${varCmLabel} (fixed overhead excluded)`
        : `Variable ${formatINRCompact(nightStats.cmBeforeStoreCost)} (${varCmLabel}) → Net ${fullyLoadedLabel}`,
      summary: singleArm
        ? 'Single-arm filtering isolates variable contribution only because ₹2,300/store-night dark-store cost is shared at the store level.'
        : `${formatCount(nightStats.orders)} night orders generated ${formatINRCompact(nightStats.cmBeforeStoreCost)} before overhead, minus ${formatINRCompact(fixedNightCost)} across ${formatCount(storeNights)} store-nights (${activeNightStores.length} stores × ${nights} nights).`,
      dateRange: activeDateRange,
      sourceMetric: 'cmBeforeStoreCost vs cmAfterStoreCost',
      sourceDataset: 'daily_store.csv + stores.csv + cost_sheet.json',
      targetSection: 'overview',
      targetLabel: 'Open Executive Overview',
    });
  } else {
    insights.push({
      id: 'volume-vs-margin',
      category: 'volume_vs_margin',
      categoryLabel: 'Volume vs Margin',
      tone: 'info',
      title: 'Night fixed-cost bridge paused for current filter',
      headlineMetric: formatCount(dayStats.orders),
      comparison: `${dayStats.cmAfterStoreCost >= 0 ? '+' : ''}${formatINRCompact(dayStats.cmAfterStoreCost)} day variable CM`,
      summary: 'Only daytime orders or pre-launch dates are currently selected, so 00:00–04:00 dark-store fixed cost is ₹0.',
      dateRange: activeDateRange,
      sourceMetric: 'cmBeforeStoreCost vs fixedStoreCost',
      sourceDataset: 'daily_store.csv',
      targetSection: 'overview',
      targetLabel: 'Open Executive Overview',
    });
  }

  // 5. Experiment lift versus margin impact (strictly experiment_summary.json grain)
  const exp = computeExperimentSummary(filteredExperimentCells);
  if (exp.control.users > 0 && exp.free.users > 0) {
    const ordersLiftSign = exp.liftPct > 0 ? '+' : '';
    const cmNightDiff = exp.cmNightCi.diff;
    const cmAllDiff = exp.marginCi.diff;

    const expCityLabel =
      filters.cities.length === 4 ? 'All 4 cities' : filters.cities.join(', ');
    insights.push({
      id: 'experiment-tradeoff',
      category: 'experiment_tradeoff',
      categoryLabel: 'Experiment Trade-off',
      tone: cmNightDiff < 0 ? 'warning' : 'positive',
      title: 'Free delivery lifts night orders, cuts night margin per user',
      headlineMetric: `${ordersLiftSign}${formatPct(exp.liftPct)} lift`,
      comparison: `Secondary (pre-fixed-cost) — Night CM/user ${cmNightDiff >= 0 ? '+' : ''}${formatINR(cmNightDiff)} (raw p=${formatPValue(exp.cmNightCi.pValue)}, Holm p=${formatPValue(exp.secondaryHolm.cmNightAdjustedP)}) · All CM/user ${cmAllDiff >= 0 ? '+' : ''}${formatINR(cmAllDiff)} (raw p=${formatPValue(exp.marginCi.pValue)}, Holm p=${formatPValue(exp.secondaryHolm.cmAllAdjustedP)})`,
      summary: `ITT across ${formatCount(exp.totalUsers)} assigned users (${expCityLabel}; ${formatCount(exp.free.users)} free vs ${formatCount(exp.control.users)} control ₹25). Primary outcome night orders/user moved ${exp.control.nightPerUser.toFixed(3)} → ${exp.free.nightPerUser.toFixed(3)} (p=${formatPValue(exp.nightOrdersCi.pValue)}). Higher order volume is not higher profitability. Fixed post-launch aggregate: date, daypart, and store filters do not alter this card.`,
      dateRange: `${expDateRange} · Fixed post-launch (date/daypart/store filters paused)`,
      sourceMetric: 'Primary: night orders/user; Secondary: night & all CM/user (Holm m=2)',
      sourceDataset: 'experiment_summary.json (city × arm)',
      targetSection: 'experiment',
      targetLabel: 'Open Experiment Analysis',
    });
  } else {
    insights.push({
      id: 'experiment-tradeoff',
      category: 'experiment_tradeoff',
      categoryLabel: 'Experiment Trade-off',
      tone: 'info',
      title: 'Single experiment arm selected — Welch CIs paused',
      headlineMetric: formatCount(exp.totalUsers),
      comparison: `${activeExp === 'control' ? 'Control (₹25)' : 'Free delivery'} users only`,
      summary: 'Two-sample Welch–Satterthwaite lift and margin differences require both Control and Free Delivery arms to remain selected. Fixed post-launch aggregate: date, daypart, and store filters do not alter experiment totals.',
      dateRange: `${expDateRange} · Fixed post-launch (date/daypart/store filters paused)`,
      sourceMetric: 'ITT Welch comparison',
      sourceDataset: 'experiment_summary.json',
      targetSection: 'experiment',
      targetLabel: 'Open Experiment Analysis',
    });
  }

  // 6. Potential break-even opportunity
  if (nights > 0 && activeDaypart !== 'day' && !singleArm && storeNights > 0) {
    const varPerOrder = nightStats.cmBeforeStorePerOrder;
    const currentOrdersPerStoreNight = nightStats.orders / storeNights;
    if (varPerOrder !== null && varPerOrder > 0) {
      const beOrdersPerStoreNight = fixedCostPerStoreNight / varPerOrder;
      const gap = currentOrdersPerStoreNight - beOrdersPerStoreNight;
      const isBelow = gap < 0;
      const neededPct =
        currentOrdersPerStoreNight > 0
          ? (100 * Math.abs(gap)) / currentOrdersPerStoreNight
          : null;

      insights.push({
        id: 'breakeven-opportunity',
        category: 'breakeven_opportunity',
        categoryLabel: 'Break-even Lever',
        tone: isBelow ? 'warning' : 'positive',
        title: isBelow
          ? `Need ${Math.abs(gap).toFixed(1)} more orders/store-night to break even`
          : `Operating ${gap.toFixed(1)} orders/store-night above break-even`,
        headlineMetric: `${beOrdersPerStoreNight.toFixed(1)} / night`,
        comparison: `Actual ${currentOrdersPerStoreNight.toFixed(1)} orders/store-night${neededPct !== null && isBelow ? ` (+${neededPct.toFixed(1)}% volume)` : ''}`,
        summary: `At observed variable CM of ${formatINR(varPerOrder)}/order and ₹${formatCount(fixedCostPerStoreNight)}/store-night fixed cost. Test fee, rider payout, packaging, and store-count levers in the Decision Lab.`,
        dateRange: activeDateRange,
        sourceMetric: 'Break-even orders/store-night',
        sourceDataset: 'daily_store.csv + stores.csv + cost_sheet.json',
        targetSection: 'decision-lab',
        targetLabel: 'Simulate in Decision Lab',
      });
    } else {
      insights.push({
        id: 'breakeven-opportunity',
        category: 'breakeven_opportunity',
        categoryLabel: 'Break-even Lever',
        tone: 'negative',
        title: 'Break-even impossible at current variable margin',
        headlineMetric: 'N/A',
        comparison: `Variable CM/order: ${varPerOrder !== null ? formatINR(varPerOrder) : 'N/A (0 orders)'}`,
        summary:
          'When variable CM/order is zero or negative, adding more orders increases total loss. Unit economics (fee, rider cost, or packaging) must turn positive before volume can cover ₹2,300/store-night.',
        dateRange: activeDateRange,
        sourceMetric: 'Break-even orders/store-night',
        sourceDataset: 'daily_store.csv + cost_sheet.json',
        targetSection: 'decision-lab',
        targetLabel: 'Test Cost Levers in Decision Lab',
      });
    }
  } else {
    insights.push({
      id: 'breakeven-opportunity',
      category: 'breakeven_opportunity',
      categoryLabel: 'Break-even Lever',
      tone: 'info',
      title: 'Explore what-if break-even scenarios',
      headlineMetric: '₹2,300 / night',
      comparison: 'Fixed cost per night-enabled store',
      summary:
        'Include both experiment arms, Night hours (00–04 IST), and a post-launch date range to measure your live break-even gap, or open the Decision Lab directly.',
      dateRange: activeDateRange,
      sourceMetric: 'fixedCostPerStoreNight',
      sourceDataset: 'cost_sheet.json',
      targetSection: 'decision-lab',
      targetLabel: 'Open Decision Lab',
    });
  }

  return insights;
}
