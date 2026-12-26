import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import Papa from 'papaparse';
import type {
  CityName,
  CostSheet,
  DailyStoreRow,
  DashboardFilters,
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
import { filterDailyStore } from '../src/data/dailyStoreMetrics.ts';
import { filterHourlyCity } from '../src/data/hourlyMetrics.ts';
import { filterExperimentCells } from '../src/data/experimentMetrics.ts';
import {
  computeDecisionLabScenario,
  computeSensitivityCurve,
  deriveDecisionLabBaseline,
  getDefaultDecisionLabInputs,
} from '../src/data/decisionLab.ts';
import { generateSmartInsights } from '../src/data/smartInsights.ts';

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

const defaultFilters: DashboardFilters = {
  cities: allCities,
  startDate: LAUNCH_DATE,
  endDate: DEFAULT_MAX_DATE,
  datePreset: 'since_launch',
  daypart: 'all',
  experimentGroup: 'all',
  storeId: null,
};

describe('Decision Lab deterministic simulation engine', () => {
  it('reproduces exact verified baseline metrics with zero delta at default inputs', () => {
    const filtered = filterDailyStore(dailyStore, defaultFilters);
    const baseline = deriveDecisionLabBaseline(filtered, defaultFilters, stores, costSheet);
    const defaults = getDefaultDecisionLabInputs(baseline);
    const res = computeDecisionLabScenario(baseline, defaults);

    assert.equal(baseline.operatingStores, 16);
    assert.equal(baseline.operatingNights, 56);
    assert.equal(baseline.storeNights, 896);
    assert.equal(baseline.fixedNightCost, 2060800);
    assert.ok(baseline.cmPerOrder !== null);
    assert.ok(Math.abs(baseline.cmPerOrder - -21.52) < 0.02);

    assert.equal(res.delta.nightOrders, 0);
    assert.equal(res.delta.storeNights, 0);
    assert.equal(res.delta.fixedNightCost, 0);
    assert.ok(Math.abs(res.delta.fullyLoadedCm) < 1e-3);
    assert.equal(res.delta.variableCmPerOrder, 0);
    assert.equal(res.delta.cmPerOrder, 0);
    assert.equal(res.scenario.feeDeltaPerOrder, 0);
  });

  it('recalculates delivery fee, free-delivery adoption, rider cost, packaging, stores, and nights accurately', () => {
    const filtered = filterDailyStore(dailyStore, defaultFilters);
    const baseline = deriveDecisionLabBaseline(filtered, defaultFilters, stores, costSheet);
    const baseInputs = getDefaultDecisionLabInputs(baseline);

    // 100% paid at ₹25 vs 100% free at ₹25 differs by exact ₹25/order variable CM
    const allPaid = computeDecisionLabScenario(baseline, {
      ...baseInputs,
      nightDeliveryFeeInr: 25,
      freeDeliveryAdoptionPct: 0,
    });
    const allFree = computeDecisionLabScenario(baseline, {
      ...baseInputs,
      nightDeliveryFeeInr: 25,
      freeDeliveryAdoptionPct: 100,
    });
    assert.ok(
      Math.abs(
        (allPaid.scenario.variableCmPerOrder ?? 0) -
          (allFree.scenario.variableCmPerOrder ?? 0) -
          25
      ) < 0.01
    );

    // Rider cost −₹10 and packaging −₹2 improve variable CM/order by exactly +₹12
    const costCut = computeDecisionLabScenario(baseline, {
      ...baseInputs,
      riderCostDeltaInr: -10,
      packagingCostPerOrderInr: Number((baseInputs.packagingCostPerOrderInr - 2).toFixed(2)),
    });
    assert.ok(Math.abs((costCut.delta.variableCmPerOrder ?? 0) - 12) < 0.01);

    // Halving operating stores halves fixed night cost
    const halfStores = computeDecisionLabScenario(baseline, {
      ...baseInputs,
      operatingStores: 8,
    });
    assert.equal(halfStores.scenario.fixedNightCost, 8 * 56 * 2300);
    assert.equal(halfStores.delta.fixedNightCost, -8 * 56 * 2300);

    // Extra subsidy reduces net revenue/order 1:1
    const subsidy = computeDecisionLabScenario(baseline, {
      ...baseInputs,
      extraSubsidyPerOrderInr: 15,
    });
    assert.ok(Math.abs((subsidy.delta.variableCmPerOrder ?? 0) - -15) < 0.01);
  });

  it('handles zero simulated orders and non-positive variable CM/order cleanly', () => {
    const filtered = filterDailyStore(dailyStore, defaultFilters);
    const baseline = deriveDecisionLabBaseline(filtered, defaultFilters, stores, costSheet);
    const baseInputs = getDefaultDecisionLabInputs(baseline);

    const zeroVol = computeDecisionLabScenario(baseline, {
      ...baseInputs,
      volumeChangePct: -100,
    });
    assert.equal(zeroVol.scenario.nightOrders, 0);
    assert.equal(zeroVol.scenario.variableCmTotal, 0);
    assert.equal(zeroVol.scenario.fixedNightCost, 2060800);
    assert.equal(zeroVol.scenario.fullyLoadedCm, -2060800);
    assert.equal(zeroVol.scenario.cmPerOrder, null);

    // Force negative variable CM/order -> break-even must be null
    const negVar = computeDecisionLabScenario(baseline, {
      ...baseInputs,
      extraSubsidyPerOrderInr: 500,
    });
    assert.ok((negVar.scenario.variableCmPerOrder ?? 0) < 0);
    assert.equal(negVar.scenario.breakEvenOrdersPerStoreNight, null);
    assert.equal(negVar.scenario.breakEvenTotalOrders, null);

    // Sensitivity curve returns 11 clean points
    const curve = computeSensitivityCurve(baseline, baseInputs);
    assert.equal(curve.length, 11);
    assert.ok(curve.every((p) => Number.isFinite(p.fullyLoadedCm)));
  });
});

describe('Smart Insights deterministic engine', () => {
  it('generates all 6 evidence-backed insights with valid navigation targets and no NaN values', () => {
    const filteredDaily = filterDailyStore(dailyStore, defaultFilters);
    const filteredHourly = filterHourlyCity(hourlyCity, defaultFilters);
    const filteredExp = filterExperimentCells(experimentSummary.cells, allCities, 'all');

    const insights = generateSmartInsights({
      filteredDailyRows: filteredDaily,
      filteredHourlyRows: filteredHourly,
      filteredExperimentCells: filteredExp,
      filters: defaultFilters,
      stores,
      costSheet,
    });

    assert.equal(insights.length, 6);
    const categories = new Set(insights.map((i) => i.category));
    assert.ok(categories.has('city_problem'));
    assert.ok(categories.has('positive_performance'));
    assert.ok(categories.has('night_vs_day'));
    assert.ok(categories.has('volume_vs_margin'));
    assert.ok(categories.has('experiment_tradeoff'));
    assert.ok(categories.has('breakeven_opportunity'));

    for (const item of insights) {
      assert.ok(item.headlineMetric.length > 0 && !item.headlineMetric.includes('NaN'));
      assert.ok(item.comparison.length > 0 && !item.comparison.includes('NaN'));
      assert.ok(item.summary.length > 0 && !item.summary.includes('NaN'));
      assert.ok(item.dateRange.length > 0);
      assert.ok(item.sourceMetric.length > 0);
      assert.ok(item.sourceDataset.length > 0);
      assert.ok(item.targetSection.length > 0);
    }

    const expInsight = insights.find((i) => i.category === 'experiment_tradeoff')!;
    assert.ok(expInsight.headlineMetric.includes('14.85%'));
  });

  it('handles pre-launch, day-only, single-city, and single-arm filters without throwing or producing NaN', () => {
    const edgeCases: DashboardFilters[] = [
      {
        cities: allCities,
        startDate: DEFAULT_MIN_DATE,
        endDate: '2026-09-27',
        datePreset: 'pre_launch',
        daypart: 'all',
        experimentGroup: 'all',
        storeId: null,
      },
      {
        cities: ['Mumbai'],
        startDate: LAUNCH_DATE,
        endDate: DEFAULT_MAX_DATE,
        datePreset: 'since_launch',
        daypart: 'day',
        experimentGroup: 'all',
        storeId: null,
      },
      {
        cities: ['Gurugram'],
        startDate: LAUNCH_DATE,
        endDate: DEFAULT_MAX_DATE,
        datePreset: 'since_launch',
        daypart: 'night',
        experimentGroup: 'free_delivery',
        storeId: null,
      },
    ];

    for (const f of edgeCases) {
      const insights = generateSmartInsights({
        filteredDailyRows: filterDailyStore(dailyStore, f),
        filteredHourlyRows: filterHourlyCity(hourlyCity, f),
        filteredExperimentCells: filterExperimentCells(
          experimentSummary.cells,
          f.cities,
          f.experimentGroup ?? 'all'
        ),
        filters: f,
        stores,
        costSheet,
      });

      assert.equal(insights.length, 6);
      for (const item of insights) {
        assert.equal(item.headlineMetric.includes('NaN'), false);
        assert.equal(item.comparison.includes('NaN'), false);
        assert.equal(item.summary.includes('NaN'), false);
      }
    }
  });
});
