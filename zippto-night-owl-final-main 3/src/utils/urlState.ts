import {
  CityName,
  DashboardFilters,
  DatePreset,
  DaypartFilter,
  ExperimentGroupFilter,
  NavSection,
} from '../types/analytics';

const VALID_SECTIONS = new Set<NavSection>([
  'overview',
  'unit-economics',
  'hourly',
  'cities',
  'customers',
  'experiment',
  'decision-lab',
  'insights',
  'data-trust',
  'audit',
]);

const VALID_PRESETS = new Set<DatePreset>([
  'since_launch',
  'full_period',
  'pre_launch',
  'custom',
]);

const VALID_DAYPARTS = new Set<DaypartFilter>(['all', 'night', 'day']);
const VALID_EXPERIMENTS = new Set<ExperimentGroupFilter>(['all', 'control', 'free_delivery']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ParsedDashboardUrlState {
  section?: NavSection;
  cities?: CityName[];
  startDate?: string;
  endDate?: string;
  datePreset?: DatePreset;
  daypart?: DaypartFilter;
  experimentGroup?: ExperimentGroupFilter;
  storeId?: string | null;
}

/**
 * Serializes current dashboard section and filters into safe, non-PII query parameters.
 */
export function buildShareableUrl(
  baseUrl: string,
  section: NavSection,
  filters: DashboardFilters,
  allCities: CityName[]
): string {
  const url = new URL(baseUrl);
  const params = new URLSearchParams();

  params.set('section', section);
  if (filters.cities.length > 0 && filters.cities.length < allCities.length) {
    params.set('cities', filters.cities.join(','));
  }
  params.set('preset', filters.datePreset);
  params.set('start', filters.startDate);
  params.set('end', filters.endDate);
  if ((filters.daypart ?? 'all') !== 'all') {
    params.set('daypart', filters.daypart!);
  }
  if ((filters.experimentGroup ?? 'all') !== 'all') {
    params.set('exp', filters.experimentGroup!);
  }
  if (filters.storeId) {
    params.set('store', filters.storeId);
  }

  url.search = params.toString();
  return url.toString();
}

/**
 * Parses and strictly validates shareable dashboard query parameters against allow-lists.
 */
export function parseDashboardUrlState(
  search: string,
  allCities: CityName[],
  minDate: string,
  maxDate: string,
  validStoreIds: Set<string>
): ParsedDashboardUrlState {
  const params = new URLSearchParams(search);
  const out: ParsedDashboardUrlState = {};

  const rawSection = params.get('section') as NavSection | null;
  if (rawSection && VALID_SECTIONS.has(rawSection)) {
    out.section = rawSection;
  }

  const rawCities = params.get('cities');
  if (rawCities) {
    const citySet = new Set(allCities);
    const parsedCities = rawCities
      .split(',')
      .map((c) => c.trim() as CityName)
      .filter((c) => citySet.has(c));
    if (parsedCities.length > 0) {
      out.cities = Array.from(new Set(parsedCities));
    }
  }

  const rawPreset = params.get('preset') as DatePreset | null;
  if (rawPreset && VALID_PRESETS.has(rawPreset)) {
    out.datePreset = rawPreset;
  }

  const rawStart = params.get('start');
  const rawEnd = params.get('end');
  if (rawStart && ISO_DATE_RE.test(rawStart) && rawEnd && ISO_DATE_RE.test(rawEnd)) {
    const clampedStart = rawStart < minDate ? minDate : rawStart > maxDate ? maxDate : rawStart;
    const clampedEnd = rawEnd > maxDate ? maxDate : rawEnd < minDate ? minDate : rawEnd;
    out.startDate = clampedStart <= clampedEnd ? clampedStart : clampedEnd;
    out.endDate = clampedEnd >= clampedStart ? clampedEnd : clampedStart;
  }

  const rawDaypart = params.get('daypart') as DaypartFilter | null;
  if (rawDaypart && VALID_DAYPARTS.has(rawDaypart)) {
    out.daypart = rawDaypart;
  }

  const rawExp = params.get('exp') as ExperimentGroupFilter | null;
  if (rawExp && VALID_EXPERIMENTS.has(rawExp)) {
    out.experimentGroup = rawExp;
  }

  const rawStore = params.get('store');
  if (rawStore && validStoreIds.has(rawStore)) {
    out.storeId = rawStore;
  }

  return out;
}
