import { DashboardFilters, NavSection } from '../types/analytics';
import { DAY_WINDOW_LABEL, NIGHT_WINDOW_LABEL } from './constants';

export interface SectionFilterCapabilities {
  title: string;
  subtitle: string;
  cityApplies: boolean;
  dateFilterApplies: boolean;
  daypartApplies: boolean;
  experimentApplies: boolean;
  storeApplies: boolean;
  sourceGrainNote: string;
  disabledReasons: {
    city?: string;
    date?: string;
    daypart?: string;
    experiment?: string;
    store?: string;
  };
}

/**
 * Single source of truth describing which global filters each page's underlying
 * dataset aggregation grain genuinely supports. Used by TopBar (to disable
 * unsupported controls with honest explanations) and CSV exports (to record
 * only filters actually applied to the exported rows).
 */
export const SECTION_FILTER_CAPABILITIES: Record<NavSection, SectionFilterCapabilities> = {
  overview: {
    title: 'Executive Overview',
    subtitle: 'Are midnight-to-4 AM grocery orders making or losing money?',
    cityApplies: true,
    dateFilterApplies: true,
    daypartApplies: true,
    experimentApplies: true,
    storeApplies: true,
    sourceGrainNote: 'daily_store.csv (date × store × daypart × experiment_group)',
    disabledReasons: {},
  },
  'unit-economics': {
    title: 'Unit Economics',
    subtitle: 'Per-order cost structure, fixed store burden, and break-even analysis',
    cityApplies: true,
    dateFilterApplies: true,
    daypartApplies: true,
    experimentApplies: true,
    storeApplies: true,
    sourceGrainNote: 'daily_store.csv (date × store × daypart × experiment_group)',
    disabledReasons: {},
  },
  hourly: {
    title: 'Hourly Economics',
    subtitle: 'Actual order volume, revenue, costs, and variable contribution by hour (IST)',
    cityApplies: true,
    dateFilterApplies: true,
    daypartApplies: true,
    experimentApplies: false,
    storeApplies: false,
    sourceGrainNote: 'hourly_city.csv (date × city × hour IST)',
    disabledReasons: {
      experiment: 'Unavailable on hourly_city.csv (city × date × hour grain has no experiment_group).',
      store: 'Unavailable on hourly_city.csv (city × date × hour grain has no store_id).',
    },
  },
  cities: {
    title: 'City Performance',
    subtitle: 'Net GMV, night profitability, and store-night volume across markets',
    cityApplies: true,
    dateFilterApplies: true,
    daypartApplies: true,
    experimentApplies: true,
    storeApplies: true,
    sourceGrainNote: 'daily_store.csv (date × store × daypart × experiment_group)',
    disabledReasons: {},
  },
  customers: {
    title: 'Customer Behaviour',
    subtitle: 'Assigned-user repeat rate, frequency distribution, and weekly retention',
    cityApplies: true,
    dateFilterApplies: false,
    daypartApplies: false,
    experimentApplies: true,
    storeApplies: false,
    sourceGrainNote: 'experiment_summary.json (8-week post-launch city × arm)',
    disabledReasons: {
      date: 'Fixed to full 8-week post-launch cohort window (no daily split in experiment_summary.json).',
      daypart: 'Fixed to cohort night-user summary (no daypart slicer in experiment_summary.json).',
      store: 'Unavailable on user-level cohort summary (no store_id in experiment_summary.json).',
    },
  },
  experiment: {
    title: 'Experiment Analysis',
    subtitle: 'Free delivery vs ₹25 night fee — randomized post-launch A/B evaluation',
    cityApplies: true,
    dateFilterApplies: false,
    daypartApplies: false,
    experimentApplies: true,
    storeApplies: false,
    sourceGrainNote: 'experiment_summary.json (8-week ITT tests) + daily_store.csv (weekly novelty trend)',
    disabledReasons: {
      date: 'ITT tests stay locked to the full 8-week post-launch window; weekly novelty trend shows all 8 post-launch weeks.',
      daypart: 'Fixed to randomized user summary (no daypart slicer in experiment_summary.json).',
      store: 'Unavailable on user-level experiment summary (no store_id in experiment_summary.json).',
    },
  },
  'decision-lab': {
    title: 'Decision Lab',
    subtitle: 'Interactive hypothetical scenario simulator anchored to observed night baseline',
    cityApplies: true,
    dateFilterApplies: true,
    daypartApplies: false,
    experimentApplies: true,
    storeApplies: true,
    sourceGrainNote: `daily_store.csv filtered to night window (${NIGHT_WINDOW_LABEL})`,
    disabledReasons: {
      daypart: `Decision Lab models the night window (${NIGHT_WINDOW_LABEL}) only.`,
    },
  },
  insights: {
    title: 'Smart Insights Centre',
    subtitle: 'Deterministic, evidence-backed business insights from active filters',
    cityApplies: true,
    dateFilterApplies: true,
    daypartApplies: true,
    experimentApplies: true,
    storeApplies: true,
    sourceGrainNote: 'daily_store.csv + hourly_city.csv (city/date/hour) + experiment_summary.json (8-week city/arm)',
    disabledReasons: {},
  },
  'data-trust': {
    title: 'Data Trust & Methodology Centre',
    subtitle: 'Metric definitions, formulas, cleaning audit, privacy guardrails, and executive exports',
    cityApplies: true,
    dateFilterApplies: true,
    daypartApplies: true,
    experimentApplies: true,
    storeApplies: true,
    sourceGrainNote: 'Audit & dictionary are canonical; Filtered CSV export applies active global filters to daily_store.csv',
    disabledReasons: {},
  },
  audit: {
    title: 'Audit & 12 Answers',
    subtitle: 'Reconciled Q1–Q12 answers, pipeline cleaning audit, and approved CFO report',
    cityApplies: false,
    dateFilterApplies: false,
    daypartApplies: false,
    experimentApplies: false,
    storeApplies: false,
    sourceGrainNote: 'Canonical verified baseline Q1–Q12 (filters locked)',
    disabledReasons: {
      city: 'Locked to canonical all-city baseline for Q1–Q12 reconciliation.',
      date: 'Locked to canonical baseline date windows for Q1–Q12 reconciliation.',
      daypart: 'Locked to canonical night/day definitions for Q1–Q12 reconciliation.',
      experiment: 'Locked to full randomized cohort (both arms) for Q1–Q12 reconciliation.',
      store: 'Locked to all stores for Q1–Q12 reconciliation.',
    },
  },
};

export interface AppliedFilterMetadata {
  lines: string[];
  summary: Record<string, string>;
}

/**
 * Produces human-readable metadata documenting strictly the filters ACTUALLY
 * applied to a CSV export for the given section, plus any global filters that
 * were ignored due to the dataset's aggregation grain.
 */
export function describeAppliedFiltersForExport(
  section: NavSection,
  filters: DashboardFilters,
  allCitiesCount: number,
  canonicalStartDate: string,
  canonicalEndDate: string
): AppliedFilterMetadata {
  const cap = SECTION_FILTER_CAPABILITIES[section];
  const daypart = filters.daypart ?? 'all';
  const exp = filters.experimentGroup ?? 'all';
  const storeId = filters.storeId ?? null;

  const citiesVal = cap.cityApplies
    ? filters.cities.length === allCitiesCount
      ? `All (${filters.cities.join(', ')})`
      : filters.cities.join(', ')
    : 'Not applied (canonical all-city baseline)';

  const dateVal = cap.dateFilterApplies
    ? `${filters.startDate} to ${filters.endDate} (IST)`
    : `Not applied (${canonicalStartDate} to ${canonicalEndDate} IST fixed)`;

  const daypartVal = cap.daypartApplies
    ? daypart === 'night'
      ? `Night (${NIGHT_WINDOW_LABEL})`
      : daypart === 'day'
      ? `Day (${DAY_WINDOW_LABEL})`
      : 'All hours (00:00–24:00 IST)'
    : section === 'decision-lab'
    ? `Fixed to Night (${NIGHT_WINDOW_LABEL})`
    : 'Not applied (unsupported by dataset grain)';

  const expVal = cap.experimentApplies
    ? exp === 'control'
      ? 'Control (INR 25 fee)'
      : exp === 'free_delivery'
      ? 'Free delivery'
      : 'All arms'
    : 'Not applied (unsupported by dataset grain)';

  const storeVal = cap.storeApplies
    ? storeId ?? 'All stores'
    : storeId
    ? `Not applied (store ${storeId} ignored due to dataset grain)`
    : 'All stores (store filter unsupported on this view)';

  const summary: Record<string, string> = {
    view: cap.title,
    source_grain: cap.sourceGrainNote,
    cities_applied: citiesVal,
    date_range_applied: dateVal,
    daypart_applied: daypartVal,
    experiment_arm_applied: expVal,
    store_applied: storeVal,
    night_window_definition: NIGHT_WINDOW_LABEL,
  };

  const lines = [
    `Zippto Night Owl CSV Export — ${cap.title}`,
    `Source Grain: ${cap.sourceGrainNote}`,
    `Cities Applied: ${citiesVal}`,
    `Date Range Applied: ${dateVal}`,
    `Daypart Applied: ${daypartVal}`,
    `Experiment Arm Applied: ${expVal}`,
    `Store Applied: ${storeVal}`,
    `Night Window Definition: ${NIGHT_WINDOW_LABEL}`,
  ];

  return { lines, summary };
}
