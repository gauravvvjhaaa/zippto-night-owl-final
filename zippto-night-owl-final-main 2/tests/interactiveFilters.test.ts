import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import Papa from 'papaparse';
import type {
  CityName,
  CostSheet,
  DailyStoreRow,
  Daypart,
  ExperimentGroup,
  ExperimentSummaryFile,
  HourlyCityRow,
  StoreDimension,
} from '../src/types/analytics.ts';
import {
  DATA_URLS,
  DEFAULT_MAX_DATE,
  DEFAULT_MIN_DATE,
  LAUNCH_DATE,
} from '../src/data/constants.ts';
import {
  computeDaypartStats,
  computeStoreDailySeries,
  filterDailyStore,
} from '../src/data/dailyStoreMetrics.ts';
import { filterHourlyCity } from '../src/data/hourlyMetrics.ts';
import {
  computeExperimentSummary,
  filterExperimentCells,
} from '../src/data/experimentMetrics.ts';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const allCities: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

function assetPath(url: string): string {
  return path.join(PUBLIC_DIR, url.replace(/^\//, ''));
}

function readCsv<T>(filePath: string): T[] {
  const content = fs.readFileSync(filePath, 'utf8');
  const parsed = Papa.parse<T>(content, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false,
  });
  assert.equal(parsed.errors.length, 0);
  return parsed.data;
}

const rawDaily = readCsv<Record<string, string>>(assetPath(DATA_URLS.dailyStore));
const dailyStore: DailyStoreRow[] = rawDaily.map((r) => ({
  date: r.date,
  store_id: r.store_id,
  city: r.city as CityName,
  daypart: r.daypart as Daypart,
  experiment_group: r.experiment_group as ExperimentGroup,
  orders: Number(r.orders),
  gmv: Number(r.gmv),
  refunds: Number(r.refunds),
  net_revenue: Number(r.net_revenue),
  rider_cost: Number(r.rider_cost),
  packaging: Number(r.packaging),
  on_time: Number(r.on_time),
}));

const rawHourly = readCsv<Record<string, string>>(assetPath(DATA_URLS.hourlyCity));
const hourlyCity: HourlyCityRow[] = rawHourly.map((r) => ({
  date: r.date,
  city: r.city as CityName,
  hour: Number(r.hour),
  orders: Number(r.orders),
  gmv: Number(r.gmv),
  refunds: Number(r.refunds),
  net_revenue: Number(r.net_revenue),
  rider_cost: Number(r.rider_cost),
  packaging: Number(r.packaging),
  on_time: Number(r.on_time),
}));

const rawStores = readCsv<Record<string, string>>(assetPath(DATA_URLS.stores));
const stores: StoreDimension[] = rawStores.map((r) => ({
  store_id: r.store_id,
  city: r.city as CityName,
  night_enabled: r.night_enabled === 'true' || r.night_enabled === '1' || r.night_enabled === 'True',
}));

const costSheet: CostSheet = JSON.parse(fs.readFileSync(assetPath(DATA_URLS.costSheet), 'utf8'));
const experimentSummary: ExperimentSummaryFile = JSON.parse(
  fs.readFileSync(assetPath(DATA_URLS.experimentSummary), 'utf8')
);

describe('Interactive BI filters & strict granularity isolation', () => {
  it('filters daily_store cleanly by daypart with exact additivity', () => {
    const base = {
      cities: allCities,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch' as const,
    };
    const allRows = filterDailyStore(dailyStore, { ...base, daypart: 'all' });
    const nightRows = filterDailyStore(dailyStore, { ...base, daypart: 'night' });
    const dayRows = filterDailyStore(dailyStore, { ...base, daypart: 'day' });

    assert.equal(nightRows.every((r) => r.daypart === 'night'), true);
    assert.equal(dayRows.every((r) => r.daypart === 'day'), true);
    assert.equal(nightRows.length + dayRows.length, allRows.length);

    const allOrders = allRows.reduce((s, r) => s + r.orders, 0);
    const nightOrders = nightRows.reduce((s, r) => s + r.orders, 0);
    const dayOrders = dayRows.reduce((s, r) => s + r.orders, 0);
    assert.equal(nightOrders + dayOrders, allOrders);
  });

  it('filters daily_store by experimentGroup and storeId without duplicating rows', () => {
    const base = {
      cities: allCities,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch' as const,
    };
    const ctrlRows = filterDailyStore(dailyStore, { ...base, experimentGroup: 'control' });
    const freeRows = filterDailyStore(dailyStore, { ...base, experimentGroup: 'free_delivery' });
    const allRows = filterDailyStore(dailyStore, { ...base, experimentGroup: 'all' });

    assert.equal(ctrlRows.every((r) => r.experiment_group === 'control'), true);
    assert.equal(freeRows.every((r) => r.experiment_group === 'free_delivery'), true);
    assert.equal(ctrlRows.length + freeRows.length, allRows.length);

    const nightStore = stores.find((s) => s.night_enabled)!;
    const storeRows = filterDailyStore(dailyStore, {
      ...base,
      cities: [nightStore.city],
      storeId: nightStore.store_id,
    });
    assert.equal(storeRows.length > 0, true);
    assert.equal(storeRows.every((r) => r.store_id === nightStore.store_id), true);

    const storeOrders = storeRows.reduce((s, r) => s + r.orders, 0);
    const storeCtrlOrders = filterDailyStore(dailyStore, {
      ...base,
      cities: [nightStore.city],
      storeId: nightStore.store_id,
      experimentGroup: 'control',
    }).reduce((s, r) => s + r.orders, 0);
    const storeFreeOrders = filterDailyStore(dailyStore, {
      ...base,
      cities: [nightStore.city],
      storeId: nightStore.store_id,
      experimentGroup: 'free_delivery',
    }).reduce((s, r) => s + r.orders, 0);

    assert.equal(storeCtrlOrders + storeFreeOrders, storeOrders);
  });

  it('preserves zero-order post-launch nights in computeStoreDailySeries with full ₹2,300 fixed cost', () => {
    const nightStore = stores.find((s) => s.night_enabled)!;
    const syntheticRows: DailyStoreRow[] = [];
    const series = computeStoreDailySeries(
      syntheticRows,
      nightStore.store_id,
      true,
      '2026-10-01',
      '2026-10-03',
      costSheet.night_store_cost_per_store_per_night_inr,
      true
    );

    assert.equal(series.length, 3);
    for (const day of series) {
      assert.equal(day.nightOrders, 0);
      assert.equal(day.fixedNightCost, 2300);
      assert.equal(day.totalCm, -2300);
      assert.equal(day.nightCmPerOrder, null);
      assert.equal(day.onTimePct, null);
    }

    // Single-arm mode excludes store-level fixed overhead honestly
    const varOnly = computeStoreDailySeries(
      syntheticRows,
      nightStore.store_id,
      true,
      '2026-10-01',
      '2026-10-03',
      costSheet.night_store_cost_per_store_per_night_inr,
      false
    );
    assert.equal(varOnly.every((d) => d.fixedNightCost === 0 && d.totalCm === 0), true);
  });

  it('filters hourly_city strictly by daypart (hours 0–3 vs 4–23) without fake store splits', () => {
    const base = {
      cities: allCities,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch' as const,
    };
    const allHourly = filterHourlyCity(hourlyCity, { ...base, daypart: 'all' });
    const nightHourly = filterHourlyCity(hourlyCity, { ...base, daypart: 'night' });
    const dayHourly = filterHourlyCity(hourlyCity, { ...base, daypart: 'day' });

    assert.equal(nightHourly.every((r) => r.hour >= 0 && r.hour < 4), true);
    assert.equal(dayHourly.every((r) => r.hour >= 4 && r.hour < 24), true);

    const nightOrders = nightHourly.reduce((s, r) => s + r.orders, 0);
    const dayOrders = dayHourly.reduce((s, r) => s + r.orders, 0);
    const totalOrders = allHourly.reduce((s, r) => s + r.orders, 0);
    assert.equal(nightOrders + dayOrders, totalOrders);

    // Passing storeId or experimentGroup does NOT alter hourly_city rows (no fake split)
    const withStore = filterHourlyCity(hourlyCity, {
      ...base,
      storeId: 'BLR-01',
      experimentGroup: 'free_delivery',
    });
    assert.equal(withStore.length, allHourly.length);
  });

  it('filters experiment_summary cells strictly by city and experimentGroup without joining daily_store', () => {
    const allCells = filterExperimentCells(experimentSummary.cells, allCities, 'all');
    const ctrlCells = filterExperimentCells(experimentSummary.cells, allCities, 'control');
    const freeCells = filterExperimentCells(experimentSummary.cells, allCities, 'free_delivery');

    const allSum = computeExperimentSummary(allCells);
    const ctrlSum = computeExperimentSummary(ctrlCells);
    const freeSum = computeExperimentSummary(freeCells);

    assert.equal(allSum.totalUsers, 42000);
    assert.equal(ctrlSum.control.users, 20902);
    assert.equal(ctrlSum.free.users, 0);
    assert.equal(freeSum.free.users, 21098);
    assert.equal(freeSum.control.users, 0);
    assert.equal(ctrlSum.control.users + freeSum.free.users, allSum.totalUsers);
  });

  it('keeps default benchmark stats unchanged when filters are at default state', () => {
    const full16 = filterDailyStore(dailyStore, {
      cities: allCities,
      startDate: DEFAULT_MIN_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'full_period',
      daypart: 'all',
      experimentGroup: 'all',
      storeId: null,
    });
    const total16Orders = computeDaypartStats(full16, 0).orders;
    assert.equal(total16Orders, 316981);
  });
});
