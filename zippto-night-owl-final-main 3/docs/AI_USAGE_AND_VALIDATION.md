# AI Usage and Validation

This document explains where AI assisted in building and auditing **Zippto Night Owl**, how code and calculations were verified, which decisions require human review, and which limitations remain.

## 1. Runtime AI Capabilities

- **None.** Zippto Night Owl is a static client-side business intelligence dashboard (`dist/`).
- It contains **no** chatbot, **no** "Ask the Data" LLM endpoint, **no** runtime Gemini API calls, **no** Express backend, and **no** API key requirement.
- Unused `@google/genai`, `express`, `dotenv`, `@types/express` dependencies, `GEMINI_API_KEY` / `APP_URL` instructions in `.env.example`, and the `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` declaration in `metadata.json` were removed.

## 2. Where AI Assisted Development

During offline build and audit iterations, AI coding assistance was used for:
- **Application engineering**: React 19 / TypeScript components, synchronized global filters, accessible drawers/focus trapping, responsive layouts, CSV export metadata headers, and reduced-motion animations.
- **Analytical & statistical implementation**: PapaParse offline pipeline (`scripts/buildData.ts`), full-precision `sum`/`sumSq` accumulation, strict data validation (`src/data/dataLoader.ts`), zero-order and single-store fixed-cost accounting, exact Welch–Satterthwaite *t*-tests and chi-square helpers (`src/utils/stats.ts`), Holm–Bonferroni multiple-testing adjustment, Decision Lab scenario calculator (including single-arm fixed-cost exclusion and unclamped subsidy math), deterministic Smart Insights engine, hourly coverage manifest, and weekly novelty comparison.
- **SQL, CFO PDF & documentation**: Documented DuckDB queries in `sql/` (`01_clean.sql`, `02_questions.sql`, `03_memo_numbers.sql`), pure-Python PDF generator (`scripts/generateCfoPdf.py`), strengthened release hygiene checks (`scripts/checkPublicRelease.ts`), automated tests under `tests/`, and technical documentation (`README.md`, `docs/DATA_PIPELINE.md`, `sql/README.md`).

All runtime dashboard calculations, insights, scenarios, and statistical tests execute deterministically in TypeScript from approved aggregate files — zero generative AI runs at runtime.

## 3. How Code and Analysis Were Checked

| Check | What It Verified | Boundary / Notes |
| --- | --- | --- |
| **Automated tests (`bun run test`)** | Reconciled Q1–Q12 benchmarks, store-selection fixed-cost accounting, zero-order store-nights, global filter locks & CSV metadata, 24-hour `reported` / `confirmed_zero` / `unavailable` coverage, Holm–Bonferroni adjustment, weekly novelty decay, Decision Lab single-arm & negative net-revenue subsidy cases, strict `dataLoader` validation, fixture pipeline (`tests/fixtures/sample_raw/`), PDF validity, and strengthened release hygiene checks. | Runs against approved `public/data/` aggregates and synthetic `SYN-` fixture records. |
| **Type safety (`bun run lint`)** | Strict TypeScript compilation (`tsc --noEmit`). | Catches type mismatches, unused/broken imports, and schema drift. |
| **Production build & privacy gate (`bun run build`)** | Runs `scripts/checkPublicRelease.ts` **before and after** `vite build`, enforcing allow-lists in `public/` and `dist/`, zero forbidden filenames/`.env`, quote-stripped PII CSV header scanning, and `.zip` entry inspection. | Git index check runs automatically whenever `.git` is present. |
| **SQL cross-check (SQLite 3.40.1)** | Executed aggregate-equivalent queries for Q1–Q9, Q12, M1, M2, M3, M5, and M6 against `public/data/`, plus raw-schema cleaning rules (`01_clean.sql`) against `tests/fixtures/sample_raw/`. | DuckDB CLI and production `data/raw/orders.csv` are not present in this workspace (see Limitations). |

## 4. Human-Reviewed Decisions & Sign-Off Required

- **Core business definitions**: Night window (`00:00–04:00 IST`, `04:00` excluded), post-launch start (`2026-09-28 IST`), fixed store-night cost (`₹2,300` per night-enabled store-night including zero-order nights), and treatment of refunds (separate sensitivity vs base contribution margin).
- **Experiment outcome hierarchy**: Confirming **night orders per assigned user** as the single primary demand outcome and financial margin outcomes (**night CM/user**, **all-order CM/user**) as secondary variable-contribution outcomes (pre-fixed-overhead) with Holm–Bonferroni adjustment (*m* = 2 overall; *m* = `2 × cities` in exploratory city subgroup tables).
- **Novelty & retention interpretation**: Interpreting the decay in weekly night-order lift (`+36.57%` Wk 9 → `−0.03%` Wk 16) as consistent with novelty, and separating `85.72%` ever-repeat share from weekly cohort retention (`W0 100% → W4 31.47%`).
- **Pilot decision**: Evaluating Gurugram/Hyderabad consolidation and pricing tiers as operational pilot hypotheses rather than automatic shutdowns.
- **Git history & privacy**: Confirming prior Git commits do not retain private raw files (`data/raw/`, `data/archive/`). Adding `.gitignore` only protects future commits.
- **Live public URL QA**: Testing the deployed URL in a signed-out browser across `360px`, `768px`, `1024px`, and `1440px` viewports.

## 5. Remaining Limitations

1. **Private `orders.csv` absent in this workspace**: Authorized `customers.csv`, `experiment_assignment.csv`, `riders.csv`, `stores.csv`, `cost_rider_by_hour.csv`, and `cost_sheet.json` exist locally in gitignored `data/raw/`, while `orders.csv` is absent. Raw-data rebuilds (`bun run build:data`) and re-execution of **Q10** (`3,702` duplicates) and **Q11** (`102,224` raw UTC rows) require supplying `orders.csv` locally via `data/raw/` or `ZIPPTO_RAW_DATA_DIR`.
2. **DuckDB CLI unavailable here**: `sql/01_clean.sql`, `sql/02_questions.sql`, and `sql/03_memo_numbers.sql` were validated via SQLite equivalents on authorized aggregates and the synthetic fixture, not executed end-to-end in DuckDB on full raw `orders.csv`.
3. **No weekly user-level variance in public aggregates**: Weekly novelty comparisons pair weekly `daily_store.csv` night aggregates with fixed assigned-user denominators from `experiment_summary.json`. Weekly Welch CIs and *p*-values are omitted rather than approximated.
4. **Missing source hours in `hourly_city.csv`**: Hours `04:00` and `05:00` IST have zero source rows across all 448 city-dates (and `06:00` is missing on 1 post-launch city-date). These render as **Unavailable**, not confirmed zeros.
5. **Cross-dataset rounding delta**: `hourly_city.csv` and `daily_store.csv` agree exactly on `316,981` orders and differ by `−₹0.47` on `net_revenue` (independent 2-decimal rounding; validated within `₹1.00` tolerance).
6. **Workspace tooling boundaries**: `.git` history and headless Chromium/Playwright screenshot verification are not available in this workspace environment.
