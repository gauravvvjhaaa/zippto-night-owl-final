# Changelog

All notable changes to the **Zippto Night Owl** React analytics dashboard are documented in this file.

## [0.8.0] - 2026-12-25

### Security & Data Privacy — Repository Audit, Release Guard & Pipeline Hardening
- Audited the workspace and confirmed individual-level local files exist in `data/raw/` (`customers.csv`, `experiment_assignment.csv`, `riders.csv`) and `data/archive/` (`experiment_users_*.csv`) — **preserved locally without deletion** — while `public/data/` and `dist/data/` contain only the 8 approved aggregate/reference datasets plus `Zippto_CFO_Report.pdf`.
- Updated `.gitignore` to exclude `data/raw/`, `data/archive/`, and individual-level CSV filenames from future Git commits while explicitly allowing synthetic test fixtures under `tests/fixtures/`.
- Added `scripts/checkPublicRelease.ts` (`npm run check:release`, also executed automatically before `vite build`) that fails if any forbidden filename, unapproved dataset, individual-level CSV header (`customer_id`, `rider_id`, `order_id`, `assigned_at`, `signup_date`, `email`, `phone`, `address`), or Git-tracked private source path appears in the release.
- Hardened `scripts/buildData.ts`:
  - Accepts private source location via `ZIPPTO_RAW_DATA_DIR` (or `--raw-dir=<path>`), removing the silent assumption that `orders.csv` is committed in the public repo.
  - Validates all 6 required input files before starting and fails with a clear actionable error **without modifying existing valid aggregate datasets**.
  - Stages generated outputs in a temporary directory and promotes them only after structural and benchmark assertions pass.
  - Adds `--fixture` mode (refuses to write to `public/data/`) for safe automated testing.
- Added tiny 100% synthetic non-sensitive test fixture (`tests/fixtures/sample_raw/`) covering deduplication, UTC→IST conversion, city alias normalization, `-R` refund linking, and test/cancelled exclusion.
- Corrected statements in `DataTrustCentre.tsx`, `SchemaDrawer.tsx`, `AuditAndAnswers.tsx`, `src/data/constants.ts`, and `README.md` to accurately distinguish the public GitHub repository from the deployed web app, and explicitly noted that `.gitignore` rules or deleting files from the latest commit do **not** erase prior Git history.
- Added `docs/DATA_PIPELINE.md`, updated `.env.example` with `ZIPPTO_RAW_DATA_DIR`, and added `tests/releaseHygieneAndPipeline.test.ts`.

## [0.7.0] - 2026-12-25

### Added — Data Trust & Methodology Centre, Metric Documentation & Executive Presentation Mode
- Added centralized **Metric & Chart Documentation Registry** (`src/data/metricRegistry.ts`, 16 canonical entries) capturing definition, calculation formula, source dataset and fields, date range and IST timezone, numerator and denominator, cleaning/exclusion rules, financial assumptions, and validation status (`Verified`, `Reconciled`, `Derived`, `Scenario Only`).
- Added accessible **Metric Documentation Drawer** (`src/components/MetricDocDrawer.tsx`) with `Escape`-to-close, focus trapping, and focus restoration, wired directly onto KPI cards and chart cards (`KpiCard.tsx`, `ChartCard.tsx`, `ExecutiveOverview.tsx`, `DecisionLab.tsx`) and searchable from the Data Trust Centre.
- Added **Data Trust & Methodology Centre** (`src/pages/DataTrustCentre.tsx`, `NavSection: 'data-trust'`) with:
  - Live data-quality audit overview pulled directly from `audit_summary.json` and canonical `cost_sheet.json` assumptions.
  - Aggregate-only privacy boundary confirming zero raw customer-level/PII records are exposed in `public/` or `dist/`.
  - Searchable, kind-filterable metric dictionary opening the documentation drawer on click.
  - Direct actions: download filtered aggregate CSV, open approved CFO Report PDF, print/save live view as PDF (`@media print` executive stylesheet in `src/index.css`), copy a shareable link, and launch presentation mode.
- Added allow-list validated **Shareable Filter Links** (`src/utils/urlState.ts`) preserving `section`, `cities`, `datePreset`, `startDate`, `endDate`, `daypart`, `experimentGroup`, and `storeId` in URL query parameters with zero PII, hydrating filters cleanly on load.
- Added full-screen **Executive Presentation Mode** (`src/components/ExecutivePresentationMode.tsx`) guiding stakeholders through the 5 most important live findings (bottom line, unit economics & break-even, city concentration, free-delivery experiment paradox with Welch 95% CIs, and strategic next decisions) with keyboard navigation (`ArrowLeft`/`ArrowRight`/`Space`/`Escape`), focus trapping, and `prefers-reduced-motion` support.
- Added `tests/dataTrustAndUrlState.test.ts` validating metric catalog completeness and URL filter round-trip & sanitization.

## [0.6.0] - 2026-12-25

### Added — Interactive Decision Lab & Deterministic Smart Insights Centre
- Added pure deterministic simulation engine (`src/data/decisionLab.ts`) and interactive **Decision Lab** page (`src/pages/DecisionLab.tsx`) anchored to the active filtered night-window (00:00–04:00 IST) baseline without modifying any verified dashboard metric:
  - Sliders and synced numeric inputs for standard night delivery fee (₹/order), free-delivery adoption share (%), extra promo/subsidy per order (₹), rider cost delta (₹/order), packaging cost per order (₹), night order volume change (%), operating night-enabled stores, and operating nights.
  - Instant recalculation of variable contribution (total & /order), fixed night store cost (`stores × nights × ₹2,300`), fully loaded night contribution, net CM/order (`N/A` at zero orders), and break-even order volume (`N/A` when variable CM/order ≤ 0).
  - Side-by-side **Actual Baseline vs Hypothetical Scenario vs Difference** table, charcoal verdict card, grouped bar comparison chart, volume sensitivity curve (`−60%` to `+150%` with ₹0 break-even marker), quick hypothetical presets, and live substituted **Assumptions & Calculation Formulas** panel.
  - Every simulated value is explicitly labeled as a hypothetical scenario, not an actual result or forecast.
- Added pure deterministic insight engine (`src/data/smartInsights.ts`) and **Smart Insights Centre** page (`src/pages/SmartInsights.tsx`) computed strictly from active dashboard filters (zero AI calls, zero invented causal claims):
  - Generates 6 evidence-backed insights: biggest city-level profitability problem, most important positive performance, night vs day economics, volume vs contribution deterioration, ITT Welch experiment lift vs margin trade-off, and break-even opportunities.
  - Every insight displays its relevant number, comparison, date range, source metric, and source dataset, and is clickable to navigate directly to the corresponding dashboard section.
  - Includes functional category filter tabs and honest edge-case handling for pre-launch, day-only, single-city, and single-arm filters.
- Wired `Decision Lab` and `Smart Insights` into `Sidebar.tsx`, `TopBar.tsx`, and `App.tsx`, including CSV export for both sections.
- Added `tests/decisionLabAndInsights.test.ts` covering baseline zero-delta fidelity, fee/adoption/cost/store/subsidy math, zero-order and non-positive margin handling, sensitivity curves, and all 6 deterministic insights across default and edge-case filters.

## [0.5.0] - 2026-12-25

### Added — Interactive BI Filters, Cross-Highlighting & Granular Drill-Down
- Extended `DashboardFilters` (`src/types/analytics.ts`) with global synchronized `daypart`, `experimentGroup`, and `storeId` fields (kept optional for backwards compatibility) plus `StoreDailyRow` for daily store drill-down.
- Upgraded `TopBar.tsx` and `App.tsx` with global **Daypart** (`All hours` / `Night 00–04` / `Day 04–00`) and **Experiment Group** (`All arms` / `Control ₹25` / `Free delivery`) controls, dismissible **active-filter chips**, a clickable **drill-down breadcrumb** (`All Cities → City → Store → Date → Hourly IST`), a one-click **Reset All** button, and filter preservation across all 7 sections.
- Added honest **data-grain disclosure notices** when a global filter cannot split the current dataset (`hourly_city.csv` has no `store_id` or `experiment_group`; `experiment_summary.json` is full 8-week post-launch city × arm only; single-arm views exclude store-level `₹2,300/store-night` fixed overhead).
- Added **click-to-filter & cross-highlighting**:
  - `ExecutiveOverview.tsx`: click **Order Mix** donut slices/legend rows to filter daypart, click **Weekly Volume** bars to zoom into that 7-day Monday–Sunday IST week, and click **Daily Night CM** points to drill into `Hourly Economics` for that date.
  - `CityPerformance.tsx`: hover/focus cross-highlights cities simultaneously across **Night Margin**, **Orders vs Break-even**, **Net GMV**, and the store table; click city bars to isolate a city; click any store row to open the **Store Daily Detail** panel (`computeStoreDailySeries`, preserving zero-order post-launch nights with full `₹2,300` fixed loss and `N/A` CM/order) with **View hours →** drill-down to `Hourly Economics`.
  - `HourlyEconomics.tsx`: click any hour bar or table row to cross-highlight and open the **Hour Detail Inspector** with keyboard-accessible **Prev / Next / Clear** buttons; displays a city-level context banner when drilled from a store or experiment arm.
  - `UnitEconomics.tsx`, `CustomerBehaviour.tsx`, `ExperimentAnalysis.tsx`: clickable legend buttons, city rows, and experiment-arm bars synced to global filters; honest single-arm Welch–Satterthwaite banner with **Show both arms**.
- Upgraded `ChartTooltip.tsx` with optional `definition` and `hint` fields and added metric definitions and interaction hints across all dashboard tooltips.
- Added `tests/interactiveFilters.test.ts` verifying `daypart`, `experimentGroup`, and `storeId` filtering, zero-order store daily preservation, hourly city grain isolation, and experiment cell separation.

## [0.4.3] - 2026-12-25

### Added — Accessibility, Focus Trapping & QA Suite
- Added `src/hooks/useDialogA11y.ts` providing `Escape`-to-close, `Tab`/`Shift+Tab` focus trapping, initial focus, focus restoration, and body scroll locking for both the mobile navigation drawer (`Sidebar.tsx`) and `SchemaDrawer.tsx`.
- Added skip-to-content link, `aria-live` filter/view status announcements, `aria-expanded`/`aria-controls` on the mobile menu button, `aria-pressed` states on city/date/refund toggles, and visible keyboard focus on date inputs.
- Added accessible region labels and screen-reader `<figcaption className="sr-only">` summaries on charts across all analytics views via `ChartCard.tsx`.
- Added `tests/qaVerification.test.ts` verifying all 12 answers (Q1–Q12), every city filter, date presets, custom dates, zero-order states, export row shapes, and `dist/` asset hygiene.
- Added `README.md` with installation, data pipeline, testing, build, deployment, and accessibility documentation.

### Improved — Responsive QA, Loading Skeletons & Retry UX
- Fixed `360px` horizontal overflow in `TopBar.tsx` (wrapping date preset pills and custom date inputs), `UnitEconomics.tsx` (wrapping refund toggle), `SchemaDrawer.tsx`, and `AuditAndAnswers.tsx` (stacking long file-path/metric rows vertically below `640px`).
- Fixed `1024px` squeeze in `HourlyEconomics.tsx` fixed-cost reconciliation strip (`xl:flex-row` / `xl:min-w-[480px]`), added `min-w-0` grid guards on `ChartCard.tsx`, increased top margin on annotated charts, and added `minTickGap` on weekly/24-hour X-axes.
- Replaced the minimal loading bar in `App.tsx` with a full glassmorphism loading skeleton (reduced-motion safe) and added unmount-safe, cache-bypassing retry behavior (`loadDashboardData({ force: true })`) with attempt feedback and JSON schema checks in `dataLoader.ts`.

## [0.4.2] - 2026-12-25

### Added — Refined Motion System & Reduced-Motion Support
- Added `src/hooks/useReducedMotion.ts` subscribing to `window.matchMedia('(prefers-reduced-motion: reduce)')` so Recharts animations disable cleanly alongside CSS rules.
- Added compositor-only motion tokens and utilities in `src/index.css` (`--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)`, `150ms–280ms` transitions, `.page-enter`, `.kpi-reveal`, `.kpi-stagger-0`–`4` capped at `140ms`, `.btn-press`, `.filter-settle`, `.drawer-enter-left`/`right`, `.backdrop-enter`, subtle hover lift) with a strict `@media (prefers-reduced-motion: reduce)` override.
- Added page transitions in `src/App.tsx` with a non-remounting `.filter-settle` transition when city or date filters change (keeping KPIs and charts immediately legible without flickering), staggered KPI reveals across all 7 views (`ExecutiveOverview`, `UnitEconomics`, `HourlyEconomics`, `CityPerformance`, `CustomerBehaviour`, `ExperimentAnalysis`, and `AuditAndAnswers`), subtle hover lift on the hero card, and tactile `.btn-press` feedback on `Sidebar`, `TopBar`, `ExecutiveOverview`, and `SchemaDrawer`.

### Improved — Chart Annotations, Tooltips, Axes & Empty States
- Enabled consistent `ease-out` Recharts entrance animations (`420ms–480ms`) gated by `isAnimationActive={!reducedMotion}` across every dashboard chart.
- Added **28 Sep launch-date `ReferenceLine` annotation** on the weekly volume trend, **Night ends · 04:00 IST** markers on hourly payout/economics charts, and labeled **Break-even (₹0)** dashed reference lines on daily night CM, city night margin, and control-fee scenario charts.
- Upgraded `ChartTooltip.tsx` with `labelFormatter`, `footerFormatter`, null-safe rendering, and contextual metric details (order counts, break-even gaps, retained/cohort user ratios, and scenario deltas), plus `allowDecimals={false}` on integer count axes, clean `k` formatting for weekly volumes, and typographic `−₹` negative rupee Y-axis ticks.
- Upgraded `ChartCard.tsx` empty states with framed icons, clear titles, and working **Reset filters** actions wired to `handleResetFilters()` in `src/App.tsx` (including refund sensitivity). No calculations or data definitions were changed.

## [0.4.1] - 2026-12-24

### Changed — Visual Restyle & Hierarchy Polish (Zero Calculation Changes)
- Refined the warm ivory, sandstone, and muted-rose backdrop, deep burgundy sidebar, frosted-glass panel blur/rim highlights, charcoal hero card depth, headline `text-wrap: balance`, and keyboard `focus-visible` outlines in `src/index.css`.
- Elevated the **night profitability result** in `src/pages/ExecutiveOverview.tsx` into a prominent left-side charcoal hero panel featuring the headline per-order CM, total net profit/loss, inline hairline margin bridge (`variable CM` − `fixed store overhead`), and quick navigation links, paired with a balanced `2×2` frosted KPI grid and hairline-divided operational comparison bar.
- Replaced the duplicate executive takeaway text block with a crisp **Night vs Day snapshot** table beside the daily profitability trend chart.
- Flattened nested bordered sub-cards into clean hairline-divided layouts across `Sidebar.tsx`, `HourlyEconomics.tsx`, `ExperimentAnalysis.tsx`, and `SchemaDrawer.tsx`.
- Polished `KpiCard.tsx`, `ChartCard.tsx`, `ChartTooltip.tsx`, `TopBar.tsx`, and `AuditAndAnswers.tsx` for consistent height alignment (`h-full`, `items-stretch`), tabular numerals, contrast, and responsive spacing. No calculations or data definitions were changed.

## [0.4.0] - 2026-12-24

### Added — Hourly Economics (Actual IST Aggregates)
- Added `src/data/hourlyMetrics.ts` and `src/pages/HourlyEconomics.tsx` powered by actual `date × city × hour` aggregates (`public/data/hourly_city.csv`, 8,959 rows).
- Added 24-hour IST KPI cards, composed volume + variable CM/order chart, total variable CM chart, on-time delivery % chart, and complete 24-hour table (orders, AOV, net revenue, rider cost, packaging, variable CM, variable CM/order, on-time %, refund %).
- Kept **00:00–04:00 fixed store overhead (`₹2,300 × night stores × nights`) strictly separate** from hourly variable contribution in both the reconciliation strip and table so fixed costs are never artificially allocated across individual hours.

### Added — Complete 12-Question Table, Expanded Audit & CFO Report Link
- Added `src/pages/AuditAndAnswers.tsx` with a live-computed **Q1–Q12 verified answer table** (definitions, source datasets, and calculation/pipeline references).
- Expanded the data-quality audit panel with all pipeline cleaning totals from `audit_summary.json` (duplicates removed, test/cancelled exclusions, UTC-to-IST conversions, city alias repairs, linked/unlinked `-R` refunds, runtime artifact counts, cost sheet checks, and average delivery time vs. SLA).
- Copied the approved CFO report to `public/reports/Zippto_CFO_Report.pdf` and linked it from both the sidebar and the Audit & 12 Answers page.
- Updated CSV export in `src/App.tsx` to support exporting the Hourly Economics table and the Q1–Q12 verified answer table.

### Tests
- Updated `tests/benchmarks.test.ts` to verify `public/reports/Zippto_CFO_Report.pdf` while keeping raw/PII CSVs strictly barred, and added hourly economics regression tests reconciling `316,981` 16-week orders, `29,343` post-launch night orders across hours `00–03`, and exact separation of `₹48.71` variable CM/order vs. `₹20,60,800` fixed overhead (`−₹21.52` net CM/order).

## [0.3.0] - 2026-12-24

### Added — Reproducible Offline Data-Build Pipeline
- Created `scripts/buildData.ts` (`npm run build:data`) reading raw source files from `data/raw/` and writing only compact derived runtime artifacts to `public/data/`.
- Preserved all verified cleaning rules: UTC-to-IST conversion (`+05:30` for `Z` timestamps), city alias normalization (`Bangalore`/`BLR`/`bengaluru `, `Bombay`/`mumbai`, `Gurgaon`/`gurugram`, `Hyd`/`hyderabad `), `order_id` deduplication, `-R` refund linking (`10,005` linked, `0` unlinked), test/cancelled order exclusion, `22%` gross margin + delivery fee net revenue formula, hourly rider costs, and `₹7` packaging.
- Built automated reconciliation assertions directly into `scripts/buildData.ts` so the build fails if any generated aggregate drifts from the verified benchmarks.
- Generated:
  - `public/data/daily_store.csv` (8,064 rows, 623 KB)
  - `public/data/hourly_city.csv` (8,959 rows, 514 KB)
  - `public/data/experiment_summary.json` (8 city × treatment sufficient-statistic cells, 5.7 KB — replaces the 1.5 MB / 42,000-row user-level CSV)
  - `public/data/weekly_retention.json` (all-city and per-city cohort retention, 4.2 KB)
  - `public/data/audit_summary.json` (pipeline cleaning totals, 626 B)
  - `public/data/stores.csv`, `public/data/cost_rider_by_hour.csv`, `public/data/cost_sheet.json`

### Security & Bundle Hygiene
- Moved raw source files (`orders.csv`, `customers.csv`, `experiment_assignment.csv`, `riders.csv`, `stores.csv`, `cost_rider_by_hour.csv`, `cost_sheet.json`) to `data/raw/` and archived non-runtime docs/samples/scripts/images to `data/archive/`.
- Reduced `public/` from **~42.3 MB** down to **1.2 MB** so Vite never serves raw or user-level source files.
- Hardened `src/data/dataLoader.ts` with required-header, enum, and strict numeric validation (no silent coercion to zero).

### Changed
- Updated `src/data/experimentMetrics.ts` to compute exact means, Bessel-corrected sample variances, Welch–Satterthwaite 95% CIs, two-sided p-values, SMD, chi-square balance checks, repeat rates, and frequency buckets strictly from the 5.7 KB sufficient-statistic aggregates.
- Made weekly cohort retention filter-aware by city in `CustomerBehaviour.tsx`.
- Replaced hardcoded `VERIFIED_RAW_AUDIT` and `VERIFIED_WEEKLY_RETENTION` constants with pipeline-generated `audit_summary.json` and `weekly_retention.json`.
- Updated `tests/benchmarks.test.ts` to assert zero raw/PII files exist inside `public/`.

## [0.2.0] - 2026-12-24

### Fixed — Zero-Order Night Handling & Dynamic Store Counts
- Updated `computeDaypartStats()` so zero-order post-launch ranges preserve full fixed store overhead (`₹2,300 × applicable night-enabled stores × nights`) and total loss (`−fixedStoreCost`) instead of returning `null`.
- All per-order and rate denominators (`cmPerOrder`, `cmBeforeStorePerOrder`, `storeCostPerOrder`, `aov`, `onTimePct`, `refundRatePct`) now return `null` when their denominator is zero and render explicitly as **N/A** in `ExecutiveOverview`, `UnitEconomics`, and `CityPerformance`.
- Updated `computeStoreNightPerformance()` to seed the table from all night-enabled stores in `stores.csv` matching the active city filter, so zero-order stores appear with `0` orders, full fixed cost, negative total CM, and `N/A` for per-order metrics.
- Removed all hardcoded `|| 4` and `* 4` store-count assumptions across `dailyStoreMetrics.ts`, `experimentMetrics.ts`, and `ExecutiveOverview.tsx`; counts are derived strictly from `stores.csv`.

### Upgraded — Exact Welch–Satterthwaite Experiment Analysis
- Added zero-dependency exact statistical helpers in `src/utils/stats.ts` (Lanczos log-gamma, regularized incomplete beta, Student's t two-sided p-value, bisection t critical quantile, regularized upper incomplete gamma, and chi-square p-value).
- Replaced normal `1.96 × SE` approximation with exact Welch–Satterthwaite degrees of freedom, 95% confidence intervals, and two-sided p-values across all intention-to-treat (ITT) comparisons (including zero-order assigned users).
- Updated `ExperimentAnalysis` to surface all three primary ITT outcomes side by side:
  1. **Night orders per assigned user** (`+0.09658`, 95% CI `+0.06696` to `+0.12619`, `p ≈ 1.66e-10`)
  2. **All-order contribution per assigned user** (`−₹7.47`, 95% CI `−₹13.77` to `−₹1.16`, `p ≈ 0.0204`)
  3. **Night contribution per assigned user** (`−₹12.48`, 95% CI `−₹14.16` to `−₹10.80`, `p ≈ 5.50e-48`)
- Added pre-period balance check (`3.4141` vs `3.4076` pre-orders/user, SMD `−0.0022`, `p ≈ 0.826`) and city treatment allocation table with Pearson chi-square test (`df = 3`, `p ≈ 0.492`).
- Guarded significance labeling strictly to `p < 0.05` and framed volume vs. margin clearly so higher order volume is not conflated with profitability.

### Added — Regression Tests
- Added `tests/zeroOrderAndExperiment.test.ts` covering zero-order night losses, zero-order store table completeness, dynamic non-4-store fixture, individual city post-launch checks, exact Welch–Satterthwaite CIs/p-values, pre-period balance, chi-square allocation balance, and non-significance guarding.

## [0.1.1] - 2026-12-24

### Added
- Automated regression test suite in `tests/benchmarks.test.ts` using Node's built-in `node:test` runner via `tsx --test`.
- `npm test` script in `package.json` (`tsx --test tests/*.test.ts`).
- Initial `docs/CHANGELOG.md` baseline record covering all verified default metrics (`316,981` delivered orders, `16.89%` night share, `₹475.08 / ₹575.30` AOV, `80.31% / 66.58%` on-time, `−₹21.52 / ₹97.17` CM/order, `85.72%` repeat rate, and `+14.85%` experiment lift).

## [0.1.0] - 2026-12-24

### Added
- Initial **Zippto Night Owl** React + TypeScript + Tailwind CSS + Recharts + PapaParse glassmorphism dashboard.
- Five analytics views with strict grain separation between `daily_store` and `experiment_users`: Executive Overview, Unit Economics, City Performance, Customer Behaviour, and Experiment Analysis.
