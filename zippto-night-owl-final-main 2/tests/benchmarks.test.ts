import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import Papa from 'papaparse';
import type {
  AuditSummary,
  CityName,
  CostSheet,
  DailyStoreRow,
  Daypart,
  ExperimentGroup,
  ExperimentSummaryFile,
  HourlyCityRow,
  StoreDimension,
  WeeklyRetentionFile,
} from '../src/types/analytics.ts';
import {
  DATA_URLS,
  DEFAULT_MAX_DATE,
  DEFAULT_MIN_DATE,
  LAUNCH_DATE,
} from '../src/data/constants.ts';
import {
  computeCityPerformance,
  computeDaypartStats,
  countPostLaunchNights,
  filterDailyStore,
  getNightStoreCountMap,
} from '../src/data/dailyStoreMetrics.ts';
import {
  computeExperimentSummary,
  filterExperimentCells,
} from '../src/data/experimentMetrics.ts';
import {
  computeHourlyEconomics,
  filterHourlyCity,
} from '../src/data/hourlyMetrics.ts';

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
const rawHourly = readCsv<Record<string, string>>(assetPath(DATA_URLS.hourlyCity));
const rawStores = readCsv<Record<string, string>>(assetPath(DATA_URLS.stores));
const experimentSummary: ExperimentSummaryFile = JSON.parse(
  fs.readFileSync(assetPath(DATA_URLS.experimentSummary), 'utf8')
);
const weeklyRetention: WeeklyRetentionFile = JSON.parse(
  fs.readFileSync(assetPath(DATA_URLS.weeklyRetention), 'utf8')
);
const auditSummary: AuditSummary = JSON.parse(
  fs.readFileSync(assetPath(DATA_URLS.auditSummary), 'utf8')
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

const hourlyCity: HourlyCityRow[] = rawHourly.map((r) => ({
  date: r.date.trim(),
  city: r.city.trim() as CityName,
  hour: Number(r.hour),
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

const defaultFilters = {
  cities: allCities,
  startDate: LAUNCH_DATE,
  endDate: DEFAULT_MAX_DATE,
  datePreset: 'since_launch' as const,
};

describe('Zippto Night Owl — Compact Public Asset & Pipeline Integrity', () => {
  it('excludes raw order, customer, assignment, and user-level CSVs from public/', () => {
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    const files = walk(PUBLIC_DIR).map((f) => path.relative(PUBLIC_DIR, f));
    for (const f of files) {
      assert.doesNotMatch(f, /orders|customers|experiment_assignment|experiment_users|riders/i);
    }
    assert.ok(files.includes(path.join('reports', 'Zippto_CFO_Report.pdf')));
    assert.equal(files.length, 9);
  });

  it('loads expected row counts, audit summary, and store dimensions', () => {
    assert.equal(dailyStore.length, 8064);
    assert.equal(experimentSummary.cells.length, 8);
    assert.equal(auditSummary.rawRows, 340249);
    assert.equal(auditSummary.duplicateRowsRemoved, 3702);
    assert.equal(auditSummary.duplicateRefundRows, 123);
    assert.equal(auditSummary.utcRowsConvertedToIst, 102224);
    assert.equal(auditSummary.unlinkedRefundCount, 0);
    assert.equal(stores.length, 28);
    assert.ok(weeklyRetention.seriesByCity.all.length === 5);

    const nightStoreMap = getNightStoreCountMap(stores);
    assert.deepEqual(nightStoreMap, {
      Bengaluru: 4,
      Mumbai: 4,
      Gurugram: 4,
      Hyderabad: 4,
    });
  });

  it('reconciles 16-week cleaned delivered orders to 316,981', () => {
    const fullRows = filterDailyStore(dailyStore, {
      cities: allCities,
      startDate: DEFAULT_MIN_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'full_period',
    });
    const deliveredOrders = fullRows.reduce((sum, r) => sum + r.orders, 0);
    assert.equal(deliveredOrders, 316981);
    assert.equal(auditSummary.deliveredOrders16Weeks, 316981);
  });
});

describe('Zippto Night Owl — Verified Default Post-Launch Metrics (28 Sep – 22 Nov 2026)', () => {
  const postLaunchRows = filterDailyStore(dailyStore, defaultFilters);
  const nightRows = postLaunchRows.filter((r) => r.daypart === 'night');
  const dayRows = postLaunchRows.filter((r) => r.daypart === 'day');

  const nights = countPostLaunchNights(LAUNCH_DATE, DEFAULT_MAX_DATE);
  const nightStoreMap = getNightStoreCountMap(stores);
  const activeNightStores = allCities.reduce((sum, city) => sum + nightStoreMap[city], 0);
  const fixedNightCost =
    nights * activeNightStores * costSheet.night_store_cost_per_store_per_night_inr;

  const nightStats = computeDaypartStats(nightRows, fixedNightCost);
  const dayStats = computeDaypartStats(dayRows, 0);

  it('computes exact post-launch store-nights and fixed cost', () => {
    assert.equal(nights, 56);
    assert.equal(activeNightStores, 16);
    assert.equal(nights * activeNightStores, 896);
    assert.equal(fixedNightCost, 2060800);
  });

  it('matches 16.89% night share of orders', () => {
    assert.equal(nightStats.orders, 29343);
    assert.equal(dayStats.orders, 144383);
    const nightSharePct = (100 * nightStats.orders) / (nightStats.orders + dayStats.orders);
    assert.equal(roundTo(nightSharePct, 2), 16.89);
  });

  it('matches ₹475.08 night / ₹575.30 day AOV', () => {
    assert.ok(nightStats.aov !== null && dayStats.aov !== null);
    assert.equal(roundTo(nightStats.aov, 2), 475.08);
    assert.equal(roundTo(dayStats.aov, 2), 575.3);
  });

  it('matches 80.31% night / 66.58% day on-time delivery rate', () => {
    assert.ok(nightStats.onTimePct !== null && dayStats.onTimePct !== null);
    assert.equal(roundTo(nightStats.onTimePct, 2), 80.31);
    assert.equal(roundTo(dayStats.onTimePct, 2), 66.58);
  });

  it('matches −₹21.52 night / ₹97.17 day contribution margin per order', () => {
    assert.ok(
      nightStats.cmPerOrder !== null &&
        nightStats.cmBeforeStorePerOrder !== null &&
        dayStats.cmPerOrder !== null
    );
    assert.equal(roundTo(nightStats.cmPerOrder, 2), -21.52);
    assert.equal(roundTo(nightStats.cmBeforeStorePerOrder, 2), 48.71);
    assert.equal(roundTo(dayStats.cmPerOrder, 2), 97.17);
  });

  it('matches 2.72% night / 1.81% day refund rate', () => {
    assert.ok(nightStats.refundRatePct !== null && dayStats.refundRatePct !== null);
    assert.equal(roundTo(nightStats.refundRatePct, 2), 2.72);
    assert.equal(roundTo(dayStats.refundRatePct, 2), 1.81);
  });

  it('matches city net GMV and night CM per order rankings', () => {
    const cityRows = computeCityPerformance(
      postLaunchRows,
      allCities,
      stores,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      costSheet.night_store_cost_per_store_per_night_inr
    );
    const byCity = Object.fromEntries(cityRows.map((row) => [row.city, row]));

    assert.equal(roundTo(byCity.Bengaluru.netGmv, 2), 32123771.74);
    assert.equal(roundTo(byCity.Mumbai.netGmv, 2), 29164027.49);
    assert.equal(roundTo(byCity.Gurugram.netGmv, 2), 17017372.66);
    assert.equal(roundTo(byCity.Hyderabad.netGmv, 2), 16815852.52);

    assert.ok(
      byCity.Hyderabad.nightCmPerOrder !== null &&
        byCity.Gurugram.nightCmPerOrder !== null &&
        byCity.Mumbai.nightCmPerOrder !== null &&
        byCity.Bengaluru.nightCmPerOrder !== null
    );
    assert.equal(roundTo(byCity.Hyderabad.nightCmPerOrder, 2), -52.14);
    assert.equal(roundTo(byCity.Gurugram.nightCmPerOrder, 2), -50.65);
    assert.equal(roundTo(byCity.Mumbai.nightCmPerOrder, 2), -9.41);
    assert.equal(roundTo(byCity.Bengaluru.nightCmPerOrder, 2), -1.77);
  });
});

describe('Zippto Night Owl — Verified Experiment & Repeat Rate Metrics', () => {
  const cells = filterExperimentCells(experimentSummary.cells, allCities);
  const summary = computeExperimentSummary(cells);

  it('matches assigned user counts and 85.72% night repeat rate', () => {
    assert.equal(summary.totalUsers, 42000);
    assert.equal(summary.control.users, 20902);
    assert.equal(summary.free.users, 21098);
    assert.equal(summary.activeNightUsers, 8968);
    assert.equal(summary.repeatNightUsers, 7687);
    assert.equal(roundTo(summary.overallRepeatRatePct, 2), 85.72);
  });

  it('matches +14.85% experiment lift in night orders per assigned user', () => {
    assert.equal(roundTo(summary.control.nightPerUser, 4), 0.6501);
    assert.equal(roundTo(summary.free.nightPerUser, 4), 0.7467);
    assert.equal(roundTo(summary.liftPct, 2), 14.85);
  });

  it('verifies balanced pre-launch orders per user and negative margin delta', () => {
    assert.equal(roundTo(summary.control.prePerUser, 4), 3.4141);
    assert.equal(roundTo(summary.free.prePerUser, 4), 3.4076);
    assert.equal(roundTo(summary.marginCi.diff, 2), -7.47);
  });
});

describe('Zippto Night Owl — Hourly Economics & Overhead Separation', () => {
  it('reconciles 24 IST hourly buckets to 316,981 total 16-week delivered orders', () => {
    const fullHourly = filterHourlyCity(hourlyCity, {
      cities: allCities,
      startDate: DEFAULT_MIN_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'full_period',
    });
    const buckets = computeHourlyEconomics(fullHourly);
    assert.equal(buckets.length, 24);
    assert.equal(buckets.reduce((s, r) => s + r.orders, 0), 316981);
    assert.equal(auditSummary.hourlyCityRows, 8959);
  });

  it('keeps 00:00–04:00 variable contribution strictly separate from ₹20,60,800 fixed cost', () => {
    const postHourly = filterHourlyCity(hourlyCity, defaultFilters);
    const buckets = computeHourlyEconomics(postHourly);
    const nightBuckets = buckets.filter((r) => r.isNight);
    const dayBuckets = buckets.filter((r) => !r.isNight);

    assert.equal(nightBuckets.length, 4);
    assert.deepEqual(
      nightBuckets.map((r) => r.hour),
      [0, 1, 2, 3]
    );

    const nightOrders = nightBuckets.reduce((s, r) => s + r.orders, 0);
    const dayOrders = dayBuckets.reduce((s, r) => s + r.orders, 0);
    assert.equal(nightOrders, 29343);
    assert.equal(dayOrders, 144383);

    const nightVarCm = nightBuckets.reduce((s, r) => s + r.variableCmTotal, 0);
    assert.equal(roundTo(nightVarCm / nightOrders, 2), 48.71);

    const nights = countPostLaunchNights(LAUNCH_DATE, DEFAULT_MAX_DATE);
    const nightStoreMap = getNightStoreCountMap(stores);
    const activeNightStores = allCities.reduce((s, c) => s + nightStoreMap[c], 0);
    const fixedNightCost =
      nights * activeNightStores * costSheet.night_store_cost_per_store_per_night_inr;
    assert.equal(fixedNightCost, 2060800);
    assert.equal(roundTo((nightVarCm - fixedNightCost) / nightOrders, 2), -21.52);
  });
});
