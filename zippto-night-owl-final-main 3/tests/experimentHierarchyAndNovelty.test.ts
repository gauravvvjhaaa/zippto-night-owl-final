import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { holmBonferroniAdjust } from '../src/utils/stats';
import {
  computeCityExperimentBreakdown,
  computeExperimentSummary,
  computeWeeklyExperimentComparison,
} from '../src/data/experimentMetrics';
import type { CityName, DailyStoreRow, ExperimentSummaryFile } from '../src/types/analytics';

const ALL_CITIES: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

function loadExperimentSummary(): ExperimentSummaryFile {
  const raw = fs.readFileSync(path.resolve('public/data/experiment_summary.json'), 'utf8');
  return JSON.parse(raw) as ExperimentSummaryFile;
}

function loadDailyStore(): DailyStoreRow[] {
  const raw = fs.readFileSync(path.resolve('public/data/daily_store.csv'), 'utf8').trim();
  const lines = raw.split(/\r?\n/);
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cols = line.split(',');
    const get = (k: string) => cols[headers.indexOf(k)];
    return {
      date: get('date'),
      store_id: get('store_id'),
      city: get('city') as CityName,
      daypart: get('daypart') as 'day' | 'night',
      experiment_group: get('experiment_group') as 'control' | 'free_delivery',
      orders: Number(get('orders')),
      gmv: Number(get('gmv')),
      refunds: Number(get('refunds')),
      net_revenue: Number(get('net_revenue')),
      rider_cost: Number(get('rider_cost')),
      packaging: Number(get('packaging')),
      on_time: Number(get('on_time')),
    };
  });
}

describe('Experiment hierarchy, Holm–Bonferroni adjustment, novelty check & AI declarations', () => {
  it('computes exact step-down Holm–Bonferroni adjusted p-values preserving order', () => {
    assert.deepEqual(holmBonferroniAdjust([]), []);
    const adj = holmBonferroniAdjust([0.04, 0.01, 0.03]);
    // Sorted: 0.01*3=0.03, 0.03*2=0.06, 0.04*1=0.04 -> monotonic max => [0.06, 0.03, 0.06]
    assert.ok(Math.abs(adj[0] - 0.06) < 1e-12);
    assert.ok(Math.abs(adj[1] - 0.03) < 1e-12);
    assert.ok(Math.abs(adj[2] - 0.06) < 1e-12);
    const capped = holmBonferroniAdjust([0.8, 0.6]);
    assert.deepEqual(capped, [1, 1]);
  });

  it('reports primary outcome and Holm-adjusted secondary margin p-values on real data', () => {
    const expFile = loadExperimentSummary();
    const summary = computeExperimentSummary(expFile.cells);

    // Primary outcome: night orders per assigned user
    assert.equal(Number(summary.liftPct.toFixed(2)), 14.85);
    assert.equal(summary.nightOrdersCi.significant, true);

    // Secondary family m = 2: night CM and all-order CM
    assert.equal(summary.secondaryHolm.familySize, 2);
    assert.ok(summary.secondaryHolm.cmNightAdjustedP >= summary.cmNightCi.pValue);
    assert.ok(summary.secondaryHolm.cmAllAdjustedP >= summary.marginCi.pValue);
    assert.equal(summary.secondaryHolm.cmNightSignificant, true);
    assert.equal(summary.secondaryHolm.cmAllSignificant, true);

    // City-level secondary family m = 8 (4 cities × 2 margin outcomes)
    const cityRows = computeCityExperimentBreakdown(expFile.cells, ALL_CITIES);
    assert.equal(cityRows.length, 4);
    for (const r of cityRows) {
      assert.ok(r.cmNightHolmPValue >= r.cmNightPValue);
      assert.ok(r.cmHolmPValue >= r.cmPValue);
      assert.ok(r.cmNightHolmPValue <= 1 && r.cmHolmPValue <= 1);
    }
  });

  it('computes 8-week post-launch treatment-vs-control novelty series reconciling to experiment totals', () => {
    const expFile = loadExperimentSummary();
    const daily = loadDailyStore();
    const weekly = computeWeeklyExperimentComparison(daily, expFile.cells, ALL_CITIES);

    assert.equal(weekly.length, 8);
    assert.equal(weekly[0].weekStart, '2026-09-28');
    assert.equal(weekly[7].weekStart, '2026-11-16');

    const ctrlSum = weekly.reduce((s, w) => s + w.controlNightOrders, 0);
    const freeSum = weekly.reduce((s, w) => s + w.freeNightOrders, 0);
    assert.equal(ctrlSum, 13589);
    assert.equal(freeSum, 15754);

    // Clear novelty decay: Week 9 lift >> Week 16 lift
    assert.ok(weekly[0].liftPct !== null && weekly[7].liftPct !== null);
    assert.ok(Math.abs(weekly[0].liftPct! - 36.57) < 0.05);
    assert.ok(Math.abs(weekly[7].liftPct! - -0.03) < 0.05);
    assert.ok(weekly[0].liftPct! > weekly[7].liftPct!);
  });

  it('removes unused Gemini/Express/dotenv declarations and provides AI_USAGE_AND_VALIDATION.md', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
    assert.equal(pkg.dependencies?.['@google/genai'], undefined);
    assert.equal(pkg.dependencies?.express, undefined);
    assert.equal(pkg.dependencies?.dotenv, undefined);
    assert.equal(pkg.devDependencies?.['@types/express'], undefined);

    const meta = JSON.parse(fs.readFileSync(path.resolve('metadata.json'), 'utf8'));
    assert.deepEqual(meta.majorCapabilities, []);

    const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');
    assert.equal(envExample.includes('GEMINI_API_KEY'), false);

    assert.equal(fs.existsSync(path.resolve('AI_USAGE_AND_VALIDATION.md')), true);
  });
});
