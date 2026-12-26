import { CityName } from '../types/analytics';

export const LAUNCH_DATE = '2026-09-28';
export const DEFAULT_MIN_DATE = '2026-08-03';
export const DEFAULT_MAX_DATE = '2026-11-22';

export const NIGHT_WINDOW_SHORT = '00:00–04:00 IST';
export const NIGHT_WINDOW_LABEL = '00:00–04:00 IST (04:00 excluded)';
export const DAY_WINDOW_LABEL = '04:00–24:00 IST (04:00 included)';

/**
 * Compact derived runtime assets generated offline via `npm run build:data`
 * using `./data/raw` by default (or optional non-secret path `ZIPPTO_RAW_DATA_DIR`).
 * Verified by `npm run check:release` so no individual-level source records
 * are included in public/ or dist/.
 */
export const DATA_URLS = {
  dailyStore: '/data/daily_store.csv',
  hourlyCity: '/data/hourly_city.csv',
  experimentSummary: '/data/experiment_summary.json',
  weeklyRetention: '/data/weekly_retention.json',
  auditSummary: '/data/audit_summary.json',
  stores: '/data/stores.csv',
  hourlyRiderCost: '/data/cost_rider_by_hour.csv',
  costSheet: '/data/cost_sheet.json',
} as const;

export const CITY_ORDER: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

export const CHART_COLORS = {
  night: '#7E223B',
  nightLight: '#B45B6E',
  day: '#C88A56',
  dayLight: '#DFB089',
  charcoal: '#241B1E',
  sage: '#2F6F52',
  sageSoft: '#6B9E85',
  muted: '#9C8388',
  grid: 'rgba(68, 34, 42, 0.08)',
  axis: '#6E555B',
} as const;

export const DATASET_SCHEMAS = [
  {
    name: 'daily_store.csv',
    grain: 'Daily × Store × Daypart × Experiment Group',
    rows: '8,064 rows',
    columns: [
      'date',
      'store_id',
      'city',
      'daypart',
      'experiment_group',
      'orders',
      'gmv',
      'refunds',
      'net_revenue',
      'rider_cost',
      'packaging',
      'on_time',
    ],
  },
  {
    name: 'hourly_city.csv',
    grain: 'Date × City × Hour (IST)',
    rows: '8,959 rows',
    columns: [
      'date',
      'city',
      'hour',
      'orders',
      'gmv',
      'refunds',
      'net_revenue',
      'rider_cost',
      'packaging',
      'on_time',
    ],
  },
  {
    name: 'experiment_summary.json',
    grain: 'City × Experiment Group sufficient statistics (no PII)',
    rows: '8 cells (~5.7 KB, replaces 42,000-row user CSV)',
    columns: [
      'city',
      'experiment_group',
      'users',
      'activeNightUsers',
      'repeatNightUsers',
      'night_orders.{sum,sumSq}',
      'day_orders.{sum,sumSq}',
      'pre_orders.{sum,sumSq}',
      'cm_all.{sum,sumSq}',
      'cm_night.{sum,sumSq}',
      'nightFrequencyBuckets',
    ],
  },
  {
    name: 'weekly_retention.json',
    grain: 'All-city & per-city weekly night cohort retention',
    rows: 'Week 0 – Week 4',
    columns: ['weeksLater', 'label', 'cohortSize', 'retainedUsers', 'retentionPct'],
  },
  {
    name: 'audit_summary.json',
    grain: 'Offline pipeline cleaning & reconciliation totals',
    rows: '1 JSON object',
    columns: [
      'rawRows',
      'duplicateRowsRemoved',
      'utcRowsConvertedToIst',
      'cityAliasRepairs',
      'testRowsExcluded',
      'cancelledRowsExcluded',
      'linkedRefundCount',
      'deliveredOrders16Weeks',
    ],
  },
  {
    name: 'stores.csv',
    grain: 'Store Dimension',
    rows: '28 stores (16 night-enabled)',
    columns: ['store_id', 'city', 'night_enabled'],
  },
  {
    name: 'cost_rider_by_hour.csv',
    grain: 'Hour of Day (IST)',
    rows: '24 hours',
    columns: ['hour', 'rider_cost_per_order'],
  },
] as const;
