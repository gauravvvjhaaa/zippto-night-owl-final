import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import Papa from 'papaparse';
import {
  CityName,
  CostSheet,
  DailyStoreRow,
  StoreDimension,
} from '../src/types/analytics.ts';
import {
  computeCityPerformance,
  computeDaypartStats,
  computeStoreDailySeries,
  computeStoreNightPerformance,
  countPostLaunchNights,
  filterDailyStore,
  getNightStoreCountMap,
} from '../src/data/dailyStoreMetrics.ts';
import { DEFAULT_MAX_DATE, LAUNCH_DATE } from '../src/data/constants.ts';

const ROOT_DIR = process.cwd();
const ALL_CITIES: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

function loadDailyStore(): DailyStoreRow[] {
  const csv = fs.readFileSync(path.join(ROOT_DIR, 'public/data/daily_store.csv'), 'utf8');
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  return parsed.data.map((r) => ({
    date: r.date,
    store_id: r.store_id,
    city: r.city as CityName,
    daypart: r.daypart as 'day' | 'night',
    experiment_group: r.experiment_group as 'control' | 'free_delivery',
    orders: Number(r.orders),
    gmv: Number(r.gmv),
    refunds: Number(r.refunds),
    net_revenue: Number(r.net_revenue),
    rider_cost: Number(r.rider_cost),
    packaging: Number(r.packaging),
    on_time: Number(r.on_time),
  }));
}

function loadStores(): StoreDimension[] {
  const csv = fs.readFileSync(path.join(ROOT_DIR, 'public/data/stores.csv'), 'utf8');
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  return parsed.data.map((r) => ({
    store_id: r.store_id,
    city: r.city as CityName,
    night_enabled: r.night_enabled.toLowerCase() === 'true',
  }));
}

function loadCostSheet(): CostSheet {
  return JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/data/cost_sheet.json'), 'utf8')
  ) as CostSheet;
}

const dailyStore = loadDailyStore();
const stores = loadStores();
const costSheet = loadCostSheet();
const FIXED_RATE = costSheet.night_store_cost_per_store_per_night_inr; // ₹2,300

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

describe('Store-selection financial accounting (CityPerformance & dailyStoreMetrics)', () => {
  it('1. preserves full 4-store city-wide fixed overhead when no individual store is selected', () => {
    const city: CityName = 'Bengaluru';
    const filtered = filterDailyStore(dailyStore, {
      cities: [city],
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch',
      storeId: null,
    });

    const cityRows = computeCityPerformance(
      filtered,
      [city],
      stores,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      FIXED_RATE,
      null
    );
    const storeRows = computeStoreNightPerformance(
      filtered,
      stores,
      [city],
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      FIXED_RATE,
      null
    );

    assert.equal(cityRows.length, 1);
    assert.equal(cityRows[0].nightStores, 4);
    assert.equal(cityRows[0].storeNights, 4 * 56);
    assert.equal(cityRows[0].nightFixedCost, 4 * 56 * FIXED_RATE);
    assert.equal(storeRows.length, 4);
    assert.deepEqual(
      storeRows.map((s) => s.store_id).sort(),
      ['SBEN00', 'SBEN01', 'SBEN02', 'SBEN03']
    );
    assert.equal(
      storeRows.reduce((sum, s) => sum + s.fixedCost, 0),
      cityRows[0].nightFixedCost
    );
  });

  it('2. charges only 1 store overhead and hides unselected stores when one night-enabled store is selected', () => {
    const selectedStoreId = 'SBEN00';
    const filtered = filterDailyStore(dailyStore, {
      cities: ALL_CITIES,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch',
      storeId: selectedStoreId,
    });

    const cityRows = computeCityPerformance(
      filtered,
      ALL_CITIES,
      stores,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      FIXED_RATE,
      selectedStoreId
    );
    const storeRows = computeStoreNightPerformance(
      filtered,
      stores,
      ALL_CITIES,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      FIXED_RATE,
      selectedStoreId
    );

    // City view shows only Bengaluru with 1 store-night/day overhead (NOT 4-store overhead)
    assert.equal(cityRows.length, 1);
    assert.equal(cityRows[0].city, 'Bengaluru');
    assert.equal(cityRows[0].nightStores, 1);
    assert.equal(cityRows[0].storeNights, 56);
    assert.equal(cityRows[0].nightFixedCost, 56 * FIXED_RATE);

    // Store table shows ONLY the selected store — no unselected stores as zero-order rows
    assert.equal(storeRows.length, 1);
    assert.equal(storeRows[0].store_id, selectedStoreId);
    assert.equal(storeRows[0].fixedCost, 56 * FIXED_RATE);
    assert.equal(cityRows[0].nightOrders, storeRows[0].nightOrders);
    assert.equal(round2(cityRows[0].nightTotalCm), round2(storeRows[0].totalCm));
    assert.equal(
      round2(cityRows[0].nightCmPerOrder ?? 0),
      round2(storeRows[0].cmPerOrder ?? 0)
    );
    assert.equal(
      round2(cityRows[0].ordersPerStoreNight),
      round2(storeRows[0].ordersPerNight)
    );

    // Defensive check: even if unfiltered rows are passed directly, selectedStoreId isolates strictly
    const unfilteredCityRows = computeCityPerformance(
      dailyStore.filter((r) => r.date >= LAUNCH_DATE && r.date <= DEFAULT_MAX_DATE),
      ALL_CITIES,
      stores,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      FIXED_RATE,
      selectedStoreId
    );
    const unfilteredStoreRows = computeStoreNightPerformance(
      dailyStore.filter((r) => r.date >= LAUNCH_DATE && r.date <= DEFAULT_MAX_DATE),
      stores,
      ALL_CITIES,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      FIXED_RATE,
      selectedStoreId
    );
    assert.equal(unfilteredCityRows.length, 1);
    assert.equal(unfilteredCityRows[0].nightOrders, storeRows[0].nightOrders);
    assert.equal(unfilteredStoreRows.length, 1);
    assert.equal(unfilteredStoreRows[0].nightOrders, storeRows[0].nightOrders);
  });

  it('3. computes exact operating-night overhead across different date ranges for a selected store', () => {
    const selectedStoreId = 'SMUM01';
    const ranges = [
      { start: '2026-08-03', end: '2026-09-27', expectedNights: 0 }, // pre-launch
      { start: '2026-10-15', end: '2026-10-15', expectedNights: 1 }, // single night
      { start: '2026-10-01', end: '2026-10-07', expectedNights: 7 }, // 1 week
      { start: '2026-09-25', end: '2026-10-02', expectedNights: 5 }, // spans launch (28 Sep–02 Oct)
      { start: LAUNCH_DATE, end: DEFAULT_MAX_DATE, expectedNights: 56 }, // full post-launch
    ];

    for (const r of ranges) {
      assert.equal(countPostLaunchNights(r.start, r.end), r.expectedNights);
      const filtered = filterDailyStore(dailyStore, {
        cities: ['Mumbai'],
        startDate: r.start,
        endDate: r.end,
        datePreset: 'custom',
        storeId: selectedStoreId,
      });

      const cityRows = computeCityPerformance(
        filtered,
        ['Mumbai'],
        stores,
        r.start,
        r.end,
        FIXED_RATE,
        selectedStoreId
      );
      const storeRows = computeStoreNightPerformance(
        filtered,
        stores,
        ['Mumbai'],
        r.start,
        r.end,
        FIXED_RATE,
        selectedStoreId
      );

      assert.equal(storeRows.length, 1);
      assert.equal(storeRows[0].store_id, selectedStoreId);
      assert.equal(storeRows[0].nights, r.expectedNights);
      assert.equal(storeRows[0].fixedCost, r.expectedNights * FIXED_RATE);

      assert.equal(cityRows.length, 1);
      assert.equal(cityRows[0].nightStores, 1);
      assert.equal(cityRows[0].storeNights, r.expectedNights);
      assert.equal(cityRows[0].nightFixedCost, r.expectedNights * FIXED_RATE);
    }
  });

  it('4. preserves fixed overhead on zero-order selected-store nights without showing unselected stores', () => {
    const selectedStoreId = 'SHYD02';
    const startDate = '2026-11-01';
    const endDate = '2026-11-07'; // 7 post-launch nights

    const cityRows = computeCityPerformance(
      [], // zero orders for selected store in range
      ALL_CITIES,
      stores,
      startDate,
      endDate,
      FIXED_RATE,
      selectedStoreId
    );
    const storeRows = computeStoreNightPerformance(
      [],
      stores,
      ALL_CITIES,
      startDate,
      endDate,
      FIXED_RATE,
      selectedStoreId
    );
    const dailyRows = computeStoreDailySeries(
      [],
      selectedStoreId,
      true,
      startDate,
      endDate,
      FIXED_RATE,
      true
    );

    assert.equal(cityRows.length, 1);
    assert.equal(cityRows[0].city, 'Hyderabad');
    assert.equal(cityRows[0].nightStores, 1);
    assert.equal(cityRows[0].storeNights, 7);
    assert.equal(cityRows[0].nightOrders, 0);
    assert.equal(cityRows[0].nightFixedCost, 7 * FIXED_RATE);
    assert.equal(cityRows[0].nightTotalCm, -(7 * FIXED_RATE));
    assert.equal(cityRows[0].nightCmPerOrder, null);

    assert.equal(storeRows.length, 1);
    assert.equal(storeRows[0].store_id, selectedStoreId);
    assert.equal(storeRows[0].nightOrders, 0);
    assert.equal(storeRows[0].fixedCost, 7 * FIXED_RATE);
    assert.equal(storeRows[0].totalCm, -(7 * FIXED_RATE));
    assert.equal(storeRows[0].cmPerOrder, null);

    assert.equal(dailyRows.length, 7);
    assert.equal(
      dailyRows.reduce((sum, d) => sum + d.fixedNightCost, 0),
      7 * FIXED_RATE
    );
    assert.ok(dailyRows.every((d) => d.nightOrders === 0 && d.nightCmPerOrder === null));
  });

  it('5. keeps default verified benchmark unchanged at -₹21.52 night CM/order', () => {
    const postRows = filterDailyStore(dailyStore, {
      cities: ALL_CITIES,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch',
      storeId: null,
    });
    const nightRows = postRows.filter((r) => r.daypart === 'night');
    const nightStoreMap = getNightStoreCountMap(stores);
    const totalNightStores = ALL_CITIES.reduce((s, c) => s + (nightStoreMap[c] ?? 0), 0);
    const totalFixedCost = 56 * totalNightStores * FIXED_RATE;

    const stats = computeDaypartStats(nightRows, totalFixedCost);
    const cityRows = computeCityPerformance(
      postRows,
      ALL_CITIES,
      stores,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      FIXED_RATE,
      null
    );

    assert.equal(totalNightStores, 16);
    assert.equal(totalFixedCost, 2060800);
    assert.equal(stats.orders, 29343);
    assert.equal(round2(stats.cmPerOrder ?? 0), -21.52);
    assert.equal(
      cityRows.reduce((sum, c) => sum + c.nightFixedCost, 0),
      2060800
    );
    assert.equal(
      round2(cityRows.reduce((sum, c) => sum + c.nightTotalCm, 0) / stats.orders),
      -21.52
    );
  });
});
