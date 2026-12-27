import {
  CityName,
  CityPerformanceRow,
  DailyStoreRow,
  DailyTrendPoint,
  DashboardFilters,
  DaypartStats,
  StoreDailyRow,
  StoreDimension,
  StoreNightRow,
  WeeklyVolumePoint,
} from '../types/analytics';
import { CITY_ORDER, LAUNCH_DATE } from './constants';
import { formatShortDate } from '../utils/format';

export const DAY_MS = 24 * 60 * 60 * 1000;

export function countPostLaunchNights(startDate: string, endDate: string): number {
  const effectiveStart = startDate > LAUNCH_DATE ? startDate : LAUNCH_DATE;
  if (endDate < effectiveStart) return 0;
  const s = new Date(`${effectiveStart}T00:00:00Z`).getTime();
  const e = new Date(`${endDate}T00:00:00Z`).getTime();
  return Math.max(Math.floor((e - s) / DAY_MS) + 1, 0);
}

/** Derive night-enabled store counts strictly from the store dimension (no hardcoded fallbacks). */
export function getNightStoreCountMap(stores: StoreDimension[]): Record<CityName, number> {
  const counts: Record<CityName, number> = {
    Bengaluru: 0,
    Mumbai: 0,
    Gurugram: 0,
    Hyderabad: 0,
  };
  for (const s of stores) {
    if (s.night_enabled) {
      counts[s.city] = (counts[s.city] ?? 0) + 1;
    }
  }
  return counts;
}

export function getActiveNightStores(
  stores: StoreDimension[],
  selectedCities: CityName[]
): StoreDimension[] {
  const citySet = new Set(selectedCities);
  return stores.filter((s) => s.night_enabled && citySet.has(s.city));
}

export function filterDailyStore(rows: DailyStoreRow[], filters: DashboardFilters): DailyStoreRow[] {
  const citySet = new Set(filters.cities);
  const daypart = filters.daypart ?? 'all';
  const experimentGroup = filters.experimentGroup ?? 'all';
  const storeId = filters.storeId ?? null;
  return rows.filter((r) => {
    if (!citySet.has(r.city)) return false;
    if (r.date < filters.startDate || r.date > filters.endDate) return false;
    if (daypart !== 'all' && r.daypart !== daypart) return false;
    if (experimentGroup !== 'all' && r.experiment_group !== experimentGroup) return false;
    if (storeId !== null && r.store_id !== storeId) return false;
    return true;
  });
}

/**
 * Generates daily metrics for a single drilled-down store across the active date range.
 * Preserves fixed night store cost (when night-enabled and post-launch) even on zero-order nights.
 */
export function computeStoreDailySeries(
  rows: DailyStoreRow[],
  storeId: string,
  isNightEnabled: boolean,
  startDate: string,
  endDate: string,
  nightStoreCostPerStoreNight: number,
  includeFixedCost = true
): StoreDailyRow[] {
  const byDate = new Map<
    string,
    {
      nightOrders: number;
      dayOrders: number;
      gmv: number;
      refunds: number;
      netRevenue: number;
      riderCost: number;
      packaging: number;
      onTime: number;
      nightNr: number;
      nightRc: number;
      nightPk: number;
    }
  >();

  // Seed post-launch dates when night-enabled so zero-order nights remain visible
  if (isNightEnabled && startDate <= endDate) {
    const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${endDate}T00:00:00Z`).getTime();
    for (let t = startMs; t <= endMs; t += DAY_MS) {
      const iso = new Date(t).toISOString().slice(0, 10);
      if (iso >= LAUNCH_DATE) {
        byDate.set(iso, {
          nightOrders: 0,
          dayOrders: 0,
          gmv: 0,
          refunds: 0,
          netRevenue: 0,
          riderCost: 0,
          packaging: 0,
          onTime: 0,
          nightNr: 0,
          nightRc: 0,
          nightPk: 0,
        });
      }
    }
  }

  for (const r of rows) {
    if (r.store_id !== storeId) continue;
    let b = byDate.get(r.date);
    if (!b) {
      b = {
        nightOrders: 0,
        dayOrders: 0,
        gmv: 0,
        refunds: 0,
        netRevenue: 0,
        riderCost: 0,
        packaging: 0,
        onTime: 0,
        nightNr: 0,
        nightRc: 0,
        nightPk: 0,
      };
      byDate.set(r.date, b);
    }
    if (r.daypart === 'night') {
      b.nightOrders += r.orders;
      b.nightNr += r.net_revenue;
      b.nightRc += r.rider_cost;
      b.nightPk += r.packaging;
    } else {
      b.dayOrders += r.orders;
    }
    b.gmv += r.gmv;
    b.refunds += r.refunds;
    b.netRevenue += r.net_revenue;
    b.riderCost += r.rider_cost;
    b.packaging += r.packaging;
    b.onTime += r.on_time;
  }

  return Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, b]) => {
      const totalOrders = b.nightOrders + b.dayOrders;
      const fixedNightCost =
        includeFixedCost && isNightEnabled && date >= LAUNCH_DATE
          ? nightStoreCostPerStoreNight
          : 0;
      const variableCm = b.netRevenue - b.riderCost - b.packaging;
      const nightCm = b.nightNr - b.nightRc - b.nightPk - fixedNightCost;
      return {
        date,
        label: formatShortDate(date),
        nightOrders: b.nightOrders,
        dayOrders: b.dayOrders,
        totalOrders,
        gmv: b.gmv,
        refunds: b.refunds,
        netRevenue: b.netRevenue,
        riderCost: b.riderCost,
        packaging: b.packaging,
        fixedNightCost,
        variableCm,
        totalCm: variableCm - fixedNightCost,
        nightCmPerOrder: b.nightOrders > 0 ? nightCm / b.nightOrders : null,
        onTimePct: totalOrders > 0 ? (100 * b.onTime) / totalOrders : null,
      };
    });
}

/**
 * Computes daypart financial statistics WITHOUT hiding fixed store cost when orders === 0.
 * Per-order and rate denominators are returned as null when their denominator is zero.
 */
export function computeDaypartStats(
  rows: DailyStoreRow[],
  fixedStoreCost = 0,
  refundDeductionShare = 0
): DaypartStats {
  let orders = 0;
  let gmv = 0;
  let refunds = 0;
  let netRevenue = 0;
  let riderCost = 0;
  let packaging = 0;
  let onTimeCount = 0;

  for (const r of rows) {
    orders += r.orders;
    gmv += r.gmv;
    refunds += r.refunds;
    netRevenue += r.net_revenue;
    riderCost += r.rider_cost;
    packaging += r.packaging;
    onTimeCount += r.on_time;
  }

  const refundAdj = refunds * refundDeductionShare;
  const cmBeforeStoreCost = netRevenue - riderCost - packaging - refundAdj;
  const cmAfterStoreCost = cmBeforeStoreCost - fixedStoreCost;

  if (orders === 0) {
    return {
      orders: 0,
      gmv,
      refunds,
      netGmv: gmv - refunds,
      netRevenue,
      riderCost,
      packaging,
      fixedStoreCost,
      cmBeforeStoreCost,
      cmAfterStoreCost,
      cmPerOrder: null,
      cmBeforeStorePerOrder: null,
      storeCostPerOrder: null,
      netRevenuePerOrder: null,
      riderCostPerOrder: null,
      packagingPerOrder: null,
      aov: null,
      onTimeCount,
      onTimePct: null,
      refundRatePct: gmv > 0 ? (100 * refunds) / gmv : null,
    };
  }

  return {
    orders,
    gmv,
    refunds,
    netGmv: gmv - refunds,
    netRevenue,
    riderCost,
    packaging,
    fixedStoreCost,
    cmBeforeStoreCost,
    cmAfterStoreCost,
    cmPerOrder: cmAfterStoreCost / orders,
    cmBeforeStorePerOrder: cmBeforeStoreCost / orders,
    storeCostPerOrder: fixedStoreCost / orders,
    netRevenuePerOrder: netRevenue / orders,
    riderCostPerOrder: riderCost / orders,
    packagingPerOrder: packaging / orders,
    aov: gmv / orders,
    onTimeCount,
    onTimePct: (100 * onTimeCount) / orders,
    refundRatePct: gmv > 0 ? (100 * refunds) / gmv : null,
  };
}

function getMondayStart(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun, 1=Mon
  const diff = (day + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function computeWeeklyVolume(rows: DailyStoreRow[]): WeeklyVolumePoint[] {
  const map = new Map<string, { night: number; day: number }>();

  for (const r of rows) {
    const weekStart = getMondayStart(r.date);
    let bucket = map.get(weekStart);
    if (!bucket) {
      bucket = { night: 0, day: 0 };
      map.set(weekStart, bucket);
    }
    if (r.daypart === 'night') bucket.night += r.orders;
    else bucket.day += r.orders;
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([weekStart, b]) => {
      const total = b.night + b.day;
      return {
        weekStart,
        label: formatShortDate(weekStart),
        night: b.night,
        day: b.day,
        total,
        nightSharePct: total > 0 ? (100 * b.night) / total : 0,
        isPostLaunch: weekStart >= LAUNCH_DATE,
      };
    });
}

/**
 * Generates daily night & day trend points using the store-dimension-derived night store count.
 * Zero-order post-launch nights still carry their full fixed store cost loss.
 */
export function computeDailyTrend(
  rows: DailyStoreRow[],
  nightStoreCostPerStoreNight: number,
  activeNightStoreCount: number
): DailyTrendPoint[] {
  const map = new Map<
    string,
    {
      nightOrders: number;
      dayOrders: number;
      nightNr: number;
      nightRc: number;
      nightPk: number;
      nightOt: number;
    }
  >();

  for (const r of rows) {
    let bucket = map.get(r.date);
    if (!bucket) {
      bucket = { nightOrders: 0, dayOrders: 0, nightNr: 0, nightRc: 0, nightPk: 0, nightOt: 0 };
      map.set(r.date, bucket);
    }
    if (r.daypart === 'night') {
      bucket.nightOrders += r.orders;
      bucket.nightNr += r.net_revenue;
      bucket.nightRc += r.rider_cost;
      bucket.nightPk += r.packaging;
      bucket.nightOt += r.on_time;
    } else {
      bucket.dayOrders += r.orders;
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, b]) => {
      const fixed = date >= LAUNCH_DATE ? nightStoreCostPerStoreNight * activeNightStoreCount : 0;
      const totalCm = b.nightNr - b.nightRc - b.nightPk - fixed;
      return {
        date,
        label: formatShortDate(date),
        nightOrders: b.nightOrders,
        dayOrders: b.dayOrders,
        nightFixedCost: fixed,
        nightTotalCm: totalCm,
        nightCmPerOrder: b.nightOrders > 0 ? totalCm / b.nightOrders : null,
        onTimeNightPct: b.nightOrders > 0 ? (100 * b.nightOt) / b.nightOrders : null,
      };
    });
}

export function computeCityPerformance(
  filteredRows: DailyStoreRow[],
  selectedCities: CityName[],
  stores: StoreDimension[],
  startDate: string,
  endDate: string,
  nightStoreCostPerStoreNight: number,
  selectedStoreId: string | null = null
): CityPerformanceRow[] {
  const scopedStores = selectedStoreId
    ? stores.filter((s) => s.store_id === selectedStoreId)
    : stores;
  const nightStoreMap = getNightStoreCountMap(scopedStores);
  const nights = countPostLaunchNights(startDate, endDate);

  const orderedCities = CITY_ORDER.filter((c) => selectedCities.includes(c));

  return orderedCities
    .map((city) => {
      const cityRows = filteredRows.filter(
        (r) => r.city === city && (selectedStoreId === null || r.store_id === selectedStoreId)
      );
      const nightRows = cityRows.filter((r) => r.daypart === 'night');
      const dayRows = cityRows.filter((r) => r.daypart === 'day');

      let gmv = 0;
      let refunds = 0;
      for (const r of cityRows) {
        gmv += r.gmv;
        refunds += r.refunds;
      }

      const nightStores = nightStoreMap[city] ?? 0;
      const storeNights = nightStores * nights;
      const nightFixedCost = storeNights * nightStoreCostPerStoreNight;

      const nightStats = computeDaypartStats(nightRows, nightFixedCost);
      const dayOrders = dayRows.reduce((acc, r) => acc + r.orders, 0);
      const nightOrders = nightStats.orders;
      const totalOrders = nightOrders + dayOrders;

      const varCmPerNightOrder = nightStats.cmBeforeStorePerOrder;
      const breakeven =
        varCmPerNightOrder !== null && varCmPerNightOrder > 0
          ? nightStoreCostPerStoreNight / varCmPerNightOrder
          : null;
      const ordersPerStoreNight = storeNights > 0 ? nightOrders / storeNights : 0;

      return {
        city,
        nightStores,
        storeNights,
        gmv,
        refunds,
        netGmv: gmv - refunds,
        nightOrders,
        dayOrders,
        totalOrders,
        nightSharePct: totalOrders > 0 ? (100 * nightOrders) / totalOrders : 0,
        nightAov: nightStats.aov,
        nightOnTimePct: nightStats.onTimePct,
        nightRefundRatePct: nightStats.refundRatePct,
        nightCmBeforeStore: nightStats.cmBeforeStoreCost,
        nightFixedCost,
        nightTotalCm: nightStats.cmAfterStoreCost,
        nightCmPerOrder: nightStats.cmPerOrder,
        nightCmBeforeStorePerOrder: varCmPerNightOrder,
        ordersPerStoreNight,
        breakevenOrdersPerStoreNight: breakeven,
        gapToBreakeven: breakeven !== null ? ordersPerStoreNight - breakeven : null,
      };
    })
    .filter((row) => row.totalOrders > 0 || row.nightFixedCost > 0);
}

/**
 * Builds the night store table directly from the store dimension so every
 * night-enabled store in the selected cities is represented—including zero-order stores.
 */
export function computeStoreNightPerformance(
  filteredRows: DailyStoreRow[],
  stores: StoreDimension[],
  selectedCities: CityName[],
  startDate: string,
  endDate: string,
  nightStoreCostPerStoreNight: number,
  selectedStoreId: string | null = null
): StoreNightRow[] {
  const nights = countPostLaunchNights(startDate, endDate);
  const scopedStores = selectedStoreId
    ? stores.filter((s) => s.store_id === selectedStoreId)
    : stores;
  const nightStores = getActiveNightStores(scopedStores, selectedCities);

  const map = new Map<
    string,
    {
      city: CityName;
      orders: number;
      gmv: number;
      refunds: number;
      netRevenue: number;
      riderCost: number;
      packaging: number;
      onTime: number;
    }
  >();

  // Seed with every night-enabled store in scope (only the selected store when drilled down)
  for (const s of nightStores) {
    map.set(s.store_id, {
      city: s.city,
      orders: 0,
      gmv: 0,
      refunds: 0,
      netRevenue: 0,
      riderCost: 0,
      packaging: 0,
      onTime: 0,
    });
  }

  for (const r of filteredRows) {
    if (r.daypart !== 'night') continue;
    if (selectedStoreId !== null && r.store_id !== selectedStoreId) continue;
    let bucket = map.get(r.store_id);
    if (!bucket) {
      // Preserve any unexpected store_id present in fact data rather than silently dropping it
      bucket = {
        city: r.city,
        orders: 0,
        gmv: 0,
        refunds: 0,
        netRevenue: 0,
        riderCost: 0,
        packaging: 0,
        onTime: 0,
      };
      map.set(r.store_id, bucket);
    }
    bucket.orders += r.orders;
    bucket.gmv += r.gmv;
    bucket.refunds += r.refunds;
    bucket.netRevenue += r.net_revenue;
    bucket.riderCost += r.rider_cost;
    bucket.packaging += r.packaging;
    bucket.onTime += r.on_time;
  }

  return Array.from(map.entries())
    .map(([store_id, b]) => {
      const fixedCost = nights * nightStoreCostPerStoreNight;
      const totalCm = b.netRevenue - b.riderCost - b.packaging - fixedCost;
      return {
        store_id,
        city: b.city,
        nights,
        nightOrders: b.orders,
        gmv: b.gmv,
        refunds: b.refunds,
        netRevenue: b.netRevenue,
        riderCost: b.riderCost,
        packaging: b.packaging,
        fixedCost,
        totalCm,
        cmPerOrder: b.orders > 0 ? totalCm / b.orders : null,
        ordersPerNight: nights > 0 ? b.orders / nights : 0,
        onTimePct: b.orders > 0 ? (100 * b.onTime) / b.orders : null,
        refundRatePct: b.gmv > 0 ? (100 * b.refunds) / b.gmv : null,
        aov: b.orders > 0 ? b.gmv / b.orders : null,
      };
    })
    .sort((a, b) => {
      if (a.totalCm !== b.totalCm) return a.totalCm - b.totalCm;
      return a.store_id.localeCompare(b.store_id);
    });
}
