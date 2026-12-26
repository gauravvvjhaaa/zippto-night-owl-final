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
  DashboardData,
  Daypart,
  ExperimentGroup,
  ExperimentSummaryFile,
  HourlyCityRow,
  HourlyRiderCost,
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
  computeStoreNightPerformance,
  countPostLaunchNights,
  filterDailyStore,
  getNightStoreCountMap,
} from '../src/data/dailyStoreMetrics.ts';
import {
  computeCityExperimentBreakdown,
  filterExperimentCells,
} from '../src/data/experimentMetrics.ts';
import { computeHourlyEconomics, filterHourlyCity } from '../src/data/hourlyMetrics.ts';
import { buildVerifiedAnswers } from '../src/pages/AuditAndAnswers.tsx';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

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

const allCities: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

const dailyStore: DailyStoreRow[] = readCsv<Record<string, string>>(
  assetPath(DATA_URLS.dailyStore)
).map((r) => ({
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

const hourlyCity: HourlyCityRow[] = readCsv<Record<string, string>>(
  assetPath(DATA_URLS.hourlyCity)
).map((r) => ({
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

const stores: StoreDimension[] = readCsv<Record<string, string>>(assetPath(DATA_URLS.stores)).map(
  (r) => ({
    store_id: r.store_id.trim(),
    city: r.city.trim() as CityName,
    night_enabled: String(r.night_enabled).trim().toLowerCase() === 'true',
  })
);

const hourlyRiderCost: HourlyRiderCost[] = readCsv<Record<string, string>>(
  assetPath(DATA_URLS.hourlyRiderCost)
).map((r) => ({
  hour: Number(r.hour),
  rider_cost_per_order: Number(r.rider_cost_per_order),
}));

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

const dashboardData: DashboardData = {
  dailyStore,
  hourlyCity,
  experimentSummary,
  weeklyRetention,
  auditSummary,
  stores,
  hourlyRiderCost,
  costSheet,
  allCities,
  minDate: DEFAULT_MIN_DATE,
  maxDate: DEFAULT_MAX_DATE,
};

describe('QA — All 12 Verified Business Answers (Q1–Q12)', () => {
  const answers = buildVerifiedAnswers(dashboardData);
  const byId = Object.fromEntries(answers.map((a) => [a.id, a]));

  it('produces all 12 answers with non-empty definitions, sources, and references', () => {
    assert.equal(answers.length, 12);
    for (let i = 1; i <= 12; i++) {
      const row = byId[`Q${i}`];
      assert.ok(row, `Missing Q${i}`);
      assert.ok(row.answer.length > 0, `Empty answer for Q${i}`);
      assert.ok(row.definition.length > 0, `Empty definition for Q${i}`);
      assert.ok(row.source.length > 0, `Empty source for Q${i}`);
      assert.ok(row.reference.length > 0, `Empty reference for Q${i}`);
    }
  });

  it('matches every benchmark figure across Q1–Q12', () => {
    assert.match(byId.Q1.answer, /3,16,981/);
    assert.match(byId.Q2.answer, /Bengaluru.*Mumbai.*Gurugram.*Hyderabad/);
    assert.match(byId.Q3.answer, /16\.89%/);
    assert.match(byId.Q4.answer, /475\.08/);
    assert.match(byId.Q4.answer, /575\.30/);
    assert.match(byId.Q5.answer, /80\.31%/);
    assert.match(byId.Q5.answer, /66\.58%/);
    assert.match(byId.Q6.answer, /21\.52/);
    assert.match(byId.Q6.answer, /48\.71/);
    assert.match(byId.Q6.answer, /97\.17/);
    assert.match(byId.Q7.answer, /Hyderabad/);
    assert.match(byId.Q7.answer, /52\.14/);
    assert.match(byId.Q8.answer, /85\.72%/);
    assert.match(byId.Q9.answer, /2\.72%/);
    assert.match(byId.Q9.answer, /1\.81%/);
    assert.match(byId.Q10.answer, /3,702/);
    assert.match(byId.Q10.answer, /123/);
    assert.match(byId.Q11.answer, /1,02,224/);
    assert.match(byId.Q12.answer, /14\.85%/);
  });
});

describe('QA — City Filters, Date Presets, Custom Dates & Export Shapes', () => {
  it('filters every individual city cleanly across daily_store, hourly_city, and experiment', () => {
    let dailySum = 0;
    let hourlySum = 0;
    let userSum = 0;

    for (const city of allCities) {
      const f = {
        cities: [city],
        startDate: LAUNCH_DATE,
        endDate: DEFAULT_MAX_DATE,
        datePreset: 'since_launch' as const,
      };
      const dRows = filterDailyStore(dailyStore, f);
      const hRows = filterHourlyCity(hourlyCity, f);
      const eCells = filterExperimentCells(experimentSummary.cells, [city]);

      assert.ok(dRows.length > 0, `Expected daily rows for ${city}`);
      assert.ok(hRows.length > 0, `Expected hourly rows for ${city}`);
      assert.equal(eCells.length, 2, `Expected control + free cells for ${city}`);

      dailySum += dRows.reduce((s, r) => s + r.orders, 0);
      hourlySum += hRows.reduce((s, r) => s + r.orders, 0);
      userSum += eCells.reduce((s, c) => s + c.users, 0);
    }

    assert.equal(dailySum, 173726);
    assert.equal(hourlySum, 173726);
    assert.equal(userSum, 42000);
  });

  it('handles since_launch, full_period, pre_launch, and custom date windows accurately', () => {
    const preRows = filterDailyStore(dailyStore, {
      cities: allCities,
      startDate: DEFAULT_MIN_DATE,
      endDate: '2026-09-27',
      datePreset: 'pre_launch',
    });
    const preNightOrders = preRows
      .filter((r) => r.daypart === 'night')
      .reduce((s, r) => s + r.orders, 0);
    assert.equal(preNightOrders, 0);
    assert.equal(countPostLaunchNights(DEFAULT_MIN_DATE, '2026-09-27'), 0);

    const fullRows = filterDailyStore(dailyStore, {
      cities: allCities,
      startDate: DEFAULT_MIN_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'full_period',
    });
    const fullOrders = fullRows.reduce((s, r) => s + r.orders, 0);
    assert.equal(fullOrders, 316981);

    const customWeek = filterDailyStore(dailyStore, {
      cities: ['Bengaluru', 'Mumbai'],
      startDate: '2026-10-05',
      endDate: '2026-10-11',
      datePreset: 'custom',
    });
    assert.equal(countPostLaunchNights('2026-10-05', '2026-10-11'), 7);
    assert.ok(customWeek.length > 0);
    assert.ok(customWeek.every((r) => r.date >= '2026-10-05' && r.date <= '2026-10-11'));
    assert.ok(customWeek.every((r) => r.city === 'Bengaluru' || r.city === 'Mumbai'));
  });

  it('verifies CSV export payloads stay compact and cover every view type', () => {
    const f = {
      cities: allCities,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch' as const,
    };
    const hourlyExport = computeHourlyEconomics(filterHourlyCity(hourlyCity, f));
    assert.equal(hourlyExport.length, 24);

    const expExport = computeCityExperimentBreakdown(
      filterExperimentCells(experimentSummary.cells, allCities),
      allCities
    );
    assert.equal(expExport.length, 4);

    const cityExport = computeCityPerformance(
      filterDailyStore(dailyStore, f),
      allCities,
      stores,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      costSheet.night_store_cost_per_store_per_night_inr
    );
    assert.equal(cityExport.length, 4);

    const storeRows = computeStoreNightPerformance(
      [],
      stores,
      ['Hyderabad'],
      '2026-10-01',
      '2026-10-07',
      costSheet.night_store_cost_per_store_per_night_inr
    );
    const hydNightStores = getNightStoreCountMap(stores).Hyderabad;
    assert.equal(storeRows.length, hydNightStores);
    assert.ok(storeRows.every((s) => s.nightOrders === 0 && s.cmPerOrder === null));
    assert.ok(
      storeRows.every(
        (s) => s.fixedCost === 7 * costSheet.night_store_cost_per_store_per_night_inr
      )
    );

    const daypartZero = computeDaypartStats([], 7 * hydNightStores * 2300);
    assert.equal(daypartZero.cmPerOrder, null);
    assert.equal(daypartZero.cmAfterStoreCost, -64400);
  });

  it('confirms dist/ contains no raw order/customer/assignment/rider files when built', () => {
    if (!fs.existsSync(DIST_DIR)) return;
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    const files = walk(DIST_DIR).map((f) => path.relative(DIST_DIR, f));
    for (const f of files) {
      assert.doesNotMatch(
        f,
        /orders|customers|experiment_assignment|experiment_users|riders/i,
        `Forbidden raw file found in dist/: ${f}`
      );
    }
    assert.ok(files.some((f) => f.endsWith('Zippto_CFO_Report.pdf')));
  });
});
