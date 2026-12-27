import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  FlaskConical,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
  X,
} from 'lucide-react';
import { DashboardData, NavSection } from '../types/analytics';
import { DEFAULT_MAX_DATE, LAUNCH_DATE } from '../data/constants';
import {
  computeCityPerformance,
  computeDaypartStats,
  countPostLaunchNights,
  filterDailyStore,
  getNightStoreCountMap,
} from '../data/dailyStoreMetrics';
import {
  computeExperimentSummary,
  filterExperimentCells,
} from '../data/experimentMetrics';
import { formatCount, formatINR, formatINRCompact, formatPct } from '../utils/format';
import { formatPValue } from '../utils/stats';
import { useDialogA11y } from '../hooks/useDialogA11y';

interface ExecutivePresentationModeProps {
  open: boolean;
  onClose: () => void;
  data: DashboardData;
  onNavigate: (section: NavSection) => void;
}

export function ExecutivePresentationMode({
  open,
  onClose,
  data,
  onNavigate,
}: ExecutivePresentationModeProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogA11y(open, dialogRef, onClose, closeRef);

  const metrics = useMemo(() => {
    const postRows = filterDailyStore(data.dailyStore, {
      cities: data.allCities,
      startDate: LAUNCH_DATE,
      endDate: DEFAULT_MAX_DATE,
      datePreset: 'since_launch',
    });
    const nightRows = postRows.filter((r) => r.daypart === 'night');
    const dayRows = postRows.filter((r) => r.daypart === 'day');
    const nights = countPostLaunchNights(LAUNCH_DATE, DEFAULT_MAX_DATE);
    const storeMap = getNightStoreCountMap(data.stores);
    const nightStores = data.allCities.reduce((s, c) => s + (storeMap[c] ?? 0), 0);
    const fixedCost =
      nights * nightStores * data.costSheet.night_store_cost_per_store_per_night_inr;

    const nightStats = computeDaypartStats(nightRows, fixedCost);
    const dayStats = computeDaypartStats(dayRows, 0);
    const cities = computeCityPerformance(
      postRows,
      data.allCities,
      data.stores,
      LAUNCH_DATE,
      DEFAULT_MAX_DATE,
      data.costSheet.night_store_cost_per_store_per_night_inr
    ).sort((a, b) => a.nightTotalCm - b.nightTotalCm);

    const exp = computeExperimentSummary(
      filterExperimentCells(data.experimentSummary.cells, data.allCities, 'all')
    );

    const totalPostOrders = nightStats.orders + dayStats.orders;
    const nightSharePct = totalPostOrders > 0 ? (100 * nightStats.orders) / totalPostOrders : 0;
    const storeNights = nights * nightStores;
    const ordersPerStoreNight = storeNights > 0 ? nightStats.orders / storeNights : 0;
    const bePerStoreNight =
      nightStats.cmBeforeStorePerOrder !== null && nightStats.cmBeforeStorePerOrder > 0
        ? data.costSheet.night_store_cost_per_store_per_night_inr / nightStats.cmBeforeStorePerOrder
        : null;

    return {
      nights,
      nightStores,
      storeNights,
      fixedCost,
      nightStats,
      dayStats,
      nightSharePct,
      ordersPerStoreNight,
      bePerStoreNight,
      cities,
      exp,
    };
  }, [data]);

  // Reset slide on reopen
  useEffect(() => {
    if (open) setSlideIdx(0);
  }, [open]);

  // Keyboard arrow / Space navigation
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setSlideIdx((prev) => Math.min(4, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open]);

  if (!open) return null;

  const totalSlides = 5;
  const goTo = (section: NavSection) => {
    onClose();
    onNavigate(section);
  };

  return (
    <div
      id="executive-presentation-mode"
      role="dialog"
      aria-modal="true"
      aria-label="Executive Presentation Mode — 5 key findings"
      className="fixed inset-0 z-[70] flex flex-col bg-[#1A0D12] text-white print:hidden"
    >
      {/* Subtle atmospheric backdrop matching Zippto burgundy aesthetic */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(65% 55% at 88% 8%, rgba(126, 34, 59, 0.44) 0%, rgba(126, 34, 59, 0) 70%), radial-gradient(50% 50% at 12% 92%, rgba(200, 138, 86, 0.16) 0%, rgba(200, 138, 86, 0) 70%)',
        }}
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 flex h-full w-full flex-col outline-none"
      >
        {/* Top chrome */}
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4 md:px-10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10">
              <Moon className="h-4 w-4 text-[#F6B8C5]" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-[13.5px] font-semibold leading-none text-white">
                Zippto Night Owl · Executive Briefing
              </p>
              <p className="mt-1 text-[11px] text-white/60">
                Finding {slideIdx + 1} of {totalSlides} · Post-launch 28 Sep – 22 Nov 2026 (IST)
              </p>
            </div>
          </div>

          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="btn-press inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/18 bg-white/10 px-3 text-[12px] font-medium text-white hover:bg-white/18"
            aria-label="Exit executive presentation mode"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Exit (Esc)</span>
          </button>
        </header>

        {/* Progress bar */}
        <div className="h-1 w-full bg-white/10">
          <div
            className="h-full bg-[#F6B8C5] transition-all duration-300"
            style={{ width: `${((slideIdx + 1) / totalSlides) * 100}%` }}
          />
        </div>

        {/* Slide Stage */}
        <div className="glass-scrollbar flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-5 py-8 md:px-12 lg:px-20">
          <div key={slideIdx} className="page-enter w-full max-w-5xl">
            {slideIdx === 0 && (
              <div className="space-y-8">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#F6B8C5]">
                    01 · The Bottom Line
                  </p>
                  <h2 className="mt-3 font-display text-[clamp(2rem,4vw,3.1rem)] font-bold leading-[1.08] tracking-[-0.03em] text-white">
                    Midnight grocery orders are currently{' '}
                    <span className="text-[#F6B8C5]">losing money</span> after fixed store cost.
                  </h2>
                  <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-white/74">
                    Across {formatCount(metrics.nightStats.orders)} post-launch night orders ({formatPct(metrics.nightSharePct)} share), positive order-level margin is overwhelmed by fixed dark-store operating overhead.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6 backdrop-blur-sm">
                    <p className="text-[12px] text-white/62">Fully Loaded Night CM / Order</p>
                    <p className="font-display font-mono-num mt-2 text-[34px] font-bold text-[#F6B8C5]">
                      {metrics.nightStats.cmPerOrder !== null
                        ? formatINR(metrics.nightStats.cmPerOrder)
                        : 'N/A'}
                    </p>
                    <p className="mt-1 text-[12px] text-white/62">
                      vs {metrics.dayStats.cmPerOrder !== null ? formatINR(metrics.dayStats.cmPerOrder) : 'N/A'} daytime
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6 backdrop-blur-sm">
                    <p className="text-[12px] text-white/62">Fixed Store Overhead (8 weeks)</p>
                    <p className="font-display font-mono-num mt-2 text-[34px] font-bold text-white">
                      {formatINRCompact(metrics.fixedCost)}
                    </p>
                    <p className="mt-1 text-[12px] text-white/62">
                      {metrics.nightStores} stores × {metrics.nights} nights × ₹2,300
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6 backdrop-blur-sm">
                    <p className="text-[12px] text-white/62">Net Night Profit / Loss</p>
                    <p className="font-display font-mono-num mt-2 text-[34px] font-bold text-[#F6B8C5]">
                      {formatINRCompact(metrics.nightStats.cmAfterStoreCost)}
                    </p>
                    <p className="mt-1 text-[12px] text-white/62">
                      Variable CM: {formatINRCompact(metrics.nightStats.cmBeforeStoreCost)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {slideIdx === 1 && (
              <div className="space-y-8">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#DFB089]">
                    02 · Unit Economics & Break-Even
                  </p>
                  <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,2.85rem)] font-bold leading-[1.1] tracking-[-0.03em] text-white">
                    Lower night baskets and fixed overhead widen the gap to break-even.
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6">
                    <div className="flex items-center gap-2 text-[#DFB089]">
                      <TrendingDown className="h-4 w-4" aria-hidden="true" />
                      <span className="text-[12px] font-semibold uppercase tracking-[0.06em]">
                        Night vs Day Operations
                      </span>
                    </div>
                    <dl className="mt-4 divide-y divide-white/10 text-[14px]">
                      <div className="flex justify-between py-3">
                        <dt className="text-white/68">Average Order Value</dt>
                        <dd className="font-mono-num font-semibold text-white">
                          {metrics.nightStats.aov !== null ? formatINR(metrics.nightStats.aov) : 'N/A'} vs{' '}
                          {metrics.dayStats.aov !== null ? formatINR(metrics.dayStats.aov) : 'N/A'}
                        </dd>
                      </div>
                      <div className="flex justify-between py-3">
                        <dt className="text-white/68">On-Time Delivery Rate</dt>
                        <dd className="font-mono-num font-semibold text-white">
                          {metrics.nightStats.onTimePct !== null ? formatPct(metrics.nightStats.onTimePct) : 'N/A'} (15m) vs{' '}
                          {metrics.dayStats.onTimePct !== null ? formatPct(metrics.dayStats.onTimePct) : 'N/A'} (10m)
                        </dd>
                      </div>
                      <div className="flex justify-between py-3">
                        <dt className="text-white/68">Variable CM / Order</dt>
                        <dd className="font-mono-num font-semibold text-[#A6E0C6]">
                          {metrics.nightStats.cmBeforeStorePerOrder !== null
                            ? formatINR(metrics.nightStats.cmBeforeStorePerOrder)
                            : 'N/A'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.06] p-6">
                    <div>
                      <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#F6B8C5]">
                        Store-Night Break-Even Reality
                      </p>
                      <p className="font-display font-mono-num mt-4 text-[44px] font-bold leading-none text-white">
                        {metrics.ordersPerStoreNight.toFixed(1)}
                        <span className="ml-2 text-[20px] font-normal text-white/55">
                          vs {metrics.bePerStoreNight !== null ? metrics.bePerStoreNight.toFixed(1) : 'N/A'} needed
                        </span>
                      </p>
                      <p className="mt-3 text-[13.5px] leading-relaxed text-white/70">
                        Average night orders per store-night across all {metrics.storeNights} post-launch store-nights ({metrics.nightStores} night-enabled stores from <code>stores.csv</code>).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => goTo('unit-economics')}
                      className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#DFB089] hover:underline"
                    >
                      <span>Inspect full cost bridge</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {slideIdx === 2 && (
              <div className="space-y-8">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#F6B8C5]">
                    03 · City-Level Concentration
                  </p>
                  <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,2.85rem)] font-bold leading-[1.1] tracking-[-0.03em] text-white">
                    Losses are concentrated unevenly across markets.
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {metrics.cities.map((c) => (
                    <div
                      key={c.city}
                      className="rounded-2xl border border-white/12 bg-white/[0.06] p-5"
                    >
                      <div className="flex items-center justify-between text-white/70">
                        <span className="font-display text-[15px] font-semibold text-white">
                          {c.city}
                        </span>
                        <Building2 className="h-4 w-4 text-white/45" aria-hidden="true" />
                      </div>
                      <p
                        className={`font-display font-mono-num mt-3 text-[26px] font-bold ${
                          c.nightTotalCm < 0 ? 'text-[#F6B8C5]' : 'text-[#A6E0C6]'
                        }`}
                      >
                        {formatINRCompact(c.nightTotalCm)}
                      </p>
                      <p className="mt-1 font-mono-num text-[12px] text-white/70">
                        {c.nightCmPerOrder !== null ? `${formatINR(c.nightCmPerOrder)}/order` : 'N/A (0 orders)'}
                      </p>
                      <div className="mt-4 border-t border-white/10 pt-3 text-[11.5px] text-white/62">
                        <p>{formatCount(c.nightOrders)} orders · {c.nightStores} stores</p>
                        <p className="mt-0.5">
                          {c.ordersPerStoreNight.toFixed(1)} vs{' '}
                          {c.breakevenOrdersPerStoreNight !== null
                            ? c.breakevenOrdersPerStoreNight.toFixed(1)
                            : 'N/A'}{' '}
                          break-even/night
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {slideIdx === 3 && (
              <div className="space-y-8">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#A6E0C6]">
                    04 · Free-Delivery Experiment Paradox
                  </p>
                  <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,2.85rem)] font-bold leading-[1.1] tracking-[-0.03em] text-white">
                    Free delivery lifted night orders{' '}
                    <span className="text-[#A6E0C6]">+{formatPct(metrics.exp.liftPct)}</span> — but eroded margin per user.
                  </h2>
                  <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-white/72">
                    Evaluated strictly via intention-to-treat (ITT) Welch–Satterthwaite inference across all {formatCount(metrics.exp.totalUsers)} assigned users, including zero-order users.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6">
                    <div className="flex items-center gap-2 text-[#A6E0C6]">
                      <FlaskConical className="h-4 w-4" aria-hidden="true" />
                      <span className="text-[12px] font-semibold">Night Orders / User</span>
                    </div>
                    <p className="font-display font-mono-num mt-3 text-[28px] font-bold text-[#A6E0C6]">
                      +{metrics.exp.nightOrdersCi.diff.toFixed(3)}
                    </p>
                    <p className="mt-1 text-[12px] text-white/62">
                      95% CI [{metrics.exp.nightOrdersCi.low.toFixed(3)}, {metrics.exp.nightOrdersCi.high.toFixed(3)}] · p={formatPValue(metrics.exp.nightOrdersCi.pValue)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6">
                    <p className="text-[12px] font-semibold text-[#F6B8C5]">Night CM / Assigned User</p>
                    <p className="font-display font-mono-num mt-3 text-[28px] font-bold text-[#F6B8C5]">
                      {metrics.exp.cmNightCi.diff >= 0 ? '+' : ''}
                      {formatINR(metrics.exp.cmNightCi.diff)}
                    </p>
                    <p className="mt-1 text-[12px] text-white/62">
                      95% CI [{formatINR(metrics.exp.cmNightCi.low)}, {formatINR(metrics.exp.cmNightCi.high)}] · p={formatPValue(metrics.exp.cmNightCi.pValue)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6">
                    <p className="text-[12px] font-semibold text-white/80">All-Order CM / Assigned User</p>
                    <p className="font-display font-mono-num mt-3 text-[28px] font-bold text-white">
                      {metrics.exp.marginCi.diff >= 0 ? '+' : ''}
                      {formatINR(metrics.exp.marginCi.diff)}
                    </p>
                    <p className="mt-1 text-[12px] text-white/62">
                      Repeat rate: {formatPct(metrics.exp.overallRepeatRatePct)} · p={formatPValue(metrics.exp.marginCi.pValue)}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {slideIdx === 4 && (
              <div className="space-y-8">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#DFB089]">
                    05 · Next Decisions
                  </p>
                  <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,2.85rem)] font-bold leading-[1.1] tracking-[-0.03em] text-white">
                    Move from reporting into disciplined unit-economics action.
                  </h2>
                  <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-white/74">
                    Higher order volume alone does not turn midnight operations profitable. Evaluate fee reinstatement, rider cost efficiency, and store-footprint focus directly inside the dashboard.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => goTo('decision-lab')}
                    className="btn-press rounded-2xl border border-white/16 bg-white/[0.08] p-5 text-left hover:bg-white/[0.14]"
                  >
                    <SlidersHorizontal className="h-5 w-5 text-[#DFB089]" aria-hidden="true" />
                    <p className="mt-3 font-display text-[15px] font-semibold text-white">
                      Open Decision Lab
                    </p>
                    <p className="mt-1 text-[12.5px] text-white/68">
                      Simulate ₹25 fee, rider payout, packaging, and store count levers safely.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo('experiment')}
                    className="btn-press rounded-2xl border border-white/16 bg-white/[0.08] p-5 text-left hover:bg-white/[0.14]"
                  >
                    <FlaskConical className="h-5 w-5 text-[#A6E0C6]" aria-hidden="true" />
                    <p className="mt-3 font-display text-[15px] font-semibold text-white">
                      Review Experiment Data
                    </p>
                    <p className="mt-1 text-[12.5px] text-white/68">
                      Inspect city-by-city Welch CIs, balance checks, and control-fee scenario.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo('data-trust')}
                    className="btn-press rounded-2xl border border-white/16 bg-white/[0.08] p-5 text-left hover:bg-white/[0.14]"
                  >
                    <ShieldCheck className="h-5 w-5 text-[#F6B8C5]" aria-hidden="true" />
                    <p className="mt-3 font-display text-[15px] font-semibold text-white">
                      Data Trust Centre
                    </p>
                    <p className="mt-1 text-[12.5px] text-white/68">
                      Verify every formula, source field, cleaning rule, and export CFO PDF.
                    </p>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Controls */}
        <footer className="flex items-center justify-between border-t border-white/10 px-5 py-4 md:px-10">
          <button
            type="button"
            disabled={slideIdx === 0}
            onClick={() => setSlideIdx((p) => Math.max(0, p - 1))}
            className="btn-press inline-flex h-10 items-center gap-2 rounded-xl border border-white/18 bg-white/10 px-4 text-[12.5px] font-medium text-white hover:bg-white/18 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <div className="flex items-center gap-2" role="tablist" aria-label="Presentation slides">
            {Array.from({ length: totalSlides }).map((_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={slideIdx === i}
                aria-label={`Go to finding ${i + 1}`}
                onClick={() => setSlideIdx(i)}
                className={`h-2 rounded-full transition-all ${
                  slideIdx === i ? 'w-7 bg-[#F6B8C5]' : 'w-2 bg-white/30 hover:bg-white/55'
                }`}
              />
            ))}
          </div>

          {slideIdx < totalSlides - 1 ? (
            <button
              type="button"
              onClick={() => setSlideIdx((p) => Math.min(totalSlides - 1, p + 1))}
              className="btn-press inline-flex h-10 items-center gap-2 rounded-xl bg-[#FCF8F4] px-4 text-[12.5px] font-semibold text-[#211216] hover:bg-white"
            >
              <span>Next Finding</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="btn-press inline-flex h-10 items-center gap-2 rounded-xl bg-[#F6B8C5] px-4 text-[12.5px] font-semibold text-[#211216] hover:bg-white"
            >
              <span>Finish Briefing</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
