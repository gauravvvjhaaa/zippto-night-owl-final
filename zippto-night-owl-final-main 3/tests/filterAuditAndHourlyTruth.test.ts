import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import Papa from 'papaparse';
import { CityName, DashboardFilters, HourlyCityRow } from '../src/types/analytics.ts';
import {
  DEFAULT_MAX_DATE,
  DEFAULT_MIN_DATE,
  LAUNCH_DATE,
  NIGHT_WINDOW_LABEL,
} from '../src/data/constants.ts';
import {
  describeAppliedFiltersForExport,
  SECTION_FILTER_CAPABILITIES,
} from '../src/data/filterCapabilities.ts';
import {
  computeHourlyEconomics,
  filterHourlyCity,
  isNightHour,
} from '../src/data/hourlyMetrics.ts';
import { buildCsvString } from '../src/utils/format.ts';

const ROOT_DIR = process.cwd();
const ALL_CITIES: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

function loadHourlyCity(): HourlyCityRow[] {
  const csv = fs.readFileSync(path.join(ROOT_DIR, 'public/data/hourly_city.csv'), 'utf8');
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  return parsed.data.map((r) => ({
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
}

describe('Global filter audit, CSV filter metadata, 24h availability & 00:00–04:00 IST', () => {
  it('accurately declares supported vs disabled filters and reasons for every dashboard section', () => {
    // Canonical audit locks all 5 filters with explicit reasons
    const audit = SECTION_FILTER_CAPABILITIES.audit;
    assert.equal(audit.cityApplies, false);
    assert.equal(audit.dateFilterApplies, false);
    assert.equal(audit.daypartApplies, false);
    assert.equal(audit.experimentApplies, false);
    assert.equal(audit.storeApplies, false);
    assert.ok(audit.disabledReasons.city);
    assert.ok(audit.disabledReasons.date);

    // hourly_city.csv cannot filter by store or experiment arm
    const hourly = SECTION_FILTER_CAPABILITIES.hourly;
    assert.equal(hourly.cityApplies, true);
    assert.equal(hourly.dateFilterApplies, true);
    assert.equal(hourly.daypartApplies, true);
    assert.equal(hourly.experimentApplies, false);
    assert.equal(hourly.storeApplies, false);
    assert.ok(hourly.disabledReasons.experiment?.includes('hourly_city.csv'));
    assert.ok(hourly.disabledReasons.store?.includes('hourly_city.csv'));

    // experiment_summary.json cannot filter by date, daypart, or store
    for (const key of ['customers', 'experiment'] as const) {
      const cap = SECTION_FILTER_CAPABILITIES[key];
      assert.equal(cap.cityApplies, true);
      assert.equal(cap.experimentApplies, true);
      assert.equal(cap.dateFilterApplies, false);
      assert.equal(cap.daypartApplies, false);
      assert.equal(cap.storeApplies, false);
    }

    // Decision Lab is fixed to the night window
    assert.equal(SECTION_FILTER_CAPABILITIES['decision-lab'].daypartApplies, false);
    assert.ok(
      SECTION_FILTER_CAPABILITIES['decision-lab'].disabledReasons.daypart?.includes(
        NIGHT_WINDOW_LABEL
      )
    );
  });

  it('embeds strictly the actually applied filters in CSV exports (including ignored/paused notes)', () => {
    const filters: DashboardFilters = {
      cities: ['Bengaluru'],
      startDate: '2026-10-01',
      endDate: '2026-10-07',
      datePreset: 'custom',
      daypart: 'night',
      experimentGroup: 'free_delivery',
      storeId: 'SBEN00',
    };

    const hourlyMeta = describeAppliedFiltersForExport(
      'hourly',
      filters,
      ALL_CITIES.length,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE
    );
    assert.equal(hourlyMeta.summary.cities_applied, 'Bengaluru');
    assert.ok(hourlyMeta.summary.experiment_arm_applied.includes('Not applied'));
    assert.ok(hourlyMeta.summary.store_applied.includes('ignored'));
    assert.ok(hourlyMeta.summary.daypart_applied.includes('04:00 excluded'));

    const csv = buildCsvString(
      [{ hour_ist: '00:00', availability: 'reported', orders: 10 }],
      hourlyMeta.lines
    );
    assert.ok(csv.startsWith('# Zippto Night Owl CSV Export — Hourly Economics'));
    assert.ok(csv.includes('# Cities Applied: Bengaluru'));
    assert.ok(csv.includes('# Date Range Applied: 2026-10-01 to 2026-10-07 (IST)'));
    assert.ok(csv.includes('hour_ist,availability,orders'));

    const auditMeta = describeAppliedFiltersForExport(
      'audit',
      filters,
      ALL_CITIES.length,
      DEFAULT_MIN_DATE,
      DEFAULT_MAX_DATE
    );
    assert.ok(auditMeta.summary.cities_applied.includes('Not applied'));
    assert.ok(auditMeta.summary.date_range_applied.includes('Not applied'));
  });

  it('represents all 24 IST hours explicitly and marks missing source hours as unavailable (never fake 0)', () => {
    const hourlyCity = loadHourlyCity();
    const post = filterHourlyCity(hourlyCity, {
      cities: ALL_CITIES,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch',
      daypart: 'all',
    });
    const rows = computeHourlyEconomics(post);
    assert.equal(rows.length, 24);
    assert.deepEqual(
      rows.map((r) => r.hour),
      Array.from({ length: 24 }, (_, i) => i)
    );

    // Real hourly_city.csv omits hours 04:00 and 05:00 entirely -> MUST be unavailable (null display), NOT 0
    for (const h of [4, 5]) {
      assert.equal(rows[h].hasSourceRows, false);
      assert.equal(rows[h].availability, 'unavailable');
      assert.equal(rows[h].ordersDisplay, null);
      assert.equal(rows[h].netRevenueDisplay, null);
      assert.equal(rows[h].variableCmTotalDisplay, null);
    }

    // Populated night hours remain reported with non-null numbers
    for (const h of [0, 1, 2, 3]) {
      assert.equal(rows[h].isNight, true);
      assert.equal(rows[h].hasSourceRows, true);
      assert.equal(rows[h].availability, 'reported');
      assert.ok((rows[h].ordersDisplay ?? 0) > 0);
    }
  });

  it('shows 0 ONLY when the source data explicitly confirms zero activity', () => {
    const confirmedZeroRow: HourlyCityRow = {
      date: '2026-10-10',
      city: 'Bengaluru',
      hour: 4,
      orders: 0,
      gmv: 0,
      refunds: 0,
      net_revenue: 0,
      rider_cost: 0,
      packaging: 0,
      on_time: 0,
    };
    const rows = computeHourlyEconomics([confirmedZeroRow]);
    assert.equal(rows.length, 24);

    // Hour 04:00 has a confirmed zero row -> shows 0
    assert.equal(rows[4].hasSourceRows, true);
    assert.equal(rows[4].availability, 'confirmed_zero');
    assert.equal(rows[4].ordersDisplay, 0);
    assert.equal(rows[4].variableCmTotalDisplay, 0);
    assert.equal(rows[4].variableCmPerOrder, null); // 0 denominator -> N/A

    // Hour 05:00 has NO source row -> unavailable (null)
    assert.equal(rows[5].hasSourceRows, false);
    assert.equal(rows[5].availability, 'unavailable');
    assert.equal(rows[5].ordersDisplay, null);
  });

  it('standardizes night interval to 00:00–04:00 IST with 04:00 strictly excluded', () => {
    assert.equal(NIGHT_WINDOW_LABEL, '00:00–04:00 IST (04:00 excluded)');
    assert.equal(isNightHour(0), true);
    assert.equal(isNightHour(3), true);
    assert.equal(isNightHour(4), false);
    assert.equal(isNightHour(23), false);

    const sample: HourlyCityRow[] = [
      {
        date: '2026-10-10',
        city: 'Mumbai',
        hour: 3,
        orders: 5,
        gmv: 1000,
        refunds: 0,
        net_revenue: 220,
        rider_cost: 150,
        packaging: 35,
        on_time: 4,
      },
      {
        date: '2026-10-10',
        city: 'Mumbai',
        hour: 4,
        orders: 7,
        gmv: 1400,
        refunds: 0,
        net_revenue: 308,
        rider_cost: 210,
        packaging: 49,
        on_time: 5,
      },
    ];
    const nightOnly = filterHourlyCity(sample, {
      cities: ['Mumbai'],
      startDate: '2026-10-10',
      endDate: '2026-10-10',
      datePreset: 'custom',
      daypart: 'night',
    });
    const dayOnly = filterHourlyCity(sample, {
      cities: ['Mumbai'],
      startDate: '2026-10-10',
      endDate: '2026-10-10',
      datePreset: 'custom',
      daypart: 'day',
    });
    assert.deepEqual(
      nightOnly.map((r) => r.hour),
      [3]
    );
    assert.deepEqual(
      dayOnly.map((r) => r.hour),
      [4]
    );
  });
});
