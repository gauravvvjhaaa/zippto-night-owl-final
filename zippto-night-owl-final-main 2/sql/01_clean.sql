-- =============================================================================
-- Zippto Night Owl — 01_clean.sql (DuckDB SQL)
-- Purpose: Ingest private raw source files, apply documented cleaning rules,
--          build cleaned fact/dimension tables and raw audit counters for
--          02_questions.sql and 03_memo_numbers.sql.
--
-- Engine:  DuckDB >= 0.10
-- Default input directory: ./data/raw (matches scripts/buildData.ts default)
--   Note: data/raw/orders.csv, customers.csv, experiment_assignment.csv, and
--   riders.csv are intentionally excluded from the public repository and
--   production build. Supply authorized local files in ./data/raw (or replace
--   the 'data/raw/' prefix below with your ZIPPTO_RAW_DATA_DIR path).
--
-- Required input files:
--   1. data/raw/orders.csv
--   2. data/raw/customers.csv
--   3. data/raw/experiment_assignment.csv
--   4. data/raw/stores.csv
--   5. data/raw/cost_rider_by_hour.csv
--   6. data/raw/cost_sheet.json
--
-- Key business definitions (standardized across all SQL files & dashboard):
--   - Night window: 00:00–04:00 IST (04:00 excluded: hour >= 0 AND hour < 4).
--   - Day window:   04:00–24:00 IST (04:00 included: hour >= 4).
--   - Post-launch:  created on or after 2026-09-28 00:00:00 IST (Week 9).
--   - Full period:  16 weeks (2026-08-03 through 2026-11-22 IST).
--   - Fixed night store cost: ₹2,300 per night-enabled store per night,
--     including zero-order store-nights, derived dynamically from stores.csv.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Reference & cost dimension tables
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TABLE cost_sheet AS
SELECT
    CAST(gross_margin_on_goods AS DOUBLE) AS gross_margin_on_goods,
    CAST(packaging_cost_per_order AS DOUBLE) AS packaging_cost_per_order,
    CAST(night_store_cost_per_store_per_night_inr AS DOUBLE) AS night_store_cost_per_store_per_night_inr
FROM read_json_auto('data/raw/cost_sheet.json');

CREATE OR REPLACE TABLE cost_rider_by_hour AS
SELECT
    CAST(hour AS INTEGER) AS hour,
    CAST(rider_cost_per_order AS DOUBLE) AS rider_cost_per_order
FROM read_csv_auto('data/raw/cost_rider_by_hour.csv', HEADER = TRUE);

CREATE OR REPLACE TABLE stores AS
SELECT
    trim(CAST(store_id AS VARCHAR)) AS store_id,
    CASE lower(trim(CAST(city AS VARCHAR)))
        WHEN 'bengaluru' THEN 'Bengaluru'
        WHEN 'bangalore' THEN 'Bengaluru'
        WHEN 'blr'       THEN 'Bengaluru'
        WHEN 'mumbai'    THEN 'Mumbai'
        WHEN 'bombay'    THEN 'Mumbai'
        WHEN 'gurugram'  THEN 'Gurugram'
        WHEN 'gurgaon'   THEN 'Gurugram'
        WHEN 'hyderabad' THEN 'Hyderabad'
        WHEN 'hyd'       THEN 'Hyderabad'
        ELSE trim(CAST(city AS VARCHAR))
    END AS city,
    lower(trim(CAST(night_enabled AS VARCHAR))) IN ('true', '1', 'yes') AS night_enabled
FROM read_csv_auto('data/raw/stores.csv', HEADER = TRUE);

CREATE OR REPLACE TABLE customers AS
SELECT
    trim(CAST(customer_id AS VARCHAR)) AS customer_id,
    CASE lower(trim(CAST(city AS VARCHAR)))
        WHEN 'bengaluru' THEN 'Bengaluru'
        WHEN 'bangalore' THEN 'Bengaluru'
        WHEN 'blr'       THEN 'Bengaluru'
        WHEN 'mumbai'    THEN 'Mumbai'
        WHEN 'bombay'    THEN 'Mumbai'
        WHEN 'gurugram'  THEN 'Gurugram'
        WHEN 'gurgaon'   THEN 'Gurugram'
        WHEN 'hyderabad' THEN 'Hyderabad'
        WHEN 'hyd'       THEN 'Hyderabad'
        ELSE trim(CAST(city AS VARCHAR))
    END AS city,
    CAST(signup_date AS DATE) AS signup_date
FROM read_csv_auto('data/raw/customers.csv', HEADER = TRUE);

CREATE OR REPLACE TABLE exp AS
SELECT
    trim(CAST(customer_id AS VARCHAR)) AS customer_id,
    trim(CAST(experiment_group AS VARCHAR)) AS experiment_group,
    CAST(assigned_at AS DATE) AS assigned_at
FROM read_csv_auto('data/raw/experiment_assignment.csv', HEADER = TRUE);

-- -----------------------------------------------------------------------------
-- 2. Raw orders ingestion (preserves file row order and raw UTC flag)
--    all_varchar=true ensures timestamps ending in 'Z' are never silently
--    coerced to the host machine's local timezone before inspection.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TABLE raw_orders AS
SELECT
    row_number() OVER () AS raw_row_num,
    trim(order_id) AS order_id,
    trim(customer_id) AS customer_id,
    trim(store_id) AS store_id,
    city AS city_raw,
    CASE lower(trim(city))
        WHEN 'bengaluru' THEN 'Bengaluru'
        WHEN 'bangalore' THEN 'Bengaluru'
        WHEN 'blr'       THEN 'Bengaluru'
        WHEN 'mumbai'    THEN 'Mumbai'
        WHEN 'bombay'    THEN 'Mumbai'
        WHEN 'gurugram'  THEN 'Gurugram'
        WHEN 'gurgaon'   THEN 'Gurugram'
        WHEN 'hyderabad' THEN 'Hyderabad'
        WHEN 'hyd'       THEN 'Hyderabad'
        ELSE trim(city)
    END AS city,
    trim(created_at) AS created_at_raw,
    right(trim(created_at), 1) = 'Z' AS is_utc,
    -- Convert UTC ('Z') timestamps to IST (+05:30); keep non-'Z' strings as IST local time.
    CASE
        WHEN right(trim(created_at), 1) = 'Z'
            THEN CAST(replace(replace(trim(created_at), 'Z', ''), 'T', ' ') AS TIMESTAMP) + INTERVAL '330 minutes'
        ELSE CAST(replace(trim(created_at), 'T', ' ') AS TIMESTAMP)
    END AS ts_ist,
    upper(trim(status)) AS status,
    lower(trim(is_test)) IN ('true', '1', 'yes') AS is_test,
    COALESCE(TRY_CAST(gmv AS DOUBLE), 0.0) AS gmv,
    COALESCE(TRY_CAST(discount AS DOUBLE), 0.0) AS discount,
    COALESCE(TRY_CAST(delivery_fee AS DOUBLE), 0.0) AS delivery_fee,
    COALESCE(TRY_CAST(promised_minutes AS DOUBLE), 0.0) AS promised_minutes,
    COALESCE(TRY_CAST(delivered_minutes AS DOUBLE), 0.0) AS delivered_minutes
FROM read_csv('data/raw/orders.csv', HEADER = TRUE, ALL_VARCHAR = TRUE);

-- -----------------------------------------------------------------------------
-- 3. Deduplicate strictly by order_id (keep first occurrence by file order)
--    Matches scripts/buildData.ts seenOrderIds deduplication pass.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TABLE deduped_orders AS
SELECT
    *,
    row_number() OVER (PARTITION BY order_id ORDER BY raw_row_num) AS dup_rank
FROM raw_orders;

-- -----------------------------------------------------------------------------
-- 4. Raw cleaning audit counters (supports Q10, Q11, and Data Trust checks)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TABLE raw_cleaning_audit AS
SELECT
    count(*) AS raw_rows,
    count(*) FILTER (WHERE dup_rank > 1) AS duplicate_rows_removed,
    count(*) FILTER (WHERE dup_rank > 1 AND status = 'REFUNDED') AS duplicate_refund_rows,
    -- Q11: Raw UTC count is computed BEFORE deduplication (all raw rows ending in 'Z').
    count(*) FILTER (WHERE is_utc) AS utc_rows_raw,
    count(*) FILTER (WHERE dup_rank = 1 AND city_raw <> city) AS city_alias_repairs,
    count(*) FILTER (WHERE dup_rank = 1 AND is_test) AS test_rows_excluded,
    count(*) FILTER (WHERE dup_rank = 1 AND NOT is_test AND status = 'REFUNDED') AS refund_rows_deduped_non_test,
    count(*) FILTER (WHERE dup_rank = 1 AND NOT is_test AND status NOT IN ('DELIVERED', 'REFUNDED')) AS cancelled_or_other_excluded
FROM deduped_orders;

-- -----------------------------------------------------------------------------
-- 5. Separate refund rows (-R suffix) linked back to original order_id
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TABLE refunds_by_order AS
SELECT
    CASE
        WHEN right(order_id, 2) = '-R' THEN left(order_id, length(order_id) - 2)
        ELSE order_id
    END AS original_order_id,
    sum(abs(gmv)) AS refund_amt,
    count(*) AS refund_event_count
FROM deduped_orders
WHERE dup_rank = 1
  AND NOT is_test
  AND status = 'REFUNDED'
GROUP BY 1;

-- -----------------------------------------------------------------------------
-- 6. Cleaned delivered-orders fact table (grain: 1 unique delivered order)
--    Formula:
--      net_revenue = gross_margin_on_goods * (gmv - discount) + delivery_fee
--      rider_cost  = cost_rider_by_hour[hour_ist]
--      packaging   = packaging_cost_per_order (₹7.00)
--      daypart     = 'night' if 0 <= hour_ist < 4 (00:00–04:00 IST, 04:00 excluded)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TABLE orders AS
SELECT
    d.order_id,
    d.customer_id,
    d.store_id,
    d.city,
    d.ts_ist,
    CAST(d.ts_ist AS DATE) AS order_date_ist,
    CAST(extract(hour FROM d.ts_ist) AS INTEGER) AS hour_ist,
    CASE
        WHEN extract(hour FROM d.ts_ist) >= 0 AND extract(hour FROM d.ts_ist) < 4
            THEN 'night'
        ELSE 'day'
    END AS daypart,
    CAST(d.ts_ist AS DATE) >= DATE '2026-09-28' AS since_launch,
    d.gmv,
    d.discount,
    d.delivery_fee,
    COALESCE(r.refund_amt, 0.0) AS refund_amt,
    cs.gross_margin_on_goods * (d.gmv - d.discount) + d.delivery_fee AS net_revenue,
    cr.rider_cost_per_order AS rider_cost,
    cs.packaging_cost_per_order AS packaging,
    d.promised_minutes,
    d.delivered_minutes,
    (d.delivered_minutes <= d.promised_minutes) AS on_time
FROM deduped_orders d
CROSS JOIN cost_sheet cs
LEFT JOIN cost_rider_by_hour cr
    ON cr.hour = CAST(extract(hour FROM d.ts_ist) AS INTEGER)
LEFT JOIN refunds_by_order r
    ON r.original_order_id = d.order_id
WHERE d.dup_rank = 1
  AND NOT d.is_test
  AND d.status = 'DELIVERED';

-- -----------------------------------------------------------------------------
-- 7. Calendar spine of post-launch dates & night store-night denominator
--    Includes zero-order store-nights so fixed night cost is never undercounted.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TABLE post_launch_calendar AS
SELECT
    CAST(d AS DATE) AS order_date_ist
FROM generate_series(DATE '2026-09-28', DATE '2026-11-22', INTERVAL '1 day') AS t(d);

CREATE OR REPLACE TABLE night_store_nights AS
SELECT
    c.order_date_ist,
    s.store_id,
    s.city,
    cs.night_store_cost_per_store_per_night_inr AS fixed_night_cost_inr
FROM post_launch_calendar c
CROSS JOIN stores s
CROSS JOIN cost_sheet cs
WHERE s.night_enabled = TRUE;
