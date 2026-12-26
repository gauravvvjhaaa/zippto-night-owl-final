import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';
import {
  CityName,
  DashboardData,
  DashboardFilters,
  DatePreset,
  DaypartFilter,
  DecisionLabInputs,
  ExperimentGroupFilter,
  MetricDocumentation,
  NavSection,
} from './types/analytics';
import { DEFAULT_MAX_DATE, DEFAULT_MIN_DATE, LAUNCH_DATE } from './data/constants';
import { loadDashboardData } from './data/dataLoader';
import { filterDailyStore } from './data/dailyStoreMetrics';
import { computeHourlyEconomics, filterHourlyCity } from './data/hourlyMetrics';
import {
  computeCityExperimentBreakdown,
  filterExperimentCells,
} from './data/experimentMetrics';
import {
  computeDecisionLabScenario,
  deriveDecisionLabBaseline,
  getDefaultDecisionLabInputs,
} from './data/decisionLab';
import { generateSmartInsights } from './data/smartInsights';
import { getMetricDoc } from './data/metricRegistry';
import { buildShareableUrl, parseDashboardUrlState } from './utils/urlState';
import { downloadCsv } from './utils/format';
import { describeAppliedFiltersForExport } from './data/filterCapabilities';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { SchemaDrawer } from './components/SchemaDrawer';
import { MetricDocDrawer } from './components/MetricDocDrawer';
import { ExecutivePresentationMode } from './components/ExecutivePresentationMode';
import { ExecutiveOverview } from './pages/ExecutiveOverview';
import { UnitEconomics } from './pages/UnitEconomics';
import { HourlyEconomics } from './pages/HourlyEconomics';
import { CityPerformance } from './pages/CityPerformance';
import { CustomerBehaviour } from './pages/CustomerBehaviour';
import { ExperimentAnalysis } from './pages/ExperimentAnalysis';
import { DecisionLab } from './pages/DecisionLab';
import { SmartInsights } from './pages/SmartInsights';
import { DataTrustCentre } from './pages/DataTrustCentre';
import { AuditAndAnswers, buildVerifiedAnswers } from './pages/AuditAndAnswers';
import { useReducedMotion } from './hooks/useReducedMotion';

export default function App() {
  const prefersReducedMotion = useReducedMotion();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [schemaOpen, setSchemaOpen] = useState(false);
  const [presentationOpen, setPresentationOpen] = useState(false);
  const [inspectedDoc, setInspectedDoc] = useState<MetricDocumentation | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [filterSettling, setFilterSettling] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [highlightedCity, setHighlightedCity] = useState<CityName | null>(null);
  const scenarioInputsRef = useRef<DecisionLabInputs | null>(null);
  const shareTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const [filters, setFilters] = useState<DashboardFilters>({
    cities: ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'],
    startDate: LAUNCH_DATE,
    endDate: DEFAULT_MAX_DATE,
    datePreset: 'since_launch',
    daypart: 'all',
    experimentGroup: 'all',
    storeId: null,
  });

  const fetchData = useCallback((isRetry = false) => {
    setLoading(true);
    setError(null);
    if (isRetry) {
      setRetryCount((prev) => prev + 1);
    }
    loadDashboardData({ force: isRetry })
      .then((loaded) => {
        if (!mountedRef.current) return;
        setData(loaded);
        const urlState = parseDashboardUrlState(
          window.location.search,
          loaded.allCities,
          loaded.minDate,
          loaded.maxDate,
          new Set(loaded.stores.map((s) => s.store_id))
        );
        if (urlState.section) {
          setActiveSection(urlState.section);
        }
        setFilters((prev) => ({
          ...prev,
          cities: urlState.cities ?? loaded.allCities,
          startDate: urlState.startDate ?? LAUNCH_DATE,
          endDate: urlState.endDate ?? loaded.maxDate,
          datePreset: urlState.datePreset ?? 'since_launch',
          daypart: urlState.daypart ?? 'all',
          experimentGroup: urlState.experimentGroup ?? 'all',
          storeId: urlState.storeId ?? null,
        }));
        setLoading(false);
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        setError(err instanceof Error ? err.message : 'Unable to load dashboard datasets.');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    fetchData(false);
    return () => {
      mountedRef.current = false;
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    };
  }, [fetchData]);

  // Subtle non-blocking settle when filters change (never unmounts or hides data)
  const filterSignature = `${filters.cities.join('|')}-${filters.startDate}-${filters.endDate}-${filters.daypart ?? 'all'}-${filters.experimentGroup ?? 'all'}-${filters.storeId ?? ''}`;
  useEffect(() => {
    if (prefersReducedMotion || loading) return;
    setFilterSettling(false);
    const raf = window.requestAnimationFrame(() => setFilterSettling(true));
    const timer = window.setTimeout(() => setFilterSettling(false), 210);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [filterSignature, prefersReducedMotion, loading]);

  // Strictly separated grain filtering (never joins user-level experiment rows to store aggregates)
  const filteredDailyStore = useMemo(() => {
    if (!data) return [];
    return filterDailyStore(data.dailyStore, filters);
  }, [data, filters]);

  const filteredHourlyCity = useMemo(() => {
    if (!data) return [];
    return filterHourlyCity(data.hourlyCity, filters);
  }, [data, filters]);

  const filteredExperimentCells = useMemo(() => {
    if (!data) return [];
    return filterExperimentCells(
      data.experimentSummary.cells,
      filters.cities,
      filters.experimentGroup ?? 'all'
    );
  }, [data, filters.cities, filters.experimentGroup]);

  const selectedStoreInfo = useMemo(() => {
    if (!data || !filters.storeId) return null;
    return data.stores.find((s) => s.store_id === filters.storeId) ?? null;
  }, [data, filters.storeId]);

  const handleToggleCity = (city: CityName) => {
    if (!data) return;
    setFilters((prev) => {
      let nextCities: CityName[];
      if (prev.cities.length === data.allCities.length) {
        nextCities = [city];
      } else {
        const exists = prev.cities.includes(city);
        if (exists) {
          nextCities =
            prev.cities.length === 1
              ? data.allCities
              : prev.cities.filter((c) => c !== city);
        } else {
          nextCities = [...prev.cities, city];
        }
      }
      const nextStoreId =
        prev.storeId && selectedStoreInfo && !nextCities.includes(selectedStoreInfo.city)
          ? null
          : prev.storeId;
      return { ...prev, cities: nextCities, storeId: nextStoreId };
    });
  };

  const handleSelectCityExclusive = (city: CityName) => {
    if (!data) return;
    setFilters((prev) => {
      const isAlreadyOnly = prev.cities.length === 1 && prev.cities[0] === city;
      const nextCities = isAlreadyOnly ? data.allCities : [city];
      const nextStoreId =
        prev.storeId && selectedStoreInfo && !nextCities.includes(selectedStoreInfo.city)
          ? null
          : prev.storeId;
      return { ...prev, cities: nextCities, storeId: nextStoreId };
    });
  };

  const handleSelectAllCities = () => {
    if (!data) return;
    setFilters((prev) => ({ ...prev, cities: data.allCities, storeId: null }));
  };

  const handleChangeDatePreset = (preset: DatePreset) => {
    const minDate = data?.minDate ?? DEFAULT_MIN_DATE;
    const maxDate = data?.maxDate ?? DEFAULT_MAX_DATE;
    if (preset === 'since_launch') {
      setFilters((prev) => ({
        ...prev,
        datePreset: preset,
        startDate: LAUNCH_DATE,
        endDate: maxDate,
      }));
    } else if (preset === 'full_period') {
      setFilters((prev) => ({
        ...prev,
        datePreset: preset,
        startDate: minDate,
        endDate: maxDate,
      }));
    } else if (preset === 'pre_launch') {
      setFilters((prev) => ({
        ...prev,
        datePreset: preset,
        startDate: minDate,
        endDate: '2026-09-27',
      }));
    }
  };

  const handleChangeCustomDates = (start: string, end: string) => {
    if (!start || !end) return;
    const safeStart = start <= end ? start : end;
    const safeEnd = end >= start ? end : start;
    setFilters((prev) => ({
      ...prev,
      datePreset: 'custom',
      startDate: safeStart,
      endDate: safeEnd,
    }));
  };

  const handleChangeDaypart = (daypart: DaypartFilter) => {
    setFilters((prev) => ({
      ...prev,
      daypart: prev.daypart === daypart && daypart !== 'all' ? 'all' : daypart,
    }));
  };

  const handleSetDaypartDirect = (daypart: DaypartFilter) => {
    setFilters((prev) => ({ ...prev, daypart }));
  };

  const handleChangeExperimentGroup = (group: ExperimentGroupFilter) => {
    setFilters((prev) => ({
      ...prev,
      experimentGroup: prev.experimentGroup === group && group !== 'all' ? 'all' : group,
    }));
  };

  const handleSetExperimentGroupDirect = (group: ExperimentGroupFilter) => {
    setFilters((prev) => ({ ...prev, experimentGroup: group }));
  };

  const handleSelectStore = (storeId: string | null, city?: CityName) => {
    setFilters((prev) => {
      if (storeId === null || prev.storeId === storeId) {
        return { ...prev, storeId: null };
      }
      return {
        ...prev,
        storeId,
        cities: city ? [city] : prev.cities,
      };
    });
  };

  const handleDrillToDate = (date: string, city?: CityName) => {
    setFilters((prev) => ({
      ...prev,
      datePreset: 'custom',
      startDate: date,
      endDate: date,
      cities: city ? [city] : prev.cities,
    }));
  };

  const handleDrillToHour = (date: string, city?: CityName) => {
    setFilters((prev) => ({
      ...prev,
      datePreset: 'custom',
      startDate: date,
      endDate: date,
      cities: city ? [city] : prev.cities,
    }));
    setActiveSection('hourly');
  };

  const handleResetAll = () => {
    if (!data) return;
    setHighlightedCity(null);
    setFilters({
      cities: data.allCities,
      startDate: LAUNCH_DATE,
      endDate: data.maxDate,
      datePreset: 'since_launch',
      daypart: 'all',
      experimentGroup: 'all',
      storeId: null,
    });
  };

  const handleInspectMetricById = useCallback((metricId: string) => {
    const doc = getMetricDoc(metricId);
    if (doc) setInspectedDoc(doc);
  }, []);

  const handleCopyShareLink = useCallback(async () => {
    if (!data) return;
    const shareUrl = buildShareableUrl(
      window.location.href,
      activeSection,
      filters,
      data.allCities
    );
    window.history.replaceState(null, '', shareUrl);
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setShareCopied(true);
    if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    shareTimerRef.current = window.setTimeout(() => setShareCopied(false), 2200);
  }, [data, activeSection, filters]);

  const handleExportCsv = () => {
    if (!data) return;
    const filterMeta = describeAppliedFiltersForExport(
      activeSection,
      filters,
      data.allCities.length,
      activeSection === 'audit' ? DEFAULT_MIN_DATE : LAUNCH_DATE,
      DEFAULT_MAX_DATE
    );
    if (activeSection === 'hourly') {
      const rows = computeHourlyEconomics(filteredHourlyCity).map((r) => ({
        hour_ist: r.label,
        window: r.isNight ? 'night (00:00–04:00 IST, 04:00 excluded)' : 'day (04:00–24:00 IST)',
        availability: r.availability,
        source_row_count: r.sourceRowCount,
        orders: r.ordersDisplay,
        gmv: r.hasSourceRows ? Number(r.gmv.toFixed(2)) : null,
        refunds: r.hasSourceRows ? Number(r.refunds.toFixed(2)) : null,
        aov: r.aov !== null ? Number(r.aov.toFixed(2)) : null,
        net_revenue: r.netRevenueDisplay !== null ? Number(r.netRevenueDisplay.toFixed(2)) : null,
        rider_cost: r.riderCostDisplay !== null ? Number(r.riderCostDisplay.toFixed(2)) : null,
        packaging: r.packagingDisplay !== null ? Number(r.packagingDisplay.toFixed(2)) : null,
        variable_cm_total:
          r.variableCmTotalDisplay !== null ? Number(r.variableCmTotalDisplay.toFixed(2)) : null,
        variable_cm_per_order:
          r.variableCmPerOrder !== null ? Number(r.variableCmPerOrder.toFixed(2)) : null,
        on_time_pct: r.onTimePct !== null ? Number(r.onTimePct.toFixed(2)) : null,
        refund_rate_pct: r.refundRatePct !== null ? Number(r.refundRatePct.toFixed(2)) : null,
      }));
      downloadCsv(
        `zippto_hourly_economics_${filters.startDate}_to_${filters.endDate}.csv`,
        rows,
        filterMeta.lines
      );
    } else if (activeSection === 'audit') {
      const rows = buildVerifiedAnswers(data).map((a) => ({
        id: a.id,
        question: a.question,
        verified_answer: a.answer,
        definition: a.definition,
        source_dataset: a.source,
        reference: a.reference,
      }));
      downloadCsv('zippto_verified_12_answers.csv', rows, filterMeta.lines);
    } else if (activeSection === 'customers' || activeSection === 'experiment') {
      const rows = computeCityExperimentBreakdown(filteredExperimentCells, filters.cities).map(
        (r) => ({
          city: r.city,
          control_users: r.controlUsers,
          free_delivery_users: r.freeUsers,
          control_night_orders_per_user: Number(r.controlNightPerUser.toFixed(4)),
          free_night_orders_per_user: Number(r.freeNightPerUser.toFixed(4)),
          lift_pct: Number(r.liftPct.toFixed(2)),
          night_p_value: Number(r.nightPValue.toExponential(4)),
          control_cm_per_user: Number(r.controlCmPerUser.toFixed(2)),
          free_cm_per_user: Number(r.freeCmPerUser.toFixed(2)),
          cm_diff_per_user: Number(r.cmDiff.toFixed(2)),
          cm_raw_p_value: Number(r.cmPValue.toFixed(4)),
          cm_holm_adjusted_p_value: Number(r.cmHolmPValue.toFixed(4)),
          control_cm_night_per_user: Number(r.controlCmNightPerUser.toFixed(2)),
          free_cm_night_per_user: Number(r.freeCmNightPerUser.toFixed(2)),
          cm_night_diff_per_user: Number(r.cmNightDiff.toFixed(2)),
          cm_night_raw_p_value: Number(r.cmNightPValue.toExponential(4)),
          cm_night_holm_adjusted_p_value: Number(r.cmNightHolmPValue.toExponential(4)),
        })
      );
      downloadCsv('zippto_experiment_summary.csv', rows, filterMeta.lines);
    } else if (activeSection === 'decision-lab') {
      const base = deriveDecisionLabBaseline(filteredDailyStore, filters, data.stores, data.costSheet);
      const inp = scenarioInputsRef.current ?? getDefaultDecisionLabInputs(base);
      const res = computeDecisionLabScenario(base, inp);
      const rows: Array<Record<string, string | number | null>> = [
        {
          metric: 'Night orders',
          actual_baseline: res.baseline.nightOrders,
          hypothetical_scenario: res.scenario.nightOrders,
          difference: res.delta.nightOrders,
          status: 'hypothetical_scenario_not_actual',
        },
        {
          metric: 'Store-nights',
          actual_baseline: res.baseline.storeNights,
          hypothetical_scenario: res.scenario.storeNights,
          difference: res.delta.storeNights,
          status: 'hypothetical_scenario_not_actual',
        },
        {
          metric: 'Variable CM / order (INR)',
          actual_baseline:
            res.baseline.variableCmPerOrder !== null
              ? Number(res.baseline.variableCmPerOrder.toFixed(2))
              : null,
          hypothetical_scenario:
            res.scenario.variableCmPerOrder !== null
              ? Number(res.scenario.variableCmPerOrder.toFixed(2))
              : null,
          difference:
            res.delta.variableCmPerOrder !== null
              ? Number(res.delta.variableCmPerOrder.toFixed(2))
              : null,
          status: 'hypothetical_scenario_not_actual',
        },
        {
          metric: 'Total variable CM (INR)',
          actual_baseline: Number(res.baseline.variableCmTotal.toFixed(2)),
          hypothetical_scenario: Number(res.scenario.variableCmTotal.toFixed(2)),
          difference: Number(res.delta.variableCmTotal.toFixed(2)),
          status: 'hypothetical_scenario_not_actual',
        },
        {
          metric: 'Fixed night store cost (INR)',
          actual_baseline: Number(res.baseline.fixedNightCost.toFixed(2)),
          hypothetical_scenario: Number(res.scenario.fixedNightCost.toFixed(2)),
          difference: Number(res.delta.fixedNightCost.toFixed(2)),
          status: 'hypothetical_scenario_not_actual',
        },
        {
          metric: 'Fully loaded night CM (INR)',
          actual_baseline: Number(res.baseline.fullyLoadedCm.toFixed(2)),
          hypothetical_scenario: Number(res.scenario.fullyLoadedCm.toFixed(2)),
          difference: Number(res.delta.fullyLoadedCm.toFixed(2)),
          status: 'hypothetical_scenario_not_actual',
        },
        {
          metric: 'Net CM / order (INR)',
          actual_baseline:
            res.baseline.cmPerOrder !== null ? Number(res.baseline.cmPerOrder.toFixed(2)) : null,
          hypothetical_scenario:
            res.scenario.cmPerOrder !== null ? Number(res.scenario.cmPerOrder.toFixed(2)) : null,
          difference: res.delta.cmPerOrder !== null ? Number(res.delta.cmPerOrder.toFixed(2)) : null,
          status: 'hypothetical_scenario_not_actual',
        },
        {
          metric: 'Break-even orders / store-night',
          actual_baseline:
            res.baseline.breakEvenOrdersPerStoreNight !== null
              ? Number(res.baseline.breakEvenOrdersPerStoreNight.toFixed(2))
              : null,
          hypothetical_scenario:
            res.scenario.breakEvenOrdersPerStoreNight !== null
              ? Number(res.scenario.breakEvenOrdersPerStoreNight.toFixed(2))
              : null,
          difference:
            res.delta.breakEvenOrdersPerStoreNight !== null
              ? Number(res.delta.breakEvenOrdersPerStoreNight.toFixed(2))
              : null,
          status: 'hypothetical_scenario_not_actual',
        },
      ];
      downloadCsv(
        `zippto_decision_lab_scenario_${filters.startDate}_to_${filters.endDate}.csv`,
        rows,
        filterMeta.lines
      );
    } else if (activeSection === 'insights') {
      const items = generateSmartInsights({
        filteredDailyRows: filteredDailyStore,
        filteredHourlyRows: filteredHourlyCity,
        filteredExperimentCells,
        filters,
        stores: data.stores,
        costSheet: data.costSheet,
      });
      const rows = items.map((item) => ({
        category: item.categoryLabel,
        tone: item.tone,
        title: item.title,
        headline_metric: item.headlineMetric,
        comparison: item.comparison,
        summary: item.summary,
        date_range: item.dateRange,
        source_metric: item.sourceMetric,
        source_dataset: item.sourceDataset,
        linked_section: item.targetSection,
      }));
      downloadCsv(
        `zippto_smart_insights_${filters.startDate}_to_${filters.endDate}.csv`,
        rows,
        filterMeta.lines
      );
    } else {
      const rows = filteredDailyStore.map((r) => ({
        date: r.date,
        store_id: r.store_id,
        city: r.city,
        daypart: r.daypart,
        experiment_group: r.experiment_group,
        orders: r.orders,
        gmv: r.gmv,
        refunds: r.refunds,
        net_revenue: r.net_revenue,
        rider_cost: r.rider_cost,
        packaging: r.packaging,
        on_time: r.on_time,
      }));
      downloadCsv(
        `zippto_daily_store_${filters.startDate}_to_${filters.endDate}.csv`,
        rows,
        filterMeta.lines
      );
    }
  };

  if (loading) {
    return (
      <div
        className="zippto-canvas min-h-screen overflow-x-clip p-3 md:p-4 lg:p-5"
        role="status"
        aria-busy="true"
        aria-label="Loading Zippto Night Owl dashboard datasets"
      >
        <span className="sr-only">Loading compact aggregate analytics datasets…</span>
        <div className="mx-auto flex max-w-[1600px] gap-4 lg:gap-5">
          {/* Desktop sidebar skeleton */}
          <div className="hidden lg:block lg:h-[calc(100vh-2rem)] lg:w-[264px] lg:shrink-0">
            <div className="glass-sidebar flex h-full flex-col rounded-[28px] p-4">
              <div className="mb-6 flex items-center gap-3 border-b border-white/10 pb-4 pt-1">
                <div className="skeleton-block-dark h-10 w-10 rounded-2xl" />
                <div className="space-y-2">
                  <div className="skeleton-block-dark h-4 w-20 rounded-md" />
                  <div className="skeleton-block-dark h-3 w-28 rounded-md" />
                </div>
              </div>
              <div className="space-y-2">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="skeleton-block-dark h-12 w-full rounded-2xl" />
                ))}
              </div>
            </div>
          </div>

          {/* Main skeleton */}
          <div className="min-w-0 flex-1 space-y-5 lg:space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="skeleton-block h-8 w-56 rounded-xl" />
                  <div className="skeleton-block h-4 w-72 max-w-[80vw] rounded-lg" />
                </div>
                <div className="skeleton-block h-10 w-28 rounded-xl" />
              </div>
              <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-[20px] px-4 py-3">
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="skeleton-block h-8 w-20 rounded-lg" />
                  ))}
                </div>
                <div className="skeleton-block h-8 w-64 max-w-full rounded-xl" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:gap-5 xl:grid-cols-12">
              <div className="charcoal-hero-card rounded-[26px] p-6 xl:col-span-5">
                <div className="skeleton-block-dark h-4 w-48 rounded-md" />
                <div className="skeleton-block-dark mt-3 h-5 w-64 max-w-full rounded-md" />
                <div className="skeleton-block-dark mt-6 h-12 w-40 rounded-xl" />
                <div className="mt-6 space-y-3 border-t border-white/10 pt-4">
                  <div className="skeleton-block-dark h-4 w-full rounded-md" />
                  <div className="skeleton-block-dark h-4 w-full rounded-md" />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-7">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="glass-panel rounded-[22px] p-5">
                    <div className="skeleton-block h-4 w-32 rounded-md" />
                    <div className="skeleton-block mt-4 h-9 w-28 rounded-lg" />
                    <div className="skeleton-block mt-4 h-3 w-40 rounded-md" />
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:gap-5 xl:grid-cols-12">
              <div className="glass-panel h-[340px] rounded-[24px] p-6 xl:col-span-8">
                <div className="skeleton-block h-5 w-52 rounded-md" />
                <div className="skeleton-block mt-5 h-[240px] w-full rounded-2xl" />
              </div>
              <div className="glass-panel h-[340px] rounded-[24px] p-6 xl:col-span-4">
                <div className="skeleton-block h-5 w-32 rounded-md" />
                <div className="skeleton-block mx-auto mt-8 h-[190px] w-[190px] rounded-full" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="zippto-canvas flex min-h-screen items-center justify-center p-6">
        <div
          role="alert"
          aria-live="assertive"
          className="glass-panel w-full max-w-md rounded-[28px] p-8 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7E223B]/12 text-[#7E223B]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-[18px] font-bold text-[#241418]">
            Dataset failed to load
          </h1>
          <p className="mt-2 rounded-xl border border-[#44222A]/10 bg-white/55 px-3.5 py-2.5 text-left font-mono text-[11.5px] leading-relaxed text-[#5C4348] break-words">
            {error || 'Unexpected error while reading aggregate data files.'}
          </p>
          <p className="mt-2.5 text-[12px] text-[#70565B]">
            Check your network connection or verify the compact files under <code>/data/</code>, then retry.
          </p>
          <button
            type="button"
            onClick={() => fetchData(true)}
            className="btn-press mt-5 inline-flex items-center gap-2 rounded-xl bg-[#241B1E] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#3A272C]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{retryCount > 0 ? `Retry loading (attempt ${retryCount + 1})` : 'Retry loading'}</span>
          </button>
        </div>
      </div>
    );
  }

  const nightStoreCount = data.stores.filter((s) => s.night_enabled).length;

  return (
    <div className="zippto-canvas min-h-screen overflow-x-clip p-3 md:p-4 lg:p-5">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-[#21181B] focus:px-4 focus:py-2.5 focus:text-[13px] focus:font-medium focus:text-white focus:shadow-lg"
      >
        Skip to dashboard content
      </a>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {`Showing ${activeSection.replace('-', ' ')} for ${filters.cities.join(', ')}, ${filters.daypart ?? 'all'} hours, ${filters.experimentGroup ?? 'all'} experiment arm${filters.storeId ? `, store ${filters.storeId}` : ''} from ${filters.startDate} to ${filters.endDate}.`}
      </div>

      <div className="mx-auto flex max-w-[1600px] gap-4 lg:gap-5">
        <Sidebar
          activeSection={activeSection}
          onSelect={setActiveSection}
          onOpenSchema={() => setSchemaOpen(true)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          datasetSummary={{
            dailyRows: data.dailyStore.length,
            expUsers: data.auditSummary.experimentAssignedUsers,
            nightStores: nightStoreCount,
            cityCount: data.allCities.length,
          }}
        />

        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 pb-8 outline-none">
          <TopBar
            section={activeSection}
            filters={filters}
            allCities={data.allCities}
            minDate={data.minDate}
            maxDate={data.maxDate}
            selectedStoreInfo={selectedStoreInfo}
            onToggleCity={handleToggleCity}
            onSelectAllCities={handleSelectAllCities}
            onChangeDatePreset={handleChangeDatePreset}
            onChangeCustomDates={handleChangeCustomDates}
            onChangeDaypart={handleChangeDaypart}
            onChangeExperimentGroup={handleChangeExperimentGroup}
            onClearStore={() => handleSelectStore(null)}
            onResetAll={handleResetAll}
            onNavigate={(sec) => setActiveSection(sec)}
            onExportCsv={handleExportCsv}
            onCopyShareLink={() => void handleCopyShareLink()}
            shareCopied={shareCopied}
            onOpenPresentation={() => setPresentationOpen(true)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            mobileMenuOpen={mobileMenuOpen}
          />

          <div key={activeSection} className="page-enter">
            <div className={filterSettling ? 'filter-settle' : ''}>
              {activeSection === 'overview' && (
                <ExecutiveOverview
                  filteredRows={filteredDailyStore}
                  filters={filters}
                  stores={data.stores}
                  costSheet={data.costSheet}
                  deliveredOrders16Weeks={data.auditSummary.deliveredOrders16Weeks}
                  onNavigate={(sec) => setActiveSection(sec)}
                  onResetFilters={handleResetAll}
                  onSetDaypart={handleSetDaypartDirect}
                  onSelectDateRange={handleChangeCustomDates}
                  onDrillToHour={handleDrillToHour}
                  onInspectMetric={handleInspectMetricById}
                  reducedMotion={prefersReducedMotion}
                />
              )}

              {activeSection === 'unit-economics' && (
                <UnitEconomics
                  filteredRows={filteredDailyStore}
                  filters={filters}
                  stores={data.stores}
                  hourlyRiderCost={data.hourlyRiderCost}
                  costSheet={data.costSheet}
                  onResetFilters={handleResetAll}
                  onChangeDaypart={handleChangeDaypart}
                  reducedMotion={prefersReducedMotion}
                />
              )}

              {activeSection === 'hourly' && (
                <HourlyEconomics
                  filteredHourlyRows={filteredHourlyCity}
                  filters={filters}
                  stores={data.stores}
                  costSheet={data.costSheet}
                  selectedStoreInfo={selectedStoreInfo}
                  onResetFilters={handleResetAll}
                  onClearStore={() => handleSelectStore(null)}
                  onClearExperiment={() => handleSetExperimentGroupDirect('all')}
                  onResetDate={() => handleChangeDatePreset('since_launch')}
                  reducedMotion={prefersReducedMotion}
                />
              )}

              {activeSection === 'cities' && (
                <CityPerformance
                  filteredRows={filteredDailyStore}
                  allDailyRows={data.dailyStore}
                  filters={filters}
                  stores={data.stores}
                  costSheet={data.costSheet}
                  highlightedCity={highlightedCity}
                  onHighlightCity={setHighlightedCity}
                  onToggleCityExclusive={handleSelectCityExclusive}
                  onSelectStore={handleSelectStore}
                  onDrillToHour={handleDrillToHour}
                  onDrillToDate={handleDrillToDate}
                  onResetFilters={handleResetAll}
                  reducedMotion={prefersReducedMotion}
                />
              )}

              {activeSection === 'customers' && (
                <CustomerBehaviour
                  filteredCells={filteredExperimentCells}
                  selectedCities={filters.cities}
                  experimentGroup={filters.experimentGroup ?? 'all'}
                  weeklyRetention={data.weeklyRetention}
                  highlightedCity={highlightedCity}
                  onHighlightCity={setHighlightedCity}
                  onToggleCityExclusive={handleSelectCityExclusive}
                  onChangeExperimentGroup={handleChangeExperimentGroup}
                  onResetFilters={handleResetAll}
                  reducedMotion={prefersReducedMotion}
                />
              )}

              {activeSection === 'experiment' && (
                <ExperimentAnalysis
                  filteredCells={filteredExperimentCells}
                  dailyStore={data.dailyStore}
                  selectedCities={filters.cities}
                  experimentGroup={filters.experimentGroup ?? 'all'}
                  stores={data.stores}
                  costSheet={data.costSheet}
                  highlightedCity={highlightedCity}
                  onHighlightCity={setHighlightedCity}
                  onToggleCityExclusive={handleSelectCityExclusive}
                  onChangeExperimentGroup={handleChangeExperimentGroup}
                  onShowBothArms={() => handleSetExperimentGroupDirect('all')}
                  onResetFilters={handleResetAll}
                  reducedMotion={prefersReducedMotion}
                />
              )}

              {activeSection === 'decision-lab' && (
                <DecisionLab
                  filteredRows={filteredDailyStore}
                  filters={filters}
                  stores={data.stores}
                  costSheet={data.costSheet}
                  onSetDaypart={handleSetDaypartDirect}
                  onResetFilters={handleResetAll}
                  onScenarioChange={(next) => {
                    scenarioInputsRef.current = next;
                  }}
                  onInspectMetric={handleInspectMetricById}
                  reducedMotion={prefersReducedMotion}
                />
              )}

              {activeSection === 'insights' && (
                <SmartInsights
                  filteredDailyRows={filteredDailyStore}
                  filteredHourlyRows={filteredHourlyCity}
                  filteredExperimentCells={filteredExperimentCells}
                  filters={filters}
                  stores={data.stores}
                  costSheet={data.costSheet}
                  onNavigate={(sec) => setActiveSection(sec)}
                />
              )}

              {activeSection === 'data-trust' && (
                <DataTrustCentre
                  data={data}
                  onInspectMetric={(doc) => setInspectedDoc(doc)}
                  onExportCsv={handleExportCsv}
                  onCopyShareLink={handleCopyShareLink}
                  shareCopied={shareCopied}
                  onOpenPresentation={() => setPresentationOpen(true)}
                  onNavigate={(sec) => setActiveSection(sec)}
                />
              )}

              {activeSection === 'audit' && <AuditAndAnswers data={data} />}
            </div>
          </div>

          {/* Quiet provenance footer */}
          <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[#44222A]/10 px-1 pt-4 text-[11.5px] text-[#7A6166] print:hidden">
            <span>
              Zippto Night Owl · Historical analytics dataset (03 Aug – 22 Nov 2026, IST)
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveSection('data-trust')}
                className="font-medium text-[#5C4348] underline-offset-4 transition-colors hover:text-[#7E223B] hover:underline"
              >
                Data Trust Centre
              </button>
              <button
                type="button"
                onClick={() => setSchemaOpen(true)}
                className="font-medium text-[#5C4348] underline-offset-4 transition-colors hover:text-[#7E223B] hover:underline"
              >
                View schemas & cleaning methodology
              </button>
            </div>
          </footer>
        </main>
      </div>

      <SchemaDrawer
        open={schemaOpen}
        onClose={() => setSchemaOpen(false)}
        costSheet={data.costSheet}
        auditSummary={data.auditSummary}
      />

      <MetricDocDrawer
        doc={inspectedDoc}
        onClose={() => setInspectedDoc(null)}
        onOpenTrustCentre={() => setActiveSection('data-trust')}
        onNavigate={(sec) => setActiveSection(sec)}
      />

      <ExecutivePresentationMode
        open={presentationOpen}
        onClose={() => setPresentationOpen(false)}
        data={data}
        onNavigate={(sec) => setActiveSection(sec)}
      />
    </div>
  );
}
