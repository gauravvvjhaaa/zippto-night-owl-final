import { Calendar, Check, ChevronRight, Download, Info, Link2, Menu, Presentation, RotateCcw, X } from 'lucide-react';
import {
  CityName,
  DashboardFilters,
  DatePreset,
  DaypartFilter,
  ExperimentGroupFilter,
  NavSection,
  StoreDimension,
} from '../types/analytics';
import { DEFAULT_MAX_DATE, DEFAULT_MIN_DATE, LAUNCH_DATE, NIGHT_WINDOW_LABEL } from '../data/constants';
import { SECTION_FILTER_CAPABILITIES } from '../data/filterCapabilities';
import { formatDateRange, formatShortDate } from '../utils/format';

interface TopBarProps {
  section: NavSection;
  filters: DashboardFilters;
  allCities: CityName[];
  minDate: string;
  maxDate: string;
  selectedStoreInfo: StoreDimension | null;
  onToggleCity: (city: CityName) => void;
  onSelectAllCities: () => void;
  onChangeDatePreset: (preset: DatePreset) => void;
  onChangeCustomDates: (start: string, end: string) => void;
  onChangeDaypart: (daypart: DaypartFilter) => void;
  onChangeExperimentGroup: (group: ExperimentGroupFilter) => void;
  onClearStore: () => void;
  onResetAll: () => void;
  onNavigate: (section: NavSection) => void;
  onExportCsv: () => void;
  onCopyShareLink: () => void;
  shareCopied: boolean;
  onOpenPresentation: () => void;
  onOpenMobileMenu: () => void;
  mobileMenuOpen: boolean;
}

const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: 'since_launch', label: 'Since Launch' },
  { id: 'full_period', label: 'Full 16 Weeks' },
  { id: 'pre_launch', label: 'Pre-Launch' },
];

const DAYPART_OPTIONS: Array<{ id: DaypartFilter; label: string }> = [
  { id: 'all', label: 'All hours' },
  { id: 'night', label: 'Night 00:00–04:00' },
  { id: 'day', label: 'Day 04:00–24:00' },
];

const EXPERIMENT_OPTIONS: Array<{ id: ExperimentGroupFilter; label: string }> = [
  { id: 'all', label: 'All arms' },
  { id: 'control', label: 'Control ₹25' },
  { id: 'free_delivery', label: 'Free delivery' },
];

export function TopBar({
  section,
  filters,
  allCities,
  minDate,
  maxDate,
  selectedStoreInfo,
  onToggleCity,
  onSelectAllCities,
  onChangeDatePreset,
  onChangeCustomDates,
  onChangeDaypart,
  onChangeExperimentGroup,
  onClearStore,
  onResetAll,
  onNavigate,
  onExportCsv,
  onCopyShareLink,
  shareCopied,
  onOpenPresentation,
  onOpenMobileMenu,
  mobileMenuOpen,
}: TopBarProps) {
  const meta = SECTION_FILTER_CAPABILITIES[section];
  const allSelected = filters.cities.length === allCities.length;
  const activeDaypart = filters.daypart ?? 'all';
  const activeExperiment = filters.experimentGroup ?? 'all';
  const activeStoreId = filters.storeId ?? null;
  const isSingleDate = filters.startDate === filters.endDate;

  const hasNonDefaultCity = !allSelected;
  const hasNonDefaultDate = filters.datePreset !== 'since_launch';
  const hasNonDefaultDaypart = activeDaypart !== 'all';
  const hasNonDefaultExperiment = activeExperiment !== 'all';
  const hasStore = activeStoreId !== null;
  const hasActiveFilters =
    hasNonDefaultCity ||
    hasNonDefaultDate ||
    hasNonDefaultDaypart ||
    hasNonDefaultExperiment ||
    hasStore;

  const disabledNotes = [
    !meta.cityApplies ? meta.disabledReasons.city : null,
    !meta.dateFilterApplies ? meta.disabledReasons.date : null,
    !meta.daypartApplies ? meta.disabledReasons.daypart : null,
    !meta.experimentApplies ? meta.disabledReasons.experiment : null,
    !meta.storeApplies && hasStore ? meta.disabledReasons.store : null,
  ].filter((msg): msg is string => Boolean(msg));

  // Honest data-grain disclosure when any filter is disabled or changes fixed-overhead rules
  let grainNote: string | null = null;
  if (disabledNotes.length > 0) {
    grainNote = disabledNotes[0];
    if (disabledNotes.length > 1) {
      grainNote = `${disabledNotes.length} filters disabled on this view (${meta.sourceGrainNote}).`;
    }
  } else if (hasNonDefaultExperiment && meta.experimentApplies && section !== 'experiment' && section !== 'customers') {
    grainNote =
      'Single experiment arm active: fixed dark-store overhead (₹2,300/store-night) is store-level and excluded from arm-only contribution.';
  } else if (section === 'insights' && (hasStore || hasNonDefaultDate || hasNonDefaultDaypart)) {
    grainNote =
      'Store-level insights reflect active filters; hourly insight uses city × date × hour and experiment insight uses full 8-week post-launch city × arm.';
  }

  const experimentLabel =
    activeExperiment === 'control'
      ? 'Control (₹25 fee)'
      : activeExperiment === 'free_delivery'
      ? 'Free delivery'
      : 'All arms';

  const daypartLabel =
    activeDaypart === 'night'
      ? `Night (${NIGHT_WINDOW_LABEL})`
      : activeDaypart === 'day'
      ? 'Day (04:00–24:00 IST)'
      : 'All hours';

  return (
    <header className="mb-5 lg:mb-6 flex flex-col gap-3.5">
      {/* Row 1: Page heading & primary CSV export action */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-0.5 pt-0.5">
        <div className="flex min-w-0 items-start gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            className="glass-control mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#211216] transition-colors hover:bg-white/85 lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(1.65rem,2.5vw,2.15rem)] font-bold leading-[1.12] tracking-[-0.03em] text-[#211216]">
              {meta.title}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px] leading-snug text-[#634A4F]">
              <span>{meta.subtitle}</span>
              <span className="text-[#211216]/25" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-num text-[12px] font-medium text-[#7E223B]">
                {meta.dateFilterApplies
                  ? formatDateRange(filters.startDate, filters.endDate)
                  : `Post-launch: ${formatDateRange(LAUNCH_DATE, DEFAULT_MAX_DATE)}`}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={onOpenPresentation}
            className="btn-press glass-control inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold text-[#7E223B] hover:bg-white whitespace-nowrap"
            aria-label="Open executive presentation mode"
          >
            <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Present</span>
          </button>

          <button
            type="button"
            onClick={onCopyShareLink}
            className="btn-press glass-control inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-medium text-[#211216] hover:bg-white whitespace-nowrap"
            aria-label="Copy shareable link with current filters"
          >
            {shareCopied ? (
              <Check className="h-3.5 w-3.5 text-[#245C42]" aria-hidden="true" />
            ) : (
              <Link2 className="h-3.5 w-3.5 text-[#7E223B]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{shareCopied ? 'Copied' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="btn-press inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#21181B] px-4 text-[12.5px] font-medium text-white shadow-[0_10px_20px_-8px_rgba(33,24,27,0.46),inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-[#38252B] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Row 2: Unified Interactive Global Filter Bar */}
      <div className="glass-panel flex flex-col gap-2.5 rounded-[20px] px-3.5 py-3 sm:px-4 print:hidden">
        {/* Tier A: Cities & Date Range */}
        <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
          <div
            className={`flex flex-wrap items-center gap-1.5 ${
              meta.cityApplies ? '' : 'opacity-50'
            }`}
            role="group"
            aria-label="Filter by city"
            aria-disabled={!meta.cityApplies}
            title={!meta.cityApplies ? meta.disabledReasons.city : undefined}
          >
            <span className="mr-1 text-[11.5px] font-medium text-[#755C61]">
              Cities{!meta.cityApplies ? ' (locked)' : ''}
            </span>
            <button
              type="button"
              disabled={!meta.cityApplies}
              onClick={onSelectAllCities}
              aria-pressed={meta.cityApplies ? allSelected : undefined}
              className={`btn-press h-8 rounded-lg px-2.5 text-[12px] font-medium whitespace-nowrap ${
                !meta.cityApplies
                  ? 'cursor-not-allowed bg-white/35 text-[#755C61]'
                  : allSelected
                  ? 'bg-[#7E223B] text-white shadow-[0_4px_12px_-4px_rgba(126,34,59,0.5)]'
                  : 'bg-white/46 text-[#4A3438] hover:bg-white/82'
              }`}
            >
              All ({allCities.length})
            </button>
            {allCities.map((city) => {
              const active = filters.cities.includes(city);
              return (
                <button
                  key={city}
                  type="button"
                  disabled={!meta.cityApplies}
                  onClick={() => onToggleCity(city)}
                  aria-pressed={meta.cityApplies ? active : undefined}
                  className={`btn-press h-8 rounded-lg px-2.5 text-[12px] font-medium whitespace-nowrap ${
                    !meta.cityApplies
                      ? 'cursor-not-allowed bg-white/25 text-[#755C61]'
                      : active && !allSelected
                      ? 'bg-[#21181B] text-white shadow-sm'
                      : active
                      ? 'bg-white/78 text-[#211216] hover:bg-white'
                      : 'bg-white/30 text-[#755C61] hover:bg-white/68 hover:text-[#211216]'
                  }`}
                >
                  {city}
                </button>
              );
            })}
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            {meta.dateFilterApplies ? (
              <>
                <div
                  className="flex flex-wrap items-center gap-1 rounded-xl border border-white/65 bg-white/40 p-1"
                  role="group"
                  aria-label="Date range presets"
                >
                  {DATE_PRESETS.map((p) => {
                    const active = filters.datePreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onChangeDatePreset(p.id)}
                        aria-pressed={active}
                        className={`btn-press h-7 rounded-lg px-2.5 text-[11.5px] font-medium whitespace-nowrap ${
                          active
                            ? 'bg-white text-[#211216] shadow-[0_2px_6px_-2px_rgba(42,16,24,0.14)]'
                            : 'text-[#684F54] hover:text-[#211216]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex min-h-9 flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl border border-white/65 bg-white/48 px-2.5 py-1.5 text-[11.5px] text-[#4A3438] sm:flex-nowrap sm:px-3 sm:py-0">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-[#7E223B]" aria-hidden="true" />
                  <input
                    type="date"
                    value={filters.startDate}
                    min={minDate || DEFAULT_MIN_DATE}
                    max={filters.endDate}
                    onChange={(e) => onChangeCustomDates(e.target.value, filters.endDate)}
                    aria-label="Start date"
                    className="font-mono-num w-[114px] min-w-0 rounded bg-transparent text-[11.5px] sm:w-auto"
                  />
                  <span className="text-[#8E7378]" aria-hidden="true">–</span>
                  <input
                    type="date"
                    value={filters.endDate}
                    min={filters.startDate}
                    max={maxDate || DEFAULT_MAX_DATE}
                    onChange={(e) => onChangeCustomDates(filters.startDate, e.target.value)}
                    aria-label="End date"
                    className="font-mono-num w-[114px] min-w-0 rounded bg-transparent text-[11.5px] sm:w-auto"
                  />
                </div>
              </>
            ) : (
              <p className="text-[12px] text-[#6B5257]">
                {section === 'audit'
                  ? 'Q1–Q12 answers stay locked to their canonical baseline definitions.'
                  : 'Full 8-week post-launch period. City & experiment arm filters apply.'}
              </p>
            )}
          </div>
        </div>

        {/* Tier B: Daypart & Experiment Group global controls */}
        <div className="flex flex-col gap-2 border-t border-[#44222A]/8 pt-2.5 md:flex-row md:flex-wrap md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* Daypart */}
            <div
              className={`flex flex-wrap items-center gap-1.5 ${
                meta.daypartApplies ? '' : 'opacity-50'
              }`}
              role="group"
              aria-label="Filter by daypart"
              aria-disabled={!meta.daypartApplies}
              title={!meta.daypartApplies ? meta.disabledReasons.daypart : undefined}
            >
              <span className="text-[11.5px] font-medium text-[#755C61]">
                Daypart{!meta.daypartApplies ? ' (locked)' : ''}
              </span>
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/65 bg-white/40 p-0.5">
                {DAYPART_OPTIONS.map((opt) => {
                  const active = meta.daypartApplies && activeDaypart === opt.id;
                  const forcedNight = section === 'decision-lab' && opt.id === 'night';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!meta.daypartApplies}
                      onClick={() => onChangeDaypart(opt.id)}
                      aria-pressed={meta.daypartApplies ? active : forcedNight}
                      className={`btn-press h-7 rounded-lg px-2.5 text-[11.5px] font-medium whitespace-nowrap ${
                        !meta.daypartApplies
                          ? forcedNight
                            ? 'cursor-not-allowed bg-[#7E223B]/75 text-white'
                            : 'cursor-not-allowed text-[#755C61]'
                          : active
                          ? opt.id === 'night'
                            ? 'bg-[#7E223B] text-white shadow-sm'
                            : 'bg-white text-[#211216] shadow-[0_2px_6px_-2px_rgba(42,16,24,0.14)]'
                          : 'text-[#684F54] hover:text-[#211216]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Experiment Group */}
            <div
              className={`flex flex-wrap items-center gap-1.5 ${
                meta.experimentApplies ? '' : 'opacity-50'
              }`}
              role="group"
              aria-label="Filter by experiment group"
              aria-disabled={!meta.experimentApplies}
              title={!meta.experimentApplies ? meta.disabledReasons.experiment : undefined}
            >
              <span className="text-[11.5px] font-medium text-[#755C61]">
                Experiment{!meta.experimentApplies ? ' (locked)' : ''}
              </span>
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/65 bg-white/40 p-0.5">
                {EXPERIMENT_OPTIONS.map((opt) => {
                  const active = meta.experimentApplies && activeExperiment === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!meta.experimentApplies}
                      onClick={() => onChangeExperimentGroup(opt.id)}
                      aria-pressed={meta.experimentApplies ? active : undefined}
                      className={`btn-press h-7 rounded-lg px-2.5 text-[11.5px] font-medium whitespace-nowrap ${
                        !meta.experimentApplies
                          ? 'cursor-not-allowed text-[#755C61]'
                          : active
                          ? opt.id === 'free_delivery'
                            ? 'bg-[#21181B] text-white shadow-sm'
                            : opt.id === 'control'
                            ? 'bg-[#5F2233] text-white shadow-sm'
                            : 'bg-white text-[#211216] shadow-[0_2px_6px_-2px_rgba(42,16,24,0.14)]'
                          : 'text-[#684F54] hover:text-[#211216]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetAll}
              className="btn-press inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-lg border border-[#7E223B]/20 bg-white/65 px-2.5 text-[11.5px] font-semibold text-[#7E223B] hover:bg-white md:self-auto"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset All</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 3: Drill-down Breadcrumb + Dismissible Active Filter Chips + Grain Honesty Notice */}
      {hasActiveFilters && (
        <div
          className="flex flex-col gap-2 rounded-2xl border border-[#44222A]/10 bg-white/45 px-3.5 py-2.5 backdrop-blur-md"
          aria-label="Active filters and drill-down path"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Breadcrumb path: All Cities -> City -> Store -> Date -> Hour */}
            <nav
              aria-label="Drill-down breadcrumb"
              className="flex flex-wrap items-center gap-1 text-[11.5px] text-[#634A4F]"
            >
              <button
                type="button"
                onClick={() => {
                  onSelectAllCities();
                  if (section !== 'cities') onNavigate('cities');
                }}
                className="rounded px-1.5 py-0.5 font-medium hover:bg-white/75 hover:text-[#211216]"
              >
                All Cities
              </button>
              {hasNonDefaultCity && (
                <>
                  <ChevronRight className="h-3 w-3 text-[#9B8085]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => {
                      onClearStore();
                      onNavigate('cities');
                    }}
                    className={`rounded px-1.5 py-0.5 font-semibold hover:bg-white/75 ${
                      !hasStore && !isSingleDate ? 'text-[#7E223B]' : 'text-[#241418]'
                    }`}
                  >
                    {filters.cities.join(', ')}
                  </button>
                </>
              )}
              {hasStore && (
                <>
                  <ChevronRight className="h-3 w-3 text-[#9B8085]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => onNavigate('cities')}
                    className={`font-mono-num rounded px-1.5 py-0.5 font-semibold hover:bg-white/75 ${
                      !isSingleDate ? 'text-[#7E223B]' : 'text-[#241418]'
                    }`}
                  >
                    {activeStoreId}
                    {selectedStoreInfo ? ` (${selectedStoreInfo.night_enabled ? 'night' : 'day-only'})` : ''}
                  </button>
                </>
              )}
              {isSingleDate && (
                <>
                  <ChevronRight className="h-3 w-3 text-[#9B8085]" aria-hidden="true" />
                  <span className="font-mono-num rounded px-1.5 py-0.5 font-semibold text-[#7E223B]">
                    {formatShortDate(filters.startDate)}
                  </span>
                </>
              )}
              {section === 'hourly' && (
                <>
                  <ChevronRight className="h-3 w-3 text-[#9B8085]" aria-hidden="true" />
                  <span className="rounded px-1.5 py-0.5 font-semibold text-[#241418]">
                    Hourly (IST)
                  </span>
                </>
              )}
            </nav>

            {/* Dismissible Active Filter Chips — paused filters clearly labeled */}
            <div className="flex flex-wrap items-center gap-1.5">
              {hasNonDefaultCity && (
                <button
                  type="button"
                  onClick={onSelectAllCities}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    meta.cityApplies
                      ? 'border-[#44222A]/12 bg-white/80 text-[#241418] hover:border-[#7E223B]/35 hover:text-[#7E223B]'
                      : 'border-dashed border-[#44222A]/20 bg-white/45 text-[#6E555B]'
                  }`}
                  aria-label={`Remove city filter ${filters.cities.join(', ')}`}
                >
                  <span>
                    City: {filters.cities.join(', ')}
                    {!meta.cityApplies ? ' (paused here)' : ''}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
              {hasStore && (
                <button
                  type="button"
                  onClick={onClearStore}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    meta.storeApplies
                      ? 'border-[#7E223B]/25 bg-[#7E223B]/8 text-[#7E223B] hover:bg-[#7E223B]/14'
                      : 'border-dashed border-[#44222A]/20 bg-white/45 text-[#6E555B]'
                  }`}
                  aria-label={`Remove store filter ${activeStoreId}`}
                >
                  <span className="font-mono-num">
                    Store: {activeStoreId}
                    {!meta.storeApplies ? ' (paused here)' : ''}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
              {hasNonDefaultDate && (
                <button
                  type="button"
                  onClick={() => onChangeDatePreset('since_launch')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                    meta.dateFilterApplies
                      ? 'border-[#44222A]/12 bg-white/80 text-[#241418] hover:border-[#7E223B]/35 hover:text-[#7E223B]'
                      : 'border-dashed border-[#44222A]/20 bg-white/45 text-[#6E555B]'
                  }`}
                  aria-label="Reset date range to Since Launch"
                >
                  <span className="font-mono-num">
                    Date: {formatDateRange(filters.startDate, filters.endDate)}
                    {!meta.dateFilterApplies ? ' (paused here)' : ''}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
              {hasNonDefaultDaypart && (
                <button
                  type="button"
                  onClick={() => onChangeDaypart('all')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    meta.daypartApplies
                      ? 'border-[#7E223B]/25 bg-[#7E223B]/8 text-[#7E223B] hover:bg-[#7E223B]/14'
                      : 'border-dashed border-[#44222A]/20 bg-white/45 text-[#6E555B]'
                  }`}
                  aria-label={`Remove daypart filter ${daypartLabel}`}
                >
                  <span>
                    {daypartLabel}
                    {!meta.daypartApplies ? ' (paused here)' : ''}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
              {hasNonDefaultExperiment && (
                <button
                  type="button"
                  onClick={() => onChangeExperimentGroup('all')}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    meta.experimentApplies
                      ? 'border-[#44222A]/18 bg-[#21181B]/8 text-[#21181B] hover:bg-[#21181B]/14'
                      : 'border-dashed border-[#44222A]/20 bg-white/45 text-[#6E555B]'
                  }`}
                  aria-label={`Remove experiment arm filter ${experimentLabel}`}
                >
                  <span>
                    {experimentLabel}
                    {!meta.experimentApplies ? ' (paused here)' : ''}
                  </span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {grainNote && (
            <p className="flex items-start gap-1.5 border-t border-[#44222A]/8 pt-1.5 text-[11.5px] leading-snug text-[#634A4F]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7E223B]" aria-hidden="true" />
              <span>{grainNote}</span>
            </p>
          )}
        </div>
      )}
      {!hasActiveFilters && disabledNotes.length > 0 && (
        <p className="flex items-start gap-1.5 rounded-xl border border-[#44222A]/10 bg-white/40 px-3.5 py-2 text-[11.5px] leading-snug text-[#634A4F]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7E223B]" aria-hidden="true" />
          <span>{disabledNotes.join(' · ')}</span>
        </p>
      )}
    </header>
  );
}
