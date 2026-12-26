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
  StoreDimension,
} from '../src/types/analytics.ts';
import {
  DATA_URLS,
  DEFAULT_MAX_DATE,
  LAUNCH_DATE,
} from '../src/data/constants.ts';
import {
  computeCityPerformance,
  computeDailyTrend,
  computeDaypartStats,
  computeStoreNightPerformance,
  countPostLaunchNights,
  filterDailyStore,
  getActiveNightStores,
  getNightStoreCountMap,
} from '../src/data/dailyStoreMetrics.ts';
import {
  computeCityAllocationBalance,
  computeControlFeeScenario,
  computeExperimentSummary,
  computeWelchInference,
  filterExperimentCells,
} from '../src/data/experimentMetrics.ts';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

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
  assert.equal(parsed.errors.length, 0, `Unexpected CSV parse errors in ${filePath}`);
  return parsed.data;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

const rawDaily = readCsv<Record<string, string>>(assetPath(DATA_URLS.dailyStore));
const rawStores = readCsv<Record<string, string>>(assetPath(DATA_URLS.stores));
const experimentSummary: ExperimentSummaryFile = JSON.parse(
  fs.readFileSync(assetPath(DATA_URLS.experimentSummary), 'utf8')
);
const costSheet: CostSheet = JSON.parse(fs.readFileSync(assetPath(DATA_URLS.costSheet), 'utf8'));

const dailyStore: DailyStoreRow[] = rawDaily.map((r) => ({
  date: r.date.trim(),
  store_id: r.store_id.trim(),
  city: r.city.trim() as CityName,
  daypart: r.daypart.trim() as Daypart,
  experiment_group: r.experiment_group.trim() as ExperimentGroup,
  orders: Number(r.orders),
  gmv: Number(r.gmv),
  refunds: Number(r.refunds),
  net_revenue: Number(r.net_revenue),
  rider_cost: Number(r.rider_cost),
  packaging: Number(r.packaging),
  on_time: Number(r.on_time),
}));

const stores: StoreDimension[] = rawStores.map((r) => ({
  store_id: r.store_id.trim(),
  city: r.city.trim() as CityName,
  night_enabled: String(r.night_enabled).trim().toLowerCase() === 'true',
}));

const allCities: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

describe('Zero-order night store-night accounting', () => {
  it('incurs full fixed cost and returns null per-order denominators when night orders are zero', () => {
    const startDate = '2026-10-01';
    const endDate = '2026-10-03'; // 3 post-launch nights
    const nights = countPostLaunchNights(startDate, endDate);
    assert.equal(nights, 3);

    const activeNightStores = getActiveNightStores(stores, allCities);
    assert.equal(activeNightStores.length, 16);

    const fixedCost =
      nights * activeNightStores.length * costSheet.night_store_cost_per_store_per_night_inr;
    assert.equal(fixedCost, 3 * 16 * 2300);

    const stats = computeDaypartStats([], fixedCost);
    assert.equal(stats.orders, 0);
    assert.equal(stats.fixedStoreCost, 110400);
    assert.equal(stats.cmAfterStoreCost, -110400);
    assert.equal(stats.cmPerOrder, null);
    assert.equal(stats.cmBeforeStorePerOrder, null);
    assert.equal(stats.storeCostPerOrder, null);
    assert.equal(stats.aov, null);
    assert.equal(stats.onTimePct, null);
    assert.equal(stats.refundRatePct, null);

    const storeRows = computeStoreNightPerformance(
      [],
      stores,
      allCities,
      startDate,
      endDate,
      costSheet.night_store_cost_per_store_per_night_inr
    );
    assert.equal(storeRows.length, 16);
    for (const s of storeRows) {
      assert.equal(s.nightOrders, 0);
      assert.equal(s.fixedCost, 6900);
      assert.equal(s.totalCm, -6900);
      assert.equal(s.cmPerOrder, null);
      assert.equal(s.onTimePct, null);
      assert.equal(s.refundRatePct, null);
    }

    const cityRows = computeCityPerformance(
      [],
      allCities,
      stores,
      startDate,
      endDate,
      costSheet.night_store_cost_per_store_per_night_inr
    );
    assert.equal(cityRows.length, 4);
    for (const c of cityRows) {
      assert.equal(c.nightOrders, 0);
      assert.equal(c.storeNights, 12);
      assert.equal(c.nightFixedCost, 27600);
      assert.equal(c.nightTotalCm, -27600);
      assert.equal(c.nightCmPerOrder, null);
    }
  });

  it('tracks zero-order fixed-cost losses in daily trend using dynamic store counts', () => {
    const dayOnlyRows: DailyStoreRow[] = [
      {
        date: '2026-10-05',
        store_id: 'SBEN00',
        city: 'Bengaluru',
        daypart: 'day',
        experiment_group: 'control',
        orders: 10,
        gmv: 5000,
        refunds: 0,
        net_revenue: 1100,
        rider_cost: 340,
        packaging: 70,
        on_time: 8,
      },
    ];
    const trend = computeDailyTrend(dayOnlyRows, 2300, 6);
    assert.equal(trend.length, 1);
    assert.equal(trend[0].nightOrders, 0);
    assert.equal(trend[0].nightFixedCost, 13800);
    assert.equal(trend[0].nightTotalCm, -13800);
    assert.equal(trend[0].nightCmPerOrder, null);
  });

  it('derives store counts dynamically from stores.csv without hardcoded 4-store fallback', () => {
    const customStores: StoreDimension[] = [
      { store_id: 'SBEN00', city: 'Bengaluru', night_enabled: true },
      { store_id: 'SBEN01', city: 'Bengaluru', night_enabled: true },
      { store_id: 'SMUM00', city: 'Mumbai', night_enabled: true },
      { store_id: 'SMUM01', city: 'Mumbai', night_enabled: false },
    ];
    const map = getNightStoreCountMap(customStores);
    assert.deepEqual(map, {
      Bengaluru: 2,
      Mumbai: 1,
      Gurugram: 0,
      Hyderabad: 0,
    });

    const cityRows = computeCityPerformance(
      [],
      ['Bengaluru', 'Mumbai', 'Gurugram'],
      customStores,
      '2026-10-01',
      '2026-10-02',
      2300
    );
    const byCity = Object.fromEntries(cityRows.map((c) => [c.city, c]));
    assert.equal(byCity.Bengaluru.nightStores, 2);
    assert.equal(byCity.Bengaluru.nightFixedCost, 9200);
    assert.equal(byCity.Mumbai.nightStores, 1);
    assert.equal(byCity.Mumbai.nightFixedCost, 4600);
    assert.equal(byCity.Gurugram, undefined);

    const scenario = computeControlFeeScenario(
      [],
      ['Bengaluru', 'Mumbai', 'Gurugram'],
      customStores,
      2300,
      10
    );
    const scenByCity = Object.fromEntries(scenario.map((s) => [s.city, s]));
    assert.equal(scenByCity.Bengaluru.nightStores, 2);
    assert.equal(scenByCity.Mumbai.nightStores, 1);
    assert.equal(scenByCity.Gurugram.nightStores, 0);
    assert.equal(scenByCity.Gurugram.actualMargin8Weeks, 0);
  });

  it('computes each city individually matching post-launch benchmarks', () => {
    const expected: Record<CityName, { orders: number; cmPerOrder: number; totalCm: number }> = {
      Bengaluru: { orders: 10070, cmPerOrder: -1.77, totalCm: -17816 },
      Mumbai: { orders: 8973, cmPerOrder: -9.41, totalCm: -84422 },
      Gurugram: { orders: 5239, cmPerOrder: -50.65, totalCm: -265380 },
      Hyderabad: { orders: 5061, cmPerOrder: -52.14, totalCm: -263896 },
    };
    for (const city of allCities) {
      const rows = filterDailyStore(dailyStore, {
        cities: [city],
        startDate: LAUNCH_DATE,
        endDate: DEFAULT_MAX_DATE,
        datePreset: 'since_launch',
      });
      const cityStores = getActiveNightStores(stores, [city]);
      assert.equal(cityStores.length, 4);
      const storeRows = computeStoreNightPerformance(
        rows,
        stores,
        [city],
        LAUNCH_DATE,
        DEFAULT_MAX_DATE,
        costSheet.night_store_cost_per_store_per_night_inr
      );
      assert.equal(storeRows.length, 4);

      const cityPerf = computeCityPerformance(
        rows,
        [city],
        stores,
        LAUNCH_DATE,
        DEFAULT_MAX_DATE,
        costSheet.night_store_cost_per_store_per_night_inr
      );
      assert.equal(cityPerf.length, 1);
      assert.equal(cityPerf[0].nightOrders, expected[city].orders);
      assert.equal(roundTo(cityPerf[0].nightCmPerOrder ?? 0, 2), expected[city].cmPerOrder);
      assert.equal(Math.round(cityPerf[0].nightTotalCm), expected[city].totalCm);
    }
  });
});

describe('Exact Welch–Satterthwaite Experiment Inference from Sufficient Statistics', () => {
  const cells = filterExperimentCells(experimentSummary.cells, allCities);
  const summary = computeExperimentSummary(cells);

  it('reconciles night orders per assigned user (Free − Control)', () => {
    const t = summary.nightOrdersCi;
    assert.equal(t.nTreatment, 21098);
    assert.equal(t.nControl, 20902);
    assert.equal(roundTo(t.diff, 5), 0.09658);
    assert.equal(roundTo(t.low, 5), 0.06696);
    assert.equal(roundTo(t.high, 5), 0.12619);
    assert.ok(t.pValue > 1e-10 && t.pValue < 2.5e-10, `Unexpected p-value: ${t.pValue}`);
    assert.equal(t.significant, true);
  });

  it('reconciles all-order CM per assigned user (Free − Control)', () => {
    const t = summary.marginCi;
    assert.equal(roundTo(t.diff, 2), -7.47);
    assert.equal(roundTo(t.low, 2), -13.77);
    assert.equal(roundTo(t.high, 2), -1.16);
    assert.ok(Math.abs(t.pValue - 0.0204) < 0.001, `Unexpected p-value: ${t.pValue}`);
    assert.equal(t.significant, true);
  });

  it('reconciles night CM per assigned user (Free − Control)', () => {
    const t = summary.cmNightCi;
    assert.equal(roundTo(t.diff, 2), -12.48);
    assert.equal(roundTo(t.low, 2), -14.16);
    assert.equal(roundTo(t.high, 2), -10.8);
    assert.ok(t.pValue > 1e-48 && t.pValue < 1e-47, `Unexpected p-value: ${t.pValue}`);
    assert.equal(t.significant, true);
  });

  it('reconciles pre-period balance (orders/user, SMD, and Welch p-value)', () => {
    const bal = summary.preOrdersBalanceTest;
    assert.equal(roundTo(summary.control.prePerUser, 4), 3.4141);
    assert.equal(roundTo(summary.free.prePerUser, 4), 3.4076);
    assert.ok(Math.abs(bal.smd - -0.00215) < 0.0001, `Unexpected SMD: ${bal.smd}`);
    assert.ok(Math.abs(bal.pValue - 0.826) < 0.005, `Unexpected p-value: ${bal.pValue}`);
    assert.equal(bal.significant, false);
  });

  it('reconciles city treatment allocation chi-square test', () => {
    const alloc = computeCityAllocationBalance(cells, allCities);
    assert.equal(alloc.df, 3);
    assert.ok(Math.abs(alloc.pValue - 0.492) < 0.005, `Unexpected chi-sq p-value: ${alloc.pValue}`);
    assert.equal(alloc.imbalanced, false);
  });

  it('never labels an effect significant when p >= 0.05', () => {
    const nonsig = computeWelchInference(10.0, 25, 100, 9.5, 25, 100);
    assert.ok(nonsig.pValue >= 0.05);
    assert.equal(nonsig.significant, false);
  });
});
