# Private Data Build Process, Provenance & Release Hygiene

## 1. Repository vs. Deployed App Boundary

| Surface | Policy | Enforcement |
| --- | --- | --- |
| **Private storage (local/secure)** | Holds authorized raw source files (`orders.csv`, `customers.csv`, `experiment_assignment.csv`, `riders.csv`, and archived snapshots). Never deleted by build or check scripts. | Managed outside the public repository; passed via optional local `ZIPPTO_RAW_DATA_DIR` (defaults to `./data/raw`). |
| **Public GitHub repository** | `.gitignore` excludes `data/raw/`, `data/archive/`, `.aistudio/`, `.env` files, `*.zip`, and individual-level CSVs from **future commits**. Only tiny synthetic `SYN-` fixtures under `tests/fixtures/` are permitted. | `bun run check:release` inspects `git ls-files` whenever `.git` is present and fails if private paths are tracked. |
| **Deployed app (`public/` & `dist/`)** | Ships **only** the 8 approved aggregate/reference datasets in `public/data/` and `public/reports/Zippto_CFO_Report.pdf`. | `bun run build` executes `check:release` **before and after** `vite build`, checking allow-lists, forbidden filenames, `.env` leaks, PII CSV headers (quote-stripped), and `.zip` archive entries. |

> **Important Git history notice:** Adding `.gitignore` rules or deleting files from the latest commit prevents **future** commits from containing those files — it does **not** remove copies already committed to earlier Git history. Inspect and rewrite prior Git history separately if sensitive files were ever pushed.

## 2. Running the Private Offline Data Build

`scripts/buildData.ts` uses **PapaParse** for all CSV reads (handling quoted commas, escaped quotes, and embedded newlines cleanly) and **never** assumes `data/raw/orders.csv` exists in the public repository.

`ZIPPTO_RAW_DATA_DIR` is an **optional local directory path** — not a secret credential or API key. It defaults to `./data/raw`.

Required input files:
1. `orders.csv`
2. `customers.csv`
3. `experiment_assignment.csv`
4. `stores.csv`
5. `cost_rider_by_hour.csv`
6. `cost_sheet.json`

```bash
bun run check:raw                                                     # Verify ./data/raw inputs
bun run build:data                                                    # Rebuild from ./data/raw
ZIPPTO_RAW_DATA_DIR="/secure/path/to/zippto-raw" bun run build:data   # Optional override
```

### Failure Safety & Precision Guarantees
- **Pre-flight validation**: Checks every required file before touching outputs. If any file is missing, exits with code `1`, names every missing file, fabricates zero data, and leaves `public/data/` intact.
- **Full-precision statistical sufficient stats**: `scripts/buildData.ts` preserves full floating-point precision on per-user `cm_all` and `cm_night` before accumulating `sum` and `sumSq`, avoiding pre-aggregation rounding bias in Welch–Satterthwaite variances.
- **Strict input & cross-dataset validation (`scripts/buildData.ts` & `src/data/dataLoader.ts`)**:
  - Real ISO calendar dates (`YYYY-MM-DD` validated via UTC round-trip)
  - Valid cities, dayparts (`day` / `night`), experiment groups (`control` / `free_delivery`), and explicit booleans (`true` / `false`)
  - Store IDs exist in `stores.csv` and match `city`
  - Integer `hour` in `0..23`
  - Nonnegative `orders`, `gmv`, `refunds`, `rider_cost`, `packaging`, `on_time`, and `on_time <= orders`
  - Unique composite keys (`daily_store`: `date|store_id|daypart|experiment_group`; `hourly_city`: `date|city|hour`; `stores`: `store_id`; `cost_rider_by_hour`: `hour`)
  - Cross-dataset reconciliation: `daily_store` vs `hourly_city` order totals must match exactly (`316,981`), and `net_revenue` must agree within `₹1.00` tolerance (documenting the verified `−₹0.47` rounding delta: `₹43,357,540.96` vs `₹43,357,541.43`).
- **Hourly coverage gap**: Across all 448 city-dates, `04:00` and `05:00` IST have zero rows in `hourly_city.csv` (and `06:00` is missing on 1 post-launch city-date). `src/data/hourlyMetrics.ts` classifies hours explicitly as `'reported'`, `'confirmed_zero'`, or `'unavailable'` and never fabricates missing hours as `0`.
- **Staging promotion & fixture guard**: Outputs are staged in a temp directory until all assertions pass. `--fixture` refuses to write into `public/data/`.

## 3. Approved Public Output Provenance (`public/data/`)

| File | Grain / Contents | Provenance | PII? |
| --- | --- | --- | --- |
| `daily_store.csv` | Date × Store × Daypart × Experiment Group (8,064 rows) | Cleaned `orders.csv` + assignments + cost schedules | No |
| `hourly_city.csv` | Date × City × Hour IST (8,959 rows) | Cleaned `orders.csv` + cost schedules (`04:00`/`05:00` absent) | No |
| `experiment_summary.json` | City × arm sufficient stats (`sum`, `sumSq`, `n`) | Full-precision collapse of 42,000 assigned users | No |
| `weekly_retention.json` | All-city & per-city weekly cohort counts (Weeks 0–4) | Night-order cohort weeks | No |
| `audit_summary.json` | Historical cleaning audit (`3,702` dups, `102,224` UTC rows) | Offline pipeline audit snapshot | No |
| `stores.csv` | Store dimension (28 stores, 16 night-enabled) | Non-PII reference dimension | No |
| `cost_rider_by_hour.csv` | Hourly rider payout schedule (24 IST hours) | Non-PII cost reference | No |
| `cost_sheet.json` | Gross margin, packaging, fixed night store cost | Non-PII cost sheet | No |

## 4. Verification & Fixture Test

```bash
bun run check:raw
bun run check:release
bun run test
bun run lint
bun run build
npx tsx scripts/buildData.ts --raw-dir=tests/fixtures/sample_raw --out-dir=/tmp/zippto-fixture-out --fixture
```
