import Papa from 'papaparse';
import {
  AuditSummary,
  CityName,
  CostSheet,
  DailyStoreRow,
  DashboardData,
  Daypart,
  ExperimentGroup,
  ExperimentSummaryFile,
  HourlyCityRow,
  HourlyRiderCost,
  StoreDimension,
  WeeklyRetentionFile,
} from '../types/analytics';
import { CITY_ORDER, DATA_URLS } from './constants';

const VALID_CITIES = new Set<string>(CITY_ORDER);
const VALID_DAYPARTS = new Set<string>(['day', 'night']);
const VALID_GROUPS = new Set<string>(['control', 'free_delivery']);

/**
 * Cross-dataset net_revenue rounding tolerance between daily_store.csv and hourly_city.csv.
 * Observed verified aggregate difference is -₹0.47 (₹43,357,540.96 vs ₹43,357,541.43)
 * caused strictly by independent 2-decimal rounding per aggregation grain.
 */
export const NET_REVENUE_ROUNDING_TOLERANCE_INR = 1.0;

function requireNumber(raw: string | undefined, field: string, context: string): number {
  if (raw === undefined || raw.trim() === '') {
    throw new Error(`Missing numeric value for "${field}" in ${context}`);
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid numeric value "${raw}" for "${field}" in ${context}`);
  }
  return n;
}

function requireNonNegative(raw: string | undefined, field: string, context: string): number {
  const n = requireNumber(raw, field, context);
  if (n < 0) {
    throw new Error(`Negative value ${n} not allowed for "${field}" in ${context}`);
  }
  return n;
}

function requireIntegerInRange(
  raw: string | undefined,
  field: string,
  min: number,
  max: number,
  context: string
): number {
  const n = requireNumber(raw, field, context);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`Invalid integer value "${raw}" for "${field}" (expected ${min}..${max}) in ${context}`);
  }
  return n;
}

export function isValidIsoCalendarDate(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function requireIsoDate(raw: string | undefined, field: string, context: string): string {
  const trimmed = (raw ?? '').trim();
  if (!isValidIsoCalendarDate(trimmed)) {
    throw new Error(`Invalid calendar date "${trimmed}" for "${field}" in ${context}`);
  }
  return trimmed;
}

function requireBoolean(raw: string | undefined, field: string, context: string): boolean {
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new Error(`Invalid boolean "${raw}" for "${field}" (expected true/false) in ${context}`);
}

export interface ParsedRawDatasets {
  rawDaily: Array<Record<string, string>>;
  rawHourlyCity: Array<Record<string, string>>;
  rawStores: Array<Record<string, string>>;
  rawHourlyCost: Array<Record<string, string>>;
  experimentSummary: ExperimentSummaryFile;
  weeklyRetention: WeeklyRetentionFile;
  auditSummary: AuditSummary;
  costSheet: CostSheet;
}

export function validateDashboardDatasets(input: ParsedRawDatasets): DashboardData {
  const {
    rawDaily,
    rawHourlyCity,
    rawStores,
    rawHourlyCost,
    experimentSummary,
    weeklyRetention,
    auditSummary,
    costSheet,
  } = input;

  if (!Array.isArray(experimentSummary?.cells) || experimentSummary.cells.length === 0) {
    throw new Error('experiment_summary.json is missing required cells array');
  }
  if (!weeklyRetention?.seriesByCity || !Array.isArray(weeklyRetention.seriesByCity.all)) {
    throw new Error('weekly_retention.json is missing required seriesByCity.all data');
  }
  if (typeof auditSummary?.deliveredOrders16Weeks !== 'number') {
    throw new Error('audit_summary.json is missing required reconciliation metrics');
  }
  if (typeof costSheet?.night_store_cost_per_store_per_night_inr !== 'number') {
    throw new Error('cost_sheet.json is missing required unit cost parameters');
  }

  // 1. Stores dimension (unique store_id, valid city, strict boolean)
  const storeCityMap = new Map<string, CityName>();
  const stores: StoreDimension[] = rawStores.map((r, idx) => {
    const ctx = `stores row ${idx + 2}`;
    const storeId = (r.store_id ?? '').trim();
    if (!storeId) throw new Error(`Missing store_id in ${ctx}`);
    if (storeCityMap.has(storeId)) {
      throw new Error(`Duplicate store_id "${storeId}" in ${ctx}`);
    }
    const city = (r.city ?? '').trim();
    if (!VALID_CITIES.has(city)) throw new Error(`Invalid city "${city}" in ${ctx}`);
    storeCityMap.set(storeId, city as CityName);
    return {
      store_id: storeId,
      city: city as CityName,
      night_enabled: requireBoolean(r.night_enabled, 'night_enabled', ctx),
    };
  });

  // 2. Hourly rider cost (unique integer hour 0..23, nonnegative cost)
  const seenCostHours = new Set<number>();
  const hourlyRiderCost: HourlyRiderCost[] = rawHourlyCost
    .map((r, idx) => {
      const ctx = `cost_rider_by_hour row ${idx + 2}`;
      const hour = requireIntegerInRange(r.hour, 'hour', 0, 23, ctx);
      if (seenCostHours.has(hour)) {
        throw new Error(`Duplicate hour ${hour} in ${ctx}`);
      }
      seenCostHours.add(hour);
      return {
        hour,
        rider_cost_per_order: requireNonNegative(
          r.rider_cost_per_order,
          'rider_cost_per_order',
          ctx
        ),
      };
    })
    .sort((a, b) => a.hour - b.hour);

  // 3. Daily store rows (ISO date, store->city integrity, nonnegative metrics, on_time <= orders, unique key)
  const dailyKeys = new Set<string>();
  const dailyStore: DailyStoreRow[] = rawDaily.map((r, idx) => {
    const ctx = `daily_store row ${idx + 2}`;
    const date = requireIsoDate(r.date, 'date', ctx);
    const storeId = (r.store_id ?? '').trim();
    const city = (r.city ?? '').trim();
    const daypart = (r.daypart ?? '').trim();
    const grp = (r.experiment_group ?? '').trim();

    if (!VALID_CITIES.has(city)) throw new Error(`Invalid city "${city}" in ${ctx}`);
    if (!VALID_DAYPARTS.has(daypart)) throw new Error(`Invalid daypart "${daypart}" in ${ctx}`);
    if (!VALID_GROUPS.has(grp)) throw new Error(`Invalid experiment_group "${grp}" in ${ctx}`);

    const expectedCity = storeCityMap.get(storeId);
    if (!expectedCity) {
      throw new Error(`Unknown store_id "${storeId}" not present in stores.csv (${ctx})`);
    }
    if (expectedCity !== city) {
      throw new Error(
        `Store-to-city mismatch for "${storeId}" in ${ctx}: got "${city}", expected "${expectedCity}"`
      );
    }

    const key = `${date}|${storeId}|${daypart}|${grp}`;
    if (dailyKeys.has(key)) {
      throw new Error(`Duplicate composite key "${key}" in ${ctx}`);
    }
    dailyKeys.add(key);

    const orders = requireNonNegative(r.orders, 'orders', ctx);
    if (!Number.isInteger(orders)) {
      throw new Error(`Non-integer orders ${orders} in ${ctx}`);
    }
    const onTime = requireNonNegative(r.on_time, 'on_time', ctx);
    if (!Number.isInteger(onTime)) {
      throw new Error(`Non-integer on_time ${onTime} in ${ctx}`);
    }
    if (onTime > orders) {
      throw new Error(`on_time (${onTime}) exceeds orders (${orders}) in ${ctx}`);
    }

    return {
      date,
      store_id: storeId,
      city: city as CityName,
      daypart: daypart as Daypart,
      experiment_group: grp as ExperimentGroup,
      orders,
      gmv: requireNonNegative(r.gmv, 'gmv', ctx),
      refunds: requireNonNegative(r.refunds, 'refunds', ctx),
      net_revenue: requireNumber(r.net_revenue, 'net_revenue', ctx),
      rider_cost: requireNonNegative(r.rider_cost, 'rider_cost', ctx),
      packaging: requireNonNegative(r.packaging, 'packaging', ctx),
      on_time: onTime,
    };
  });

  // 4. Hourly city rows (ISO date, integer hour 0..23, nonnegative counts/costs, on_time <= orders, unique key)
  const hourlyKeys = new Set<string>();
  const hourlyCity: HourlyCityRow[] = rawHourlyCity.map((r, idx) => {
    const ctx = `hourly_city row ${idx + 2}`;
    const date = requireIsoDate(r.date, 'date', ctx);
    const city = (r.city ?? '').trim();
    if (!VALID_CITIES.has(city)) throw new Error(`Invalid city "${city}" in ${ctx}`);
    const hour = requireIntegerInRange(r.hour, 'hour', 0, 23, ctx);

    const key = `${date}|${city}|${hour}`;
    if (hourlyKeys.has(key)) {
      throw new Error(`Duplicate composite key "${key}" in ${ctx}`);
    }
    hourlyKeys.add(key);

    const orders = requireNonNegative(r.orders, 'orders', ctx);
    if (!Number.isInteger(orders)) {
      throw new Error(`Non-integer orders ${orders} in ${ctx}`);
    }
    const onTime = requireNonNegative(r.on_time, 'on_time', ctx);
    if (!Number.isInteger(onTime)) {
      throw new Error(`Non-integer on_time ${onTime} in ${ctx}`);
    }
    if (onTime > orders) {
      throw new Error(`on_time (${onTime}) exceeds orders (${orders}) in ${ctx}`);
    }

    return {
      date,
      city: city as CityName,
      hour,
      orders,
      gmv: requireNonNegative(r.gmv, 'gmv', ctx),
      refunds: requireNonNegative(r.refunds, 'refunds', ctx),
      net_revenue: requireNumber(r.net_revenue, 'net_revenue', ctx),
      rider_cost: requireNonNegative(r.rider_cost, 'rider_cost', ctx),
      packaging: requireNonNegative(r.packaging, 'packaging', ctx),
      on_time: onTime,
    };
  });

  if (dailyStore.length === 0) {
    throw new Error('daily_store.csv contains no rows');
  }

  // 5. Cross-dataset reconciliation (daily_store vs hourly_city)
  let dailyOrders = 0;
  let dailyNetRev = 0;
  let minDate = dailyStore[0].date;
  let maxDate = dailyStore[0].date;
  const citySet = new Set<CityName>();
  for (const row of dailyStore) {
    dailyOrders += row.orders;
    dailyNetRev += row.net_revenue;
    if (row.date < minDate) minDate = row.date;
    if (row.date > maxDate) maxDate = row.date;
    citySet.add(row.city);
  }

  if (hourlyCity.length > 0) {
    let hourlyOrders = 0;
    let hourlyNetRev = 0;
    for (const row of hourlyCity) {
      hourlyOrders += row.orders;
      hourlyNetRev += row.net_revenue;
    }
    if (dailyOrders !== hourlyOrders) {
      throw new Error(
        `Cross-dataset order mismatch: daily_store has ${dailyOrders}, hourly_city has ${hourlyOrders}`
      );
    }
    if (Math.abs(hourlyNetRev - dailyNetRev) > NET_REVENUE_ROUNDING_TOLERANCE_INR) {
      throw new Error(
        `Cross-dataset net_revenue mismatch exceeds ₹${NET_REVENUE_ROUNDING_TOLERANCE_INR.toFixed(2)} tolerance: ` +
          `daily=${dailyNetRev.toFixed(2)}, hourly=${hourlyNetRev.toFixed(2)}`
      );
    }
  }

  const allCities = CITY_ORDER.filter((c) => citySet.has(c));

  return {
    dailyStore,
    hourlyCity,
    experimentSummary,
    weeklyRetention,
    auditSummary,
    stores,
    hourlyRiderCost,
    costSheet,
    allCities,
    minDate,
    maxDate,
  };
}

function parseCsvFile<T>(url: string, requiredHeaders: string[]): Promise<T[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<T>(url, {
      download: true,
      header: true,
      skipEmptyLines: true,
      dynamicTyping: false,
      complete: (results) => {
        if (results.errors.length > 0) {
          reject(new Error(`CSV parse error in ${url}: ${results.errors[0].message}`));
          return;
        }
        const fields = results.meta.fields ?? [];
        for (const h of requiredHeaders) {
          if (!fields.includes(h)) {
            reject(new Error(`Missing required column "${h}" in ${url}`));
            return;
          }
        }
        resolve(results.data);
      },
      error: (err) => reject(err),
    });
  });
}

async function fetchJson<T>(url: string, force = false): Promise<T> {
  const res = await fetch(url, force ? { cache: 'no-store' } : undefined);
  if (!res.ok) {
    throw new Error(`Failed to load ${url} (HTTP ${res.status})`);
  }
  return res.json() as Promise<T>;
}

let cachedPromise: Promise<DashboardData> | null = null;

export function loadDashboardData(options?: { force?: boolean }): Promise<DashboardData> {
  const force = options?.force === true;
  if (force) {
    cachedPromise = null;
  }
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    const [
      rawDaily,
      rawHourlyCity,
      rawStores,
      rawHourlyCost,
      experimentSummary,
      weeklyRetention,
      auditSummary,
      costSheet,
    ] = await Promise.all([
      parseCsvFile<Record<string, string>>(DATA_URLS.dailyStore, [
        'date',
        'store_id',
        'city',
        'daypart',
        'experiment_group',
        'orders',
        'gmv',
        'refunds',
        'net_revenue',
        'rider_cost',
        'packaging',
        'on_time',
      ]),
      parseCsvFile<Record<string, string>>(DATA_URLS.hourlyCity, [
        'date',
        'city',
        'hour',
        'orders',
        'gmv',
        'refunds',
        'net_revenue',
        'rider_cost',
        'packaging',
        'on_time',
      ]),
      parseCsvFile<Record<string, string>>(DATA_URLS.stores, [
        'store_id',
        'city',
        'night_enabled',
      ]),
      parseCsvFile<Record<string, string>>(DATA_URLS.hourlyRiderCost, [
        'hour',
        'rider_cost_per_order',
      ]),
      fetchJson<ExperimentSummaryFile>(DATA_URLS.experimentSummary, force),
      fetchJson<WeeklyRetentionFile>(DATA_URLS.weeklyRetention, force),
      fetchJson<AuditSummary>(DATA_URLS.auditSummary, force),
      fetchJson<CostSheet>(DATA_URLS.costSheet, force),
    ]);

    return validateDashboardDatasets({
      rawDaily,
      rawHourlyCity,
      rawStores,
      rawHourlyCost,
      experimentSummary,
      weeklyRetention,
      auditSummary,
      costSheet,
    });
  })().catch((err) => {
    cachedPromise = null;
    throw err;
  });

  return cachedPromise;
}
