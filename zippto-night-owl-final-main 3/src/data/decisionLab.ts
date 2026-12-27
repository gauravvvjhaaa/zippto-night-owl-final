import {
  CostSheet,
  DailyStoreRow,
  DashboardFilters,
  DecisionLabBaseline,
  DecisionLabInputs,
  DecisionLabPreset,
  DecisionLabResult,
  DecisionLabScenarioMetrics,
  StoreDimension,
} from '../types/analytics';
import {
  computeDaypartStats,
  countPostLaunchNights,
  getActiveNightStores,
} from './dailyStoreMetrics';
import { formatDateRange } from '../utils/format';

/** Observed control-arm night delivery fee from the post-launch A/B experiment. */
export const CONTROL_NIGHT_FEE_INR = 25;

/**
 * Derives the exact observed night-window (00:00–04:00 IST) baseline from the
 * currently filtered daily_store rows, store dimension, and cost sheet.
 * Never fabricates missing per-order ratios when orders === 0.
 */
export function deriveDecisionLabBaseline(
  filteredRows: DailyStoreRow[],
  filters: DashboardFilters,
  stores: StoreDimension[],
  costSheet: CostSheet
): DecisionLabBaseline {
  const nightRows = filteredRows.filter((r) => r.daypart === 'night');
  const activeStoreFilter = filters.storeId ?? null;
  const activeExp = filters.experimentGroup ?? 'all';
  const activeDaypart = filters.daypart ?? 'all';

  let operatingStores = 0;
  if (activeStoreFilter) {
    const store = stores.find((s) => s.store_id === activeStoreFilter);
    operatingStores = store?.night_enabled ? 1 : 0;
  } else {
    operatingStores = getActiveNightStores(stores, filters.cities).length;
  }

  const operatingNights = countPostLaunchNights(filters.startDate, filters.endDate);
  const storeNights = operatingStores * operatingNights;
  const fixedCostPerStoreNight = costSheet.night_store_cost_per_store_per_night_inr;
  const singleArmExcludedFixedCost = activeExp !== 'all';
  const fixedNightCost = singleArmExcludedFixedCost ? 0 : storeNights * fixedCostPerStoreNight;

  const stats = computeDaypartStats(nightRows, fixedNightCost);
  const freeNightOrders = nightRows
    .filter((r) => r.experiment_group === 'free_delivery')
    .reduce((acc, r) => acc + r.orders, 0);
  const controlNightOrders = nightRows
    .filter((r) => r.experiment_group === 'control')
    .reduce((acc, r) => acc + r.orders, 0);

  const freeDeliverySharePct =
    stats.orders > 0 ? (100 * freeNightOrders) / stats.orders : 0;

  const hasOrders = stats.orders > 0;
  const variableCmPerOrder = stats.cmBeforeStorePerOrder;
  const breakEvenTotalOrders =
    !singleArmExcludedFixedCost && variableCmPerOrder !== null && variableCmPerOrder > 0
      ? fixedNightCost / variableCmPerOrder
      : null;
  const breakEvenOrdersPerStoreNight =
    !singleArmExcludedFixedCost && variableCmPerOrder !== null && variableCmPerOrder > 0
      ? fixedCostPerStoreNight / variableCmPerOrder
      : null;

  return {
    dateRangeLabel: formatDateRange(filters.startDate, filters.endDate),
    citiesLabel: filters.cities.length === 4 ? 'All 4 cities' : filters.cities.join(', '),
    storeLabel: activeStoreFilter,
    daypartPaused: activeDaypart === 'day',
    singleArmExcludedFixedCost,
    hasOrders,
    nightOrders: stats.orders,
    freeNightOrders,
    controlNightOrders,
    freeDeliverySharePct,
    controlFeeBenchmarkInr: CONTROL_NIGHT_FEE_INR,
    operatingStores,
    operatingNights,
    storeNights,
    fixedCostPerStoreNight,
    netRevenuePerOrder: stats.netRevenuePerOrder,
    riderCostPerOrder: stats.riderCostPerOrder,
    packagingCostPerOrder: stats.packagingPerOrder ?? costSheet.packaging_cost_per_order,
    variableCmPerOrder,
    variableCmTotal: stats.cmBeforeStoreCost,
    fixedNightCost,
    fullyLoadedCm: stats.cmAfterStoreCost,
    cmPerOrder: stats.cmPerOrder,
    ordersPerStoreNight: storeNights > 0 ? stats.orders / storeNights : 0,
    breakEvenTotalOrders,
    breakEvenOrdersPerStoreNight,
  };
}

/**
 * Returns default simulator inputs matching the current actual baseline exactly
 * so every initial Baseline vs Scenario difference is ₹0 / 0%.
 */
export function getDefaultDecisionLabInputs(
  baseline: DecisionLabBaseline
): DecisionLabInputs {
  return {
    nightDeliveryFeeInr: baseline.controlFeeBenchmarkInr,
    freeDeliveryAdoptionPct: Number(baseline.freeDeliverySharePct.toFixed(1)),
    extraSubsidyPerOrderInr: 0,
    riderCostDeltaInr: 0,
    packagingCostPerOrderInr: Number((baseline.packagingCostPerOrder ?? 7).toFixed(2)),
    volumeChangePct: 0,
    operatingStores: baseline.operatingStores,
    operatingNights: baseline.operatingNights,
  };
}

function roundTinyZero(val: number): number {
  return Math.abs(val) < 1e-6 ? 0 : val;
}

/**
 * Pure deterministic scenario calculator for the Night Owl Decision Lab.
 * Clearly separates variable contribution, fixed store-night cost,
 * fully loaded contribution, per-order contribution, and break-even volume.
 */
export function computeDecisionLabScenario(
  baseline: DecisionLabBaseline,
  inputs: DecisionLabInputs
): DecisionLabResult {
  const safeStores = Math.max(0, Math.round(inputs.operatingStores));
  const safeNights = Math.max(0, Math.round(inputs.operatingNights));
  const safeFee = Math.max(0, inputs.nightDeliveryFeeInr);
  const safeFreePct = Math.min(100, Math.max(0, inputs.freeDeliveryAdoptionPct));
  const safeSubsidy = Math.max(0, inputs.extraSubsidyPerOrderInr);
  const safePackaging = Math.max(0, inputs.packagingCostPerOrderInr);
  const safeVolumePct = Math.max(-100, inputs.volumeChangePct);

  const simulatedOrders = Math.max(
    0,
    Math.round(baseline.nightOrders * (1 + safeVolumePct / 100))
  );
  const storeNights = safeStores * safeNights;
  const fixedNightCost = baseline.singleArmExcludedFixedCost
    ? 0
    : storeNights * baseline.fixedCostPerStoreNight;

  // Transparent fee-mix delta anchored strictly to the observed baseline mix
  // (avoids double-counting delivery fee level vs free-delivery order share)
  const baselineImpliedFeePerOrder =
    baseline.controlFeeBenchmarkInr * (1 - baseline.freeDeliverySharePct / 100);
  const scenarioImpliedFeePerOrder = safeFee * (1 - safeFreePct / 100);
  const rawFeeDeltaPerOrder = scenarioImpliedFeePerOrder - baselineImpliedFeePerOrder;
  // When inputs match default rounded baseline display values, snap fee delta strictly to 0
  const feeDeltaPerOrder =
    Math.abs(safeFee - baseline.controlFeeBenchmarkInr) < 1e-6 &&
    Math.abs(safeFreePct - Number(baseline.freeDeliverySharePct.toFixed(1))) < 1e-6
      ? 0
      : roundTinyZero(rawFeeDeltaPerOrder);

  // Allow negative net revenue per order when subsidy exceeds observed net revenue
  const netRevenuePerOrder =
    baseline.hasOrders && baseline.netRevenuePerOrder !== null
      ? roundTinyZero(baseline.netRevenuePerOrder + feeDeltaPerOrder - safeSubsidy)
      : null;

  const riderCostPerOrder =
    baseline.hasOrders && baseline.riderCostPerOrder !== null
      ? Math.max(0, baseline.riderCostPerOrder + inputs.riderCostDeltaInr)
      : null;

  const baselinePackDefault = baseline.packagingCostPerOrder ?? 7;
  const packagingCostPerOrder = baseline.hasOrders
    ? Math.abs(safePackaging - Number(baselinePackDefault.toFixed(2))) < 1e-6
      ? baselinePackDefault
      : safePackaging
    : null;

  const variableCmPerOrder =
    netRevenuePerOrder !== null &&
    riderCostPerOrder !== null &&
    packagingCostPerOrder !== null
      ? roundTinyZero(netRevenuePerOrder - riderCostPerOrder - packagingCostPerOrder)
      : null;

  const variableCmTotal =
    variableCmPerOrder !== null ? roundTinyZero(variableCmPerOrder * simulatedOrders) : 0;

  const fullyLoadedCm = roundTinyZero(variableCmTotal - fixedNightCost);
  const cmPerOrder = simulatedOrders > 0 ? roundTinyZero(fullyLoadedCm / simulatedOrders) : null;
  const ordersPerStoreNight = storeNights > 0 ? simulatedOrders / storeNights : 0;

  const breakEvenTotalOrders =
    !baseline.singleArmExcludedFixedCost && variableCmPerOrder !== null && variableCmPerOrder > 0
      ? fixedNightCost / variableCmPerOrder
      : null;

  const breakEvenOrdersPerStoreNight =
    !baseline.singleArmExcludedFixedCost && variableCmPerOrder !== null && variableCmPerOrder > 0
      ? baseline.fixedCostPerStoreNight / variableCmPerOrder
      : null;

  const scenario: DecisionLabScenarioMetrics = {
    nightOrders: simulatedOrders,
    operatingStores: safeStores,
    operatingNights: safeNights,
    storeNights,
    ordersPerStoreNight,
    impliedAvgFeePerOrder: scenarioImpliedFeePerOrder,
    feeDeltaPerOrder,
    netRevenuePerOrder,
    riderCostPerOrder,
    packagingCostPerOrder,
    variableCmPerOrder,
    variableCmTotal,
    fixedNightCost,
    fullyLoadedCm,
    cmPerOrder,
    breakEvenTotalOrders,
    breakEvenOrdersPerStoreNight,
  };

  // If the baseline had a single experiment arm selected (fixed cost excluded), compare
  // against the full baseline fixed-cost-adjusted basis only when stores/nights change.
  const baselineFixedForComparison = baseline.fixedNightCost;
  const deltaOrNull = (s: number | null, b: number | null) =>
    s !== null && b !== null ? roundTinyZero(s - b) : null;

  const delta = {
    nightOrders: scenario.nightOrders - baseline.nightOrders,
    nightOrdersPct:
      baseline.nightOrders > 0
        ? (100 * (scenario.nightOrders - baseline.nightOrders)) / baseline.nightOrders
        : null,
    storeNights: scenario.storeNights - baseline.storeNights,
    ordersPerStoreNight: roundTinyZero(scenario.ordersPerStoreNight - baseline.ordersPerStoreNight),
    variableCmPerOrder: deltaOrNull(scenario.variableCmPerOrder, baseline.variableCmPerOrder),
    variableCmTotal: roundTinyZero(scenario.variableCmTotal - baseline.variableCmTotal),
    fixedNightCost: roundTinyZero(scenario.fixedNightCost - baselineFixedForComparison),
    fullyLoadedCm: roundTinyZero(scenario.fullyLoadedCm - baseline.fullyLoadedCm),
    cmPerOrder: deltaOrNull(scenario.cmPerOrder, baseline.cmPerOrder),
    breakEvenTotalOrders: deltaOrNull(
      scenario.breakEvenTotalOrders,
      baseline.breakEvenTotalOrders
    ),
    breakEvenOrdersPerStoreNight: deltaOrNull(
      scenario.breakEvenOrdersPerStoreNight,
      baseline.breakEvenOrdersPerStoreNight
    ),
  };

  const assumptions = [
    `Baseline mix: ${baseline.freeDeliverySharePct.toFixed(1)}% free-delivery share of night orders, order-weighted (${baseline.freeNightOrders.toLocaleString('en-IN')} orders) and ${(100 - baseline.freeDeliverySharePct).toFixed(1)}% control ₹${baseline.controlFeeBenchmarkInr} fee (${baseline.controlNightOrders.toLocaleString('en-IN')} orders).`,
    `Order volume is held strictly to your manual Volume Change slider (${safeVolumePct >= 0 ? '+' : ''}${safeVolumePct.toFixed(0)}%) — no hidden price elasticity is assumed when changing delivery fee or subsidy.`,
    baseline.singleArmExcludedFixedCost
      ? 'Single experiment arm active: dark-store fixed overhead (₹2,300/store-night) is shared across both arms and is excluded from both baseline and scenario, so results reflect variable contribution only.'
      : `Fixed dark-store overhead stays ₹${baseline.fixedCostPerStoreNight.toLocaleString('en-IN')} per store-night in both baseline and scenario, and is incurred even when simulated orders drop to zero.`,
    'Subsidies are subtracted directly from net revenue per order with no lower clamp at ₹0, so extreme subsidies can produce negative net revenue per order.',
    'All scenario values are hypothetical what-if calculations — not actual results or demand forecasts.',
  ];

  const formulas = {
    feeDelta: `feeΔ = (₹${safeFee.toFixed(2)} × ${(100 - safeFreePct).toFixed(1)}%) − (₹${baseline.controlFeeBenchmarkInr.toFixed(2)} × ${(100 - baseline.freeDeliverySharePct).toFixed(1)}%) = ${feeDeltaPerOrder >= 0 ? '+' : '−'}₹${Math.abs(feeDeltaPerOrder).toFixed(2)}/order`,
    variableCmPerOrder:
      netRevenuePerOrder !== null && riderCostPerOrder !== null && packagingCostPerOrder !== null
        ? `varCM/order = ${netRevenuePerOrder < 0 ? '−' : ''}₹${Math.abs(netRevenuePerOrder).toFixed(2)} net rev − ₹${riderCostPerOrder.toFixed(2)} rider − ₹${packagingCostPerOrder.toFixed(2)} pack = ${variableCmPerOrder !== null && variableCmPerOrder < 0 ? '−' : ''}₹${Math.abs(variableCmPerOrder ?? 0).toFixed(2)}`
        : 'varCM/order = N/A (no night orders in active baseline)',
    fixedCost: baseline.singleArmExcludedFixedCost
      ? 'fixedCost = ₹0 (excluded for single-arm variable-contribution comparison)'
      : `fixedCost = ${safeStores} stores × ${safeNights} nights × ₹${baseline.fixedCostPerStoreNight.toLocaleString('en-IN')} = ₹${Math.round(fixedNightCost).toLocaleString('en-IN')}`,
    fullyLoadedCm: baseline.singleArmExcludedFixedCost
      ? `scenarioCM = varCM/order × ${simulatedOrders.toLocaleString('en-IN')} orders (fixed overhead excluded)`
      : `fullyLoadedCM = (varCM/order × ${simulatedOrders.toLocaleString('en-IN')} orders) − fixedCost`,
    breakEven: baseline.singleArmExcludedFixedCost
      ? 'breakEven = N/A (select both experiment arms to allocate ₹2,300/store-night fixed cost)'
      : variableCmPerOrder !== null && variableCmPerOrder > 0
        ? `breakEven = ₹${baseline.fixedCostPerStoreNight.toLocaleString('en-IN')} ÷ ₹${variableCmPerOrder.toFixed(2)} = ${breakEvenOrdersPerStoreNight?.toFixed(1)} orders/store-night`
        : 'breakEven = N/A (requires positive variable CM/order)',
  };

  return {
    baseline,
    inputs: {
      nightDeliveryFeeInr: safeFee,
      freeDeliveryAdoptionPct: safeFreePct,
      extraSubsidyPerOrderInr: safeSubsidy,
      riderCostDeltaInr: inputs.riderCostDeltaInr,
      packagingCostPerOrderInr: safePackaging,
      volumeChangePct: safeVolumePct,
      operatingStores: safeStores,
      operatingNights: safeNights,
    },
    scenario,
    delta,
    baselineImpliedFeePerOrder,
    assumptions,
    formulas,
  };
}

/**
 * Generates volume sensitivity curve points (−60% to +150%) for the current scenario parameters.
 */
export function computeSensitivityCurve(
  baseline: DecisionLabBaseline,
  inputs: DecisionLabInputs
): Array<{
  volumeChangePct: number;
  label: string;
  orders: number;
  fullyLoadedCm: number;
  variableCmTotal: number;
  fixedNightCost: number;
}> {
  const steps = [-60, -40, -20, 0, 20, 40, 60, 80, 100, 125, 150];
  return steps.map((pct) => {
    const res = computeDecisionLabScenario(baseline, { ...inputs, volumeChangePct: pct });
    return {
      volumeChangePct: pct,
      label: `${pct > 0 ? '+' : ''}${pct}%`,
      orders: res.scenario.nightOrders,
      fullyLoadedCm: Math.round(res.scenario.fullyLoadedCm),
      variableCmTotal: Math.round(res.scenario.variableCmTotal),
      fixedNightCost: Math.round(res.scenario.fixedNightCost),
    };
  });
}

export function buildDecisionLabPresets(
  baseline: DecisionLabBaseline
): DecisionLabPreset[] {
  const base = getDefaultDecisionLabInputs(baseline);
  const prunedStores = Math.max(1, Math.round(baseline.operatingStores * 0.75));
  return [
    {
      id: 'baseline',
      label: 'Actual Baseline',
      description: 'Reset every control to the currently filtered actual figures.',
      patch: base,
    },
    {
      id: 'no_free_delivery',
      label: '₹25 Fee to All',
      description: 'Hypothetical 0% free-delivery share at ₹25 fee (volume held constant).',
      patch: { ...base, freeDeliveryAdoptionPct: 0, nightDeliveryFeeInr: 25 },
    },
    {
      id: 'rider_minus_10',
      label: 'Rider −₹10/order',
      description: 'Hypothetical ₹10/order lower night rider payout.',
      patch: { ...base, riderCostDeltaInr: -10 },
    },
    {
      id: 'volume_plus_25',
      label: 'Volume +25%',
      description: 'Hypothetical 25% higher night orders at current unit economics.',
      patch: { ...base, volumeChangePct: 25 },
    },
    {
      id: 'lean_footprint',
      label: `Lean Footprint (${prunedStores} stores)`,
      description: 'Hypothetical reduction in active night-enabled stores (manual demand check).',
      patch: { ...base, operatingStores: prunedStores },
    },
  ];
}
