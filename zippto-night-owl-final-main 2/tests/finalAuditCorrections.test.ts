import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import Papa from 'papaparse';
import {
  computeDecisionLabScenario,
  deriveDecisionLabBaseline,
  getDefaultDecisionLabInputs,
} from '../src/data/decisionLab';
import { generateSmartInsights } from '../src/data/smartInsights';
import {
  computeHourlyCoverageManifest,
  computeHourlyEconomics,
} from '../src/data/hourlyMetrics';
import {
  isValidIsoCalendarDate,
  NET_REVENUE_ROUNDING_TOLERANCE_INR,
  validateDashboardDatasets,
} from '../src/data/dataLoader';
import { parseCsvWithPapa } from '../scripts/buildData';
import type {
  AuditSummary,
  CostSheet,
  DashboardFilters,
  ExperimentSummaryFile,
  HourlyCityRow,
  WeeklyRetentionFile,
} from '../src/types/analytics';

const DATA_DIR = path.resolve(process.cwd(), 'public/data');

function readCsvRecords(filename: string): Array<Record<string, string>> {
  const raw = fs.readFileSync(path.join(DATA_DIR, filename), 'utf8');
  const parsed = Papa.parse<Record<string, string>>(raw, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false,
  });
  assert.equal(parsed.errors.length, 0, `Parse errors in ${filename}`);
  return parsed.data;
}

function loadRawInputs() {
  return {
    rawDaily: readCsvRecords('daily_store.csv'),
    rawHourlyCity: readCsvRecords('hourly_city.csv'),
    rawStores: readCsvRecords('stores.csv'),
    rawHourlyCost: readCsvRecords('cost_rider_by_hour.csv'),
    experimentSummary: JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'experiment_summary.json'), 'utf8')
    ) as ExperimentSummaryFile,
    weeklyRetention: JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'weekly_retention.json'), 'utf8')
    ) as WeeklyRetentionFile,
    auditSummary: JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'audit_summary.json'), 'utf8')
    ) as AuditSummary,
    costSheet: JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'cost_sheet.json'), 'utf8')
    ) as CostSheet,
  };
}

describe('Final Audit Corrections — Decision Lab', () => {
  const dataset = validateDashboardDatasets(loadRawInputs());
  const defaultFilters: DashboardFilters = {
    cities: [...dataset.allCities],
    datePreset: 'since_launch',
    startDate: '2026-09-28',
    endDate: '2026-11-22',
    daypart: 'all',
    experimentGroup: 'all',
    storeId: null,
  };

  it('produces exact zero deltas at default inputs', () => {
    const rows = dataset.dailyStore.filter(
      (r) => r.date >= defaultFilters.startDate && r.date <= defaultFilters.endDate
    );
    const baseline = deriveDecisionLabBaseline(rows, defaultFilters, dataset.stores, dataset.costSheet);
    const result = computeDecisionLabScenario(baseline, getDefaultDecisionLabInputs(baseline));

    assert.equal(result.delta.nightOrders, 0);
    assert.equal(result.delta.variableCmTotal, 0);
    assert.equal(result.delta.fixedNightCost, 0);
    assert.equal(result.delta.fullyLoadedCm, 0);
    assert.equal(result.delta.cmPerOrder, 0);
    assert.equal(result.delta.variableCmPerOrder, 0);
    assert.equal(result.delta.breakEvenOrdersPerStoreNight, 0);
  });

  it('excludes fixed cost from BOTH baseline and scenario when a single arm is selected', () => {
    for (const arm of ['control', 'free_delivery'] as const) {
      const filters: DashboardFilters = { ...defaultFilters, experimentGroup: arm };
      const rows = dataset.dailyStore.filter(
        (r) =>
          r.date >= filters.startDate &&
          r.date <= filters.endDate &&
          r.experiment_group === arm
      );
      const baseline = deriveDecisionLabBaseline(rows, filters, dataset.stores, dataset.costSheet);
      const inputs = getDefaultDecisionLabInputs(baseline);
      const result = computeDecisionLabScenario(baseline, {
        ...inputs,
        operatingStores: 12,
        operatingNights: 40,
      });

      assert.equal(baseline.singleArmExcludedFixedCost, true);
      assert.equal(baseline.fixedNightCost, 0);
      assert.equal(result.scenario.fixedNightCost, 0);
      assert.equal(result.delta.fixedNightCost, 0);
      assert.equal(result.scenario.fullyLoadedCm, result.scenario.variableCmTotal);
      assert.equal(result.scenario.cmPerOrder, result.scenario.variableCmPerOrder);
      assert.equal(baseline.breakEvenTotalOrders, null);
      assert.equal(baseline.breakEvenOrdersPerStoreNight, null);
      assert.equal(result.scenario.breakEvenTotalOrders, null);
      assert.equal(result.scenario.breakEvenOrdersPerStoreNight, null);
    }
  });

  it('allows negative net revenue per order when subsidy exceeds net revenue (no ₹0 floor)', () => {
    const rows = dataset.dailyStore.filter(
      (r) => r.date >= defaultFilters.startDate && r.date <= defaultFilters.endDate
    );
    const baseline = deriveDecisionLabBaseline(rows, defaultFilters, dataset.stores, dataset.costSheet);
    const inputs = {
      ...getDefaultDecisionLabInputs(baseline),
      extraSubsidyPerOrderInr: 600,
    };
    const result = computeDecisionLabScenario(baseline, inputs);

    assert.ok(result.scenario.netRevenuePerOrder !== null);
    assert.ok(result.scenario.netRevenuePerOrder < 0, 'netRevenuePerOrder must go negative');
    assert.equal(result.scenario.breakEvenOrdersPerStoreNight, null);
  });
});

describe('Final Audit Corrections — Smart Insights & Experiment Hierarchy', () => {
  const dataset = validateDashboardDatasets(loadRawInputs());

  it('surfaces primary vs secondary outcomes with raw and Holm-adjusted p-values and paused filters', () => {
    const filters: DashboardFilters = {
      cities: [...dataset.allCities],
      datePreset: 'since_launch',
      startDate: '2026-09-28',
      endDate: '2026-11-22',
      daypart: 'all',
      experimentGroup: 'all',
      storeId: null,
    };
    const insights = generateSmartInsights({
      filteredDailyRows: dataset.dailyStore.filter(
        (r) => r.date >= filters.startDate && r.date <= filters.endDate
      ),
      filteredHourlyRows: dataset.hourlyCity.filter(
        (r) => r.date >= filters.startDate && r.date <= filters.endDate
      ),
      filteredExperimentCells: dataset.experimentSummary.cells,
      filters,
      stores: dataset.stores,
      costSheet: dataset.costSheet,
    });

    const expCard = insights.find((i) => i.id === 'experiment-tradeoff');
    assert.ok(expCard, 'experiment-tradeoff insight missing');
    assert.match(expCard.comparison, /raw p=/i);
    assert.match(expCard.comparison, /Holm p=/i);
    assert.match(expCard.summary, /Primary outcome/i);
    assert.match(expCard.dateRange, /paused/i);
  });
});

describe('Final Audit Corrections — Hourly Coverage Manifest', () => {
  const dataset = validateDashboardDatasets(loadRawInputs());

  it('distinguishes reported, confirmed_zero, and unavailable hours accurately', () => {
    const syntheticRows: HourlyCityRow[] = [
      {
        date: '2026-10-01',
        city: 'Bengaluru',
        hour: 0,
        orders: 10,
        gmv: 5000,
        refunds: 0,
        net_revenue: 1100,
        rider_cost: 500,
        packaging: 70,
        on_time: 9,
      },
      {
        date: '2026-10-01',
        city: 'Bengaluru',
        hour: 1,
        orders: 0,
        gmv: 0,
        refunds: 0,
        net_revenue: 0,
        rider_cost: 0,
        packaging: 0,
        on_time: 0,
      },
    ];

    const manifest = computeHourlyCoverageManifest(syntheticRows, ['Bengaluru'], ['2026-10-01']);
    assert.equal(manifest.entries[0].status, 'reported');
    assert.equal(manifest.entries[1].status, 'confirmed_zero');
    assert.equal(manifest.entries[4].status, 'unavailable');

    const econ = computeHourlyEconomics(syntheticRows);
    assert.equal(econ[0].availability, 'reported');
    assert.equal(econ[1].availability, 'confirmed_zero');
    assert.equal(econ[1].ordersDisplay, 0);
    assert.equal(econ[4].availability, 'unavailable');
    assert.equal(econ[4].ordersDisplay, null);
  });

  it('marks hours 04:00 and 05:00 as unavailable across all 448 city-dates in public hourly_city.csv', () => {
    const manifest = computeHourlyCoverageManifest(dataset.hourlyCity);
    assert.equal(manifest.expectedCityDates, 448);
    assert.deepEqual(manifest.unavailableHours, [4, 5]);
    assert.equal(manifest.entries[4].missingCityDates, 448);
    assert.equal(manifest.entries[5].missingCityDates, 448);
  });
});

describe('Final Audit Corrections — Strict Validation & PapaParse', () => {
  it('validates real ISO calendar dates accurately', () => {
    assert.equal(isValidIsoCalendarDate('2026-09-28'), true);
    assert.equal(isValidIsoCalendarDate('2026-02-28'), true);
    assert.equal(isValidIsoCalendarDate('2026-02-30'), false);
    assert.equal(isValidIsoCalendarDate('2026-13-01'), false);
    assert.equal(isValidIsoCalendarDate('2026-9-1'), false);
  });

  it('reconciles public daily_store and hourly_city within documented ₹1.00 rounding tolerance', () => {
    const validated = validateDashboardDatasets(loadRawInputs());
    const dailyOrders = validated.dailyStore.reduce((s, r) => s + r.orders, 0);
    const hourlyOrders = validated.hourlyCity.reduce((s, r) => s + r.orders, 0);
    const dailyNr = validated.dailyStore.reduce((s, r) => s + r.net_revenue, 0);
    const hourlyNr = validated.hourlyCity.reduce((s, r) => s + r.net_revenue, 0);
    assert.equal(dailyOrders, 316981);
    assert.equal(hourlyOrders, 316981);
    assert.ok(Math.abs(hourlyNr - dailyNr) <= NET_REVENUE_ROUNDING_TOLERANCE_INR);
  });

  it('rejects bad date, invalid boolean, on_time > orders, duplicate keys, and store-city mismatch', () => {
    const base = loadRawInputs();
    const miniStore = [base.rawStores[0]];
    const sid = miniStore[0].store_id;
    const city = miniStore[0].city;
    const otherCity = city === 'Bengaluru' ? 'Mumbai' : 'Bengaluru';
    const baseDaily = {
      date: '2026-10-01',
      store_id: sid,
      city,
      daypart: 'night',
      experiment_group: 'control',
      orders: '10',
      gmv: '5000',
      refunds: '0',
      net_revenue: '1100',
      rider_cost: '500',
      packaging: '70',
      on_time: '8',
    };
    const makePayload = (
      rawDaily: Array<Record<string, string>>,
      rawStores = miniStore,
      rawHourlyCity: Array<Record<string, string>> = []
    ) => ({
      ...base,
      rawStores,
      rawDaily,
      rawHourlyCity,
    });

    assert.throws(() => validateDashboardDatasets(makePayload([{ ...baseDaily, date: '2026-02-30' }])), /Invalid calendar date/);
    assert.throws(() => validateDashboardDatasets(makePayload([baseDaily], [{ ...miniStore[0], night_enabled: 'yes' }])), /Invalid boolean/);
    assert.throws(() => validateDashboardDatasets(makePayload([{ ...baseDaily, on_time: '12' }])), /exceeds orders/);
    assert.throws(() => validateDashboardDatasets(makePayload([baseDaily, baseDaily])), /Duplicate composite key/);
    assert.throws(() => validateDashboardDatasets(makePayload([{ ...baseDaily, city: otherCity }])), /Store-to-city mismatch/);
    assert.throws(
      () =>
        validateDashboardDatasets(
          makePayload([baseDaily], miniStore, [
            {
              date: '2026-10-01',
              city,
              hour: '12.5',
              orders: '10',
              gmv: '5000',
              refunds: '0',
              net_revenue: '1100',
              rider_cost: '500',
              packaging: '70',
              on_time: '8',
            },
          ])
        ),
      /Invalid integer value/
    );
  });

  it('parseCsvWithPapa handles quoted commas, escaped quotes, and embedded newlines', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zippto-papa-'));
    try {
      const file = path.join(tmp, 'quoted.csv');
      fs.writeFileSync(
        file,
        'order_id,note,city\n"ORD-1","hello, ""quoted""\nline 2","Bengaluru"\n',
        'utf8'
      );
      const rows = parseCsvWithPapa(file);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].order_id, 'ORD-1');
      assert.equal(rows[0].note, 'hello, "quoted"\nline 2');
      assert.equal(rows[0].city, 'Bengaluru');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('Final Audit Corrections — Regenerated CFO PDF', () => {
  it('is a valid 3-page PDF 1.4 containing corrected audit-verified figures', () => {
    const pdfPath = path.resolve(process.cwd(), 'public/reports/Zippto_CFO_Report.pdf');
    assert.ok(fs.existsSync(pdfPath), 'Zippto_CFO_Report.pdf missing');
    const buf = fs.readFileSync(pdfPath);
    const text = buf.toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4'), 'PDF header invalid');
    assert.ok(text.trimEnd().endsWith('%%EOF'), 'PDF EOF trailer missing');
    assert.match(text, /\/Count 3/);
    assert.match(text, /47\.2/);
    assert.match(text, /37\.1/);
    assert.match(text, /0\.69 lakh/);
    assert.match(text, /85\.72%/);
    assert.match(text, /31\.47%/);
    assert.match(text, /3,702/);
    assert.match(text, /102,224/);
    assert.match(text, /Holm/);
    assert.match(text, /UNAVAILABLE/);
  });
});
