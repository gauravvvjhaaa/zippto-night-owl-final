import {
  DashboardFilters,
  HourlyCityRow,
} from '../types/analytics';

export type HourlyAvailability = 'reported' | 'confirmed_zero' | 'unavailable';

export interface HourlyEconomicsRow {
  hour: number;
  label: string;
  isNight: boolean;
  hasSourceRows: boolean;
  sourceRowCount: number;
  availability: HourlyAvailability;
  orders: number;
  ordersDisplay: number | null;
  gmv: number;
  refunds: number;
  netRevenue: number;
  netRevenueDisplay: number | null;
  riderCost: number;
  riderCostDisplay: number | null;
  packaging: number;
  packagingDisplay: number | null;
  variableCmTotal: number;
  variableCmTotalDisplay: number | null;
  onTimeCount: number;
  aov: number | null;
  netRevenuePerOrder: number | null;
  riderCostPerOrder: number | null;
  packagingPerOrder: number | null;
  variableCmPerOrder: number | null;
  onTimePct: number | null;
  refundRatePct: number | null;
}

export interface HourlyCoverageEntry {
  hour: number;
  label: string;
  isNight: boolean;
  status: HourlyAvailability;
  reportedRows: number;
  confirmedZeroRows: number;
  missingCityDates: number;
  expectedCityDates: number;
}

export interface HourlyCoverageManifest {
  expectedCityDates: number;
  totalCities: number;
  totalDates: number;
  reportedHours: number[];
  confirmedZeroHours: number[];
  unavailableHours: number[];
  entries: HourlyCoverageEntry[];
}

export function isNightHour(hour: number): boolean {
  return hour >= 0 && hour < 4;
}

export function filterHourlyCity(
  rows: HourlyCityRow[],
  filters: DashboardFilters
): HourlyCityRow[] {
  const citySet = new Set(filters.cities);
  const daypart = filters.daypart ?? 'all';
  return rows.filter((r) => {
    if (!citySet.has(r.city)) return false;
    if (r.date < filters.startDate || r.date > filters.endDate) return false;
    if (daypart === 'night' && !isNightHour(r.hour)) return false;
    if (daypart === 'day' && isNightHour(r.hour)) return false;
    return true;
  });
}

/**
 * Produces an explicit 24-hour coverage manifest distinguishing:
 * - 'reported': at least one city-date row reports orders > 0
 * - 'confirmed_zero': source rows exist, all confirming 0 orders
 * - 'unavailable': no source rows exist for that hour (never fabricated as 0)
 */
export function computeHourlyCoverageManifest(
  rows: HourlyCityRow[],
  expectedCities?: string[],
  expectedDates?: string[]
): HourlyCoverageManifest {
  const cities = expectedCities ?? Array.from(new Set(rows.map((r) => r.city)));
  const dates = expectedDates ?? Array.from(new Set(rows.map((r) => r.date)));
  const expectedCityDates = cities.length * dates.length;

  const reported = new Array<number>(24).fill(0);
  const confirmedZero = new Array<number>(24).fill(0);

  for (const r of rows) {
    if (r.hour < 0 || r.hour > 23) continue;
    if (r.orders > 0) reported[r.hour] += 1;
    else confirmedZero[r.hour] += 1;
  }

  const entries: HourlyCoverageEntry[] = Array.from({ length: 24 }, (_, hour) => {
    const rep = reported[hour];
    const zero = confirmedZero[hour];
    const total = rep + zero;
    const status: HourlyAvailability =
      rep > 0 ? 'reported' : zero > 0 ? 'confirmed_zero' : 'unavailable';
    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      isNight: isNightHour(hour),
      status,
      reportedRows: rep,
      confirmedZeroRows: zero,
      missingCityDates: Math.max(0, expectedCityDates - total),
      expectedCityDates,
    };
  });

  return {
    expectedCityDates,
    totalCities: cities.length,
    totalDates: dates.length,
    reportedHours: entries.filter((e) => e.status === 'reported').map((e) => e.hour),
    confirmedZeroHours: entries.filter((e) => e.status === 'confirmed_zero').map((e) => e.hour),
    unavailableHours: entries.filter((e) => e.status === 'unavailable').map((e) => e.hour),
    entries,
  };
}

/**
 * Aggregates date × city × hour rows across all 24 IST hours (00:00–23:00).
 * Keeps 00:00–04:00 IST (04:00 excluded) fixed store overhead strictly SEPARATE
 * from hourly variable contribution — never allocates fixed cost to individual hours.
 *
 * Truthful missing-data handling:
 * - Shows 0 ONLY when at least one source row confirms zero activity (`availability === 'confirmed_zero'`).
 * - Leaves nullable `*Display` fields as `null` (`availability === 'unavailable'`) when no source
 *   row exists for an hour (e.g., 04:00 & 05:00 in hourly_city.csv).
 */
export function computeHourlyEconomics(filteredRows: HourlyCityRow[]): HourlyEconomicsRow[] {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    sourceRowCount: 0,
    orders: 0,
    gmv: 0,
    refunds: 0,
    netRevenue: 0,
    riderCost: 0,
    packaging: 0,
    onTimeCount: 0,
  }));

  for (const r of filteredRows) {
    const b = buckets[r.hour];
    if (!b) continue;
    b.sourceRowCount += 1;
    b.orders += r.orders;
    b.gmv += r.gmv;
    b.refunds += r.refunds;
    b.netRevenue += r.net_revenue;
    b.riderCost += r.rider_cost;
    b.packaging += r.packaging;
    b.onTimeCount += r.on_time;
  }

  return buckets.map((b) => {
    const hasSourceRows = b.sourceRowCount > 0;
    const variableCmTotal = b.netRevenue - b.riderCost - b.packaging;
    const hasOrders = hasSourceRows && b.orders > 0;
    const availability: HourlyAvailability = hasOrders
      ? 'reported'
      : hasSourceRows
      ? 'confirmed_zero'
      : 'unavailable';
    return {
      hour: b.hour,
      label: `${String(b.hour).padStart(2, '0')}:00`,
      isNight: isNightHour(b.hour),
      hasSourceRows,
      sourceRowCount: b.sourceRowCount,
      availability,
      orders: b.orders,
      ordersDisplay: hasSourceRows ? b.orders : null,
      gmv: b.gmv,
      refunds: b.refunds,
      netRevenue: b.netRevenue,
      netRevenueDisplay: hasSourceRows ? b.netRevenue : null,
      riderCost: b.riderCost,
      riderCostDisplay: hasSourceRows ? b.riderCost : null,
      packaging: b.packaging,
      packagingDisplay: hasSourceRows ? b.packaging : null,
      variableCmTotal,
      variableCmTotalDisplay: hasSourceRows ? variableCmTotal : null,
      onTimeCount: b.onTimeCount,
      aov: hasOrders ? b.gmv / b.orders : null,
      netRevenuePerOrder: hasOrders ? b.netRevenue / b.orders : null,
      riderCostPerOrder: hasOrders ? b.riderCost / b.orders : null,
      packagingPerOrder: hasOrders ? b.packaging / b.orders : null,
      variableCmPerOrder: hasOrders ? variableCmTotal / b.orders : null,
      onTimePct: hasOrders ? (100 * b.onTimeCount) / b.orders : null,
      refundRatePct: hasSourceRows && b.gmv > 0 ? (100 * b.refunds) / b.gmv : null,
    };
  });
}
