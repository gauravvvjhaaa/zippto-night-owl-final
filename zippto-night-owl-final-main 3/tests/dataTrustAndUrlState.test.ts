import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { METRIC_REGISTRY, getMetricDoc } from '../src/data/metricRegistry.ts';
import { buildShareableUrl, parseDashboardUrlState } from '../src/utils/urlState.ts';
import type { CityName, DashboardFilters } from '../src/types/analytics.ts';
import { DEFAULT_MAX_DATE, DEFAULT_MIN_DATE, LAUNCH_DATE } from '../src/data/constants.ts';

const allCities: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];
const validStores = new Set(['BLR-01', 'MUM-02', 'GGM-01']);

describe('Data Trust & Metric Registry', () => {
  it('documents every core KPI, chart, and table with complete governance fields', () => {
    assert.ok(METRIC_REGISTRY.length >= 16);
    const ids = new Set<string>();

    for (const doc of METRIC_REGISTRY) {
      assert.equal(ids.has(doc.id), false, `Duplicate metric id: ${doc.id}`);
      ids.add(doc.id);
      assert.ok(doc.title.length > 0);
      assert.ok(doc.definition.length > 0);
      assert.ok(doc.formula.length > 0);
      assert.ok(doc.sourceDataset.length > 0);
      assert.ok(doc.fields.length > 0);
      assert.ok(doc.dateRange.length > 0);
      assert.ok(doc.timezone.includes('IST'));
      assert.ok(doc.numerator.length > 0);
      assert.ok(doc.denominator.length > 0);
      assert.ok(doc.cleaningRules.length > 0);
      assert.ok(doc.financialAssumptions.length > 0);
      assert.ok(doc.validationNote.length > 0);
    }

    assert.equal(getMetricDoc('night_cm_per_order')?.validationStatus, 'Verified');
    assert.equal(getMetricDoc('decision_lab_scenarios')?.validationStatus, 'Scenario Only');
    assert.equal(getMetricDoc('missing_id'), undefined);
  });
});

describe('Shareable URL filter serialization & validation', () => {
  it('round-trips section and active filters cleanly without PII', () => {
    const filters: DashboardFilters = {
      cities: ['Bengaluru', 'Mumbai'],
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      datePreset: 'custom',
      daypart: 'night',
      experimentGroup: 'free_delivery',
      storeId: 'BLR-01',
    };

    const shareUrl = buildShareableUrl(
      'https://zippto.example.com/',
      'cities',
      filters,
      allCities
    );
    const parsedUrl = new URL(shareUrl);
    assert.equal(shareUrl.includes('email'), false);
    assert.equal(shareUrl.includes('customer'), false);

    const decoded = parseDashboardUrlState(
      parsedUrl.search,
      allCities,
      DEFAULT_MIN_DATE,
      DEFAULT_MAX_DATE,
      validStores
    );
    assert.equal(decoded.section, 'cities');
    assert.deepEqual(decoded.cities, ['Bengaluru', 'Mumbai']);
    assert.equal(decoded.startDate, '2026-10-01');
    assert.equal(decoded.endDate, '2026-10-31');
    assert.equal(decoded.datePreset, 'custom');
    assert.equal(decoded.daypart, 'night');
    assert.equal(decoded.experimentGroup, 'free_delivery');
    assert.equal(decoded.storeId, 'BLR-01');
  });

  it('rejects invalid cities, sections, stores, and clamps out-of-range dates', () => {
    const decoded = parseDashboardUrlState(
      '?section=evil&cities=Atlantis,Mumbai&start=2020-01-01&end=2030-12-31&daypart=midnight&exp=vip&store=HACK-99',
      allCities,
      DEFAULT_MIN_DATE,
      DEFAULT_MAX_DATE,
      validStores
    );

    assert.equal(decoded.section, undefined);
    assert.deepEqual(decoded.cities, ['Mumbai']);
    assert.equal(decoded.startDate, DEFAULT_MIN_DATE);
    assert.equal(decoded.endDate, DEFAULT_MAX_DATE);
    assert.equal(decoded.daypart, undefined);
    assert.equal(decoded.experimentGroup, undefined);
    assert.equal(decoded.storeId, undefined);
  });

  it('omits default cities/daypart/exp params cleanly when constructing URL', () => {
    const url = buildShareableUrl(
      'https://zippto.example.com/',
      'overview',
      {
        cities: allCities,
        startDate: LAUNCH_DATE,
        endDate: DEFAULT_MAX_DATE,
        datePreset: 'since_launch',
        daypart: 'all',
        experimentGroup: 'all',
        storeId: null,
      },
      allCities
    );
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('section'), 'overview');
    assert.equal(parsed.searchParams.get('cities'), null);
    assert.equal(parsed.searchParams.get('daypart'), null);
    assert.equal(parsed.searchParams.get('exp'), null);
    assert.equal(parsed.searchParams.get('store'), null);
  });
});
