# Zippto Night Owl — SQL Queries (`sql/`)

Executable, documented **DuckDB SQL** covering the cleaning pipeline, all 12 challenge questions, and supporting CFO memo numbers.

## Files

| File | Purpose |
| --- | --- |
| `01_clean.sql` | Loads raw CSV/JSON from `./data/raw`, normalizes city aliases, converts UTC (`Z`) timestamps to IST (`+05:30`), deduplicates by `order_id`, records raw audit counters (`raw_cleaning_audit`), links `-R` refunds, computes variable unit economics, and builds the post-launch `night_store_nights` spine (including zero-order store-nights). |
| `02_questions.sql` | All 12 challenge questions verbatim from `data/archive/questions_18212757.md` with tables/fields, cleaning rules, full calculation, expected result, date range, and SQL-vs-app distinction. |
| `03_memo_numbers.sql` | CFO memo queries: experiment group stats & variances, control-only hypothetical scenario (₹25 night fee), 16-week order trend, weekly cohort retention (Weeks 0–4), refund sensitivity (22% vs 100%), and explicit 24-hour IST variable contribution profile. |

## SQL-Derived vs. Application-Only Calculations

| Metric / Feature | Where Calculated |
| --- | --- |
| Q1–Q12 headline answers, weekly orders, cohort retention, refund sensitivity, control-only scenario, hourly variable CM | **SQL-derived** (`sql/01_clean.sql`, `02_questions.sql`, `03_memo_numbers.sql`) |
| Exact Welch–Satterthwaite degrees of freedom, Student's *t* critical value, and two-sided *p*-values | **Application-only** (`src/utils/stats.ts`, `src/data/experimentMetrics.ts`) |
| City-level treatment allocation chi-square *p*-value | **Application-only** (`src/utils/stats.ts`, `src/data/experimentMetrics.ts`) |
| Interactive Decision Lab sliders (fee, rider, packaging, volume, stores, nights, subsidy) | **Application-only** (`src/pages/DecisionLab.tsx`) |
| Deterministic Smart Insights ranking & drill-down links | **Application-only** (`src/data/smartInsights.ts`) |
| 24-hour `Unavailable` state for hours missing source rows (`04:00`, `05:00`) & CSV applied-filter metadata | **Application-only** (`src/data/hourlyMetrics.ts`, `src/utils/format.ts`, `src/data/filterCapabilities.ts`) |

## Execution Boundary & Honest Test Status

- **Missing required raw file in this workspace**: Authorized `customers.csv`, `experiment_assignment.csv`, `riders.csv`, `stores.csv`, `cost_rider_by_hour.csv`, and `cost_sheet.json` exist locally inside gitignored `data/raw/`, while `orders.csv` is intentionally absent from this workspace. All raw/private files remain excluded from the public repo and production build.
- **DuckDB CLI**: Not installed in this workspace, so `01_clean.sql`–`03_memo_numbers.sql` were **not** executed end-to-end under DuckDB against production `data/raw/orders.csv`.
- **What WAS executed & verified in this workspace (SQLite 3.40.1)**:
  - Aggregate-equivalent SQL for **Q1–Q9, Q12, M1, M2, M3, and M5** against the authorized `public/data/` files — all reconciled to `data/archive/output_f3063130.txt`.
  - Raw-schema cleaning logic (UTC→IST, city aliases, `order_id` deduplication, `-R` refund linking, test/cancelled exclusion, `00:00–04:00 IST (04:00 excluded)`) against the tiny synthetic fixture `tests/fixtures/sample_raw/`.
  - **Q10** (`3,702` duplicate rows removed) and **Q11** (`102,224` raw UTC rows) require private `data/raw/orders.csv` to re-execute; their expected values are cited from the historical offline audit in `public/data/audit_summary.json`.

## Running in DuckDB Locally (with Authorized Private Files)

Place the 6 required files inside `./data/raw/` (or update the `data/raw/` path in `01_clean.sql` to match your `ZIPPTO_RAW_DATA_DIR`), then run:

```bash
pip install duckdb pandas
python data/archive/run_analysis_8e976930.py
```

Note: `sql/` contains zero customer, rider, or order records and is excluded from `dist/`.
