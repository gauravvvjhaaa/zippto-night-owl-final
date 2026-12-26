import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Info,
  Scale,
  SlidersHorizontal,
  TrendingDown,
} from 'lucide-react';
import {
  CostSheet,
  DailyStoreRow,
  DashboardFilters,
  ExperimentSummaryCell,
  HourlyCityRow,
  InsightCategory,
  InsightTone,
  NavSection,
  StoreDimension,
} from '../types/analytics';
import { generateSmartInsights } from '../data/smartInsights';
import { formatDateRange } from '../utils/format';

interface SmartInsightsProps {
  filteredDailyRows: DailyStoreRow[];
  filteredHourlyRows: HourlyCityRow[];
  filteredExperimentCells: ExperimentSummaryCell[];
  filters: DashboardFilters;
  stores: StoreDimension[];
  costSheet: CostSheet;
  onNavigate: (section: NavSection) => void;
}

type TabFilter = 'all' | InsightCategory;

const TABS: Array<{ id: TabFilter; label: string }> = [
  { id: 'all', label: 'All Insights' },
  { id: 'city_problem', label: 'Risk' },
  { id: 'positive_performance', label: 'Positive' },
  { id: 'night_vs_day', label: 'Night vs Day' },
  { id: 'volume_vs_margin', label: 'Volume vs Margin' },
  { id: 'experiment_tradeoff', label: 'Experiment' },
  { id: 'breakeven_opportunity', label: 'Break-even' },
];

const TONE_STYLE: Record<
  InsightTone,
  {
    badge: string;
    metric: string;
    borderHover: string;
    iconBg: string;
    Icon: typeof AlertTriangle;
  }
> = {
  negative: {
    badge: 'bg-[#7E223B]/10 text-[#7E223B]',
    metric: 'text-[#7E223B]',
    borderHover: 'hover:border-[#7E223B]/35',
    iconBg: 'bg-[#7E223B]/10 text-[#7E223B]',
    Icon: TrendingDown,
  },
  warning: {
    badge: 'bg-[#B45309]/12 text-[#92400E]',
    metric: 'text-[#92400E]',
    borderHover: 'hover:border-[#B45309]/35',
    iconBg: 'bg-[#B45309]/12 text-[#92400E]',
    Icon: AlertTriangle,
  },
  positive: {
    badge: 'bg-[#245C42]/12 text-[#245C42]',
    metric: 'text-[#245C42]',
    borderHover: 'hover:border-[#245C42]/35',
    iconBg: 'bg-[#245C42]/12 text-[#245C42]',
    Icon: CheckCircle2,
  },
  info: {
    badge: 'bg-[#44222A]/8 text-[#584045]',
    metric: 'text-[#241418]',
    borderHover: 'hover:border-[#44222A]/28',
    iconBg: 'bg-[#44222A]/8 text-[#584045]',
    Icon: Info,
  },
};

function getCategoryIcon(category: InsightCategory, tone: InsightTone) {
  if (category === 'experiment_tradeoff') return FlaskConical;
  if (category === 'breakeven_opportunity') return SlidersHorizontal;
  if (category === 'night_vs_day') return Scale;
  return TONE_STYLE[tone].Icon;
}

export function SmartInsights({
  filteredDailyRows,
  filteredHourlyRows,
  filteredExperimentCells,
  filters,
  stores,
  costSheet,
  onNavigate,
}: SmartInsightsProps) {
  const [activeTab, setActiveTab] = useState<TabFilter>('all');

  const insights = useMemo(
    () =>
      generateSmartInsights({
        filteredDailyRows,
        filteredHourlyRows,
        filteredExperimentCells,
        filters,
        stores,
        costSheet,
      }),
    [
      filteredDailyRows,
      filteredHourlyRows,
      filteredExperimentCells,
      filters,
      stores,
      costSheet,
    ]
  );

  const visibleInsights = useMemo(
    () =>
      activeTab === 'all'
        ? insights
        : insights.filter((item) => item.category === activeTab),
    [insights, activeTab]
  );

  const activeCitiesLabel =
    filters.cities.length === 4 ? 'All 4 cities' : filters.cities.join(', ');

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Deterministic Engine Context Header */}
      <section
        aria-label="Insight engine scope and methodology"
        className="glass-panel flex flex-col gap-3 rounded-[22px] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      >
        <div>
          <p className="font-display text-[14px] font-semibold text-[#211216]">
            Deterministic Smart Insights · Evidence-Backed Only
          </p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-[#634A4F]">
            Computed directly from active filters ({activeCitiesLabel} ·{' '}
            {formatDateRange(filters.startDate, filters.endDate)} ·{' '}
            {filters.daypart ?? 'all'} hours · {filters.experimentGroup ?? 'all'} arm). No AI-generated statistics or unsupported causal claims.
          </p>
        </div>
        <div className="shrink-0 font-mono-num text-[12px] font-semibold text-[#7E223B]">
          {visibleInsights.length} of {insights.length} insights
        </div>
      </section>

      {/* Category Filter Tabs */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Filter insights by category"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`btn-press rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                active
                  ? 'border-[#21181B] bg-[#21181B] text-white shadow-sm'
                  : 'border-[#44222A]/12 bg-white/62 text-[#4A3438] hover:bg-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Responsive Grid of Clickable Evidence-Backed Insight Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5">
        {visibleInsights.map((item) => {
          const style = TONE_STYLE[item.tone];
          const Icon = getCategoryIcon(item.category, item.tone);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.targetSection)}
              className={`glass-panel glass-card-interactive group flex h-full w-full flex-col justify-between rounded-[24px] border border-white/70 p-5 text-left transition-all md:p-6 ${style.borderHover}`}
            >
              <div className="w-full">
                {/* Top Meta Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.iconBg}`}
                    >
                      <Icon className="h-[17px] w-[17px]" aria-hidden="true" />
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}
                    >
                      {item.categoryLabel}
                    </span>
                  </div>
                  <span className="font-mono-num shrink-0 text-[11px] text-[#755C61]">
                    {item.dateRange}
                  </span>
                </div>

                {/* Title & Headline Metric */}
                <h2 className="mt-4 font-display text-[16px] font-semibold leading-snug text-[#211216]">
                  {item.title}
                </h2>
                <p
                  className={`font-display font-mono-num mt-2 text-[clamp(1.5rem,2.2vw,1.9rem)] font-bold leading-none ${style.metric}`}
                >
                  {item.headlineMetric}
                </p>
                <p className="mt-2 text-[12.5px] font-medium text-[#4A3438]">
                  {item.comparison}
                </p>
                <p className="mt-2.5 text-[12.5px] leading-relaxed text-[#634A4F]">
                  {item.summary}
                </p>
              </div>

              {/* Source & Click-through Footer */}
              <div className="mt-5 flex w-full flex-col gap-2 border-t border-[#44222A]/10 pt-3.5 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0 text-[11px] leading-snug text-[#755C61]">
                  <p>
                    <span className="font-semibold text-[#584045]">Metric:</span>{' '}
                    {item.sourceMetric}
                  </p>
                  <p className="mt-0.5 truncate">
                    <span className="font-semibold text-[#584045]">Source:</span>{' '}
                    {item.sourceDataset}
                  </p>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-[#7E223B] transition-transform group-hover:translate-x-0.5">
                  <span>{item.targetLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
