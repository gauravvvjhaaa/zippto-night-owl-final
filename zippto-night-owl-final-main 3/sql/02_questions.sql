-- =============================================================================
-- Zippto Night Owl — 02_questions.sql (DuckDB SQL)
-- Purpose: Executable, documented queries for all 12 challenge questions.
-- Prerequisite: Run sql/01_clean.sql first in the same DuckDB session.
--
-- Source wording: data/archive/questions_18212757.md (verbatim)
-- Night window:   00:00–04:00 IST (04:00 excluded: hour >= 0 AND hour < 4)
-- Launch date:    2026-09-28 00:00:00 IST (Week 9 of 16)
--
-- SQL-derived vs. Application-only distinction:
--   All 12 headline challenge answers (Q1–Q12) are SQL-derived.
--   Application-only calculations NOT performed in this file include:
--     - Welch–Satterthwaite exact degrees of freedom, t-critical, & two-sided p-value
--     - Chi-square experiment allocation balance p-value across cities
--     - Interactive Decision Lab hypothetical slider scenarios
--     - Deterministic Smart Insights prioritization & executive narrative
--     - Client-side CSV/PDF metadata framing & 24-hour 'Unavailable' UI labels
--
-- Verification honesty (this workspace):
--   - Private raw files (data/raw/orders.csv, customers.csv,
--     experiment_assignment.csv, riders.csv) and the `duckdb` CLI are NOT
--     present in this workspace.
--   - Aggregate-equivalent SQL for Q1–Q9 and Q12 WAS executed and reconciled
--     in SQLite 3.40.1 against the authorized public/data/ files.
--   - Raw-schema cleaning logic (UTC->IST, aliases, dedup, -R refunds) WAS
--     executed in SQLite against the synthetic fixture tests/fixtures/sample_raw/.
--   - Q10 and Q11 require raw orders.csv; their expected benchmarks below come
--     from public/data/audit_summary.json and data/archive/output_f3063130.txt,
--     NOT from a raw DuckDB run in this workspace.
-- =============================================================================

-- Q1: "How many delivered orders are there after cleaning (all 16 weeks)?"
-- Derivation type: SQL-derived (verified on aggregate daily_store.csv; raw run requires orders.csv)
-- Tables & fields: orders(order_id)  [aggregate eq.: daily_store(orders)]
-- Cleaning rules:  Unique order_id (dup_rank = 1), NOT is_test, status = 'DELIVERED',
--                  refund rows (-R) separated prior to counting, timestamps converted to IST.
-- Date range:      2026-08-03 through 2026-11-22 IST (all 16 weeks)
-- Expected result: 316,981 delivered orders
SELECT
    count(*) AS delivered_orders
FROM orders;

-- Q2: "What is the net GMV (GMV minus refunds) by city since launch? Rank the cities."
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv)
-- Tables & fields: orders(city, gmv, refund_amt, since_launch)
-- Cleaning rules:  Delivered non-test unique orders; city aliases normalized; refunds linked
--                  via -R suffix and attributed to the original order's city and date.
-- Date range:      2026-09-28 through 2026-11-22 IST (post-launch, 8 weeks / 56 days)
-- Expected result:
--   1. Bengaluru: GMV ₹32,768,928.70 − Refunds ₹645,156.96 = Net GMV ₹32,123,771.74
--   2. Mumbai:    GMV ₹29,750,190.00 − Refunds ₹586,162.51 = Net GMV ₹29,164,027.49
--   3. Gurugram:  GMV ₹17,351,666.92 − Refunds ₹334,294.26 = Net GMV ₹17,017,372.66
--   4. Hyderabad: GMV ₹17,133,019.82 − Refunds ₹317,167.30 = Net GMV ₹16,815,852.52
SELECT
    dense_rank() OVER (ORDER BY sum(gmv - refund_amt) DESC) AS city_rank,
    city,
    round(sum(gmv), 2) AS gmv,
    round(sum(refund_amt), 2) AS refunds,
    round(sum(gmv - refund_amt), 2) AS net_gmv
FROM orders
WHERE since_launch = TRUE
GROUP BY city
ORDER BY net_gmv DESC;

-- Q3: "What share of orders since launch are night orders (%)?"
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv)
-- Tables & fields: orders(daypart, since_launch)
-- Cleaning rules:  Cleaned delivered orders; UTC timestamps shifted +05:30 to IST before
--                  assigning daypart = 'night' (00:00–04:00 IST, 04:00 excluded).
-- Date range:      2026-09-28 through 2026-11-22 IST
-- Expected result: 16.89% (29,343 night orders / 173,726 total post-launch orders)
SELECT
    count(*) FILTER (WHERE daypart = 'night') AS night_orders,
    count(*) AS total_post_launch_orders,
    round(100.0 * count(*) FILTER (WHERE daypart = 'night') / count(*), 2) AS night_share_pct
FROM orders
WHERE since_launch = TRUE;

-- Q4: "What is the average order value (GMV) of night orders and of day orders since launch?"
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv)
-- Tables & fields: orders(daypart, gmv, since_launch)
-- Cleaning rules:  Gross GMV (before deducting refunds) divided by unique delivered orders.
--                  Returns NULL (shown as 'N/A' in UI) if orders = 0.
-- Date range:      2026-09-28 through 2026-11-22 IST
-- Expected result: day = ₹575.30 (144,383 orders) · night = ₹475.08 (29,343 orders)
SELECT
    daypart,
    count(*) AS orders,
    round(sum(gmv) / NULLIF(count(*), 0), 2) AS aov
FROM orders
WHERE since_launch = TRUE
GROUP BY daypart
ORDER BY daypart;

-- Q5: "What is the on-time % (delivered within the promised minutes) for night and for day orders since launch?"
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv)
-- Tables & fields: orders(daypart, delivered_minutes, promised_minutes, on_time, since_launch)
-- Cleaning rules:  Delivered non-test unique orders. On-time means
--                  delivered_minutes <= promised_minutes (SLA: 15 min night, 10 min day).
-- Date range:      2026-09-28 through 2026-11-22 IST
-- Expected result: day = 66.58% · night = 80.31%
SELECT
    daypart,
    count(*) AS orders,
    count(*) FILTER (WHERE on_time) AS on_time_orders,
    round(100.0 * count(*) FILTER (WHERE on_time) / NULLIF(count(*), 0), 2) AS on_time_pct
FROM orders
WHERE since_launch = TRUE
GROUP BY daypart
ORDER BY daypart;

-- Q6: "What is the contribution margin per order for night and for day orders since launch (net revenue after discounts, minus rider cost, packaging and night store cost, including store-nights with no orders)?"
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv, stores.csv, cost_sheet.json)
-- Tables & fields: orders(daypart, net_revenue, rider_cost, packaging, since_launch),
--                  night_store_nights(fixed_night_cost_inr) [from stores.csv x post_launch_calendar x cost_sheet.json]
-- Cleaning rules:  net_revenue = 0.22 * (gmv - discount) + delivery_fee;
--                  rider_cost from cost_rider_by_hour.csv; packaging = ₹7.00/order;
--                  fixed night cost = ₹2,300 * 16 night-enabled stores * 56 nights = ₹20,60,800
--                  (includes zero-order store-nights; never allocated to day orders or hours).
-- Date range:      2026-09-28 through 2026-11-22 IST (896 night store-nights)
-- Expected result:
--   day:   144,383 orders · cm_before_store_cost = ₹97.17 · cm_per_order = ₹97.17  (fixed cost ₹0)
--   night:  29,343 orders · cm_before_store_cost = ₹48.71 · cm_per_order = -₹21.52 (fixed cost ₹20,60,800)
WITH fixed_cost AS (
    SELECT coalesce(sum(fixed_night_cost_inr), 0.0) AS total_night_fixed_cost
    FROM night_store_nights
),
by_daypart AS (
    SELECT
        daypart,
        count(*) AS orders,
        sum(net_revenue - rider_cost - packaging) AS variable_cm
    FROM orders
    WHERE since_launch = TRUE
    GROUP BY daypart
)
SELECT
    b.daypart,
    b.orders,
    round(b.variable_cm / NULLIF(b.orders, 0), 2) AS cm_before_store_cost,
    round(CASE WHEN b.daypart = 'night' THEN fc.total_night_fixed_cost ELSE 0.0 END, 2) AS fixed_night_cost,
    round(b.variable_cm - CASE WHEN b.daypart = 'night' THEN fc.total_night_fixed_cost ELSE 0.0 END, 2) AS total_cm,
    round((b.variable_cm - CASE WHEN b.daypart = 'night' THEN fc.total_night_fixed_cost ELSE 0.0 END) / NULLIF(b.orders, 0), 2) AS cm_per_order
FROM by_daypart b
CROSS JOIN fixed_cost fc
ORDER BY b.daypart;

-- Q7: "Which city has the most negative contribution margin per night order?"
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv, stores.csv, cost_sheet.json)
-- Tables & fields: orders(city, daypart, net_revenue, rider_cost, packaging, since_launch),
--                  night_store_nights(city, fixed_night_cost_inr)
-- Cleaning rules:  Same cleaning & cost formulas as Q6. Fixed night cost is scoped strictly
--                  to each city's night-enabled stores (4 stores x 56 nights x ₹2,300 = ₹5,15,200/city),
--                  derived from stores.csv (never hardcoded).
--                  Note: When filtering to a single store in the dashboard, fixed cost uses
--                  ONLY that store's applicable nights (56 x ₹2,300 = ₹1,28,800).
-- Date range:      2026-09-28 through 2026-11-22 IST
-- Expected result: Most negative = Hyderabad (-₹52.14/night order, -₹2,63,896 total)
--   1. Hyderabad:  5,061 night orders · -₹52.14/order · total_cm -₹2,63,896
--   2. Gurugram:   5,239 night orders · -₹50.65/order · total_cm -₹2,65,380
--   3. Mumbai:     8,973 night orders ·  -₹9.41/order · total_cm   -₹84,422
--   4. Bengaluru: 10,070 night orders ·  -₹1.77/order · total_cm   -₹17,816
WITH city_fixed_cost AS (
    SELECT
        city,
        count(*) AS store_nights,
        sum(fixed_night_cost_inr) AS fixed_cost
    FROM night_store_nights
    GROUP BY city
),
city_night_orders AS (
    SELECT
        city,
        count(*) AS night_orders,
        sum(net_revenue - rider_cost - packaging) AS variable_cm
    FROM orders
    WHERE since_launch = TRUE
      AND daypart = 'night'
    GROUP BY city
)
SELECT
    fc.city,
    coalesce(no.night_orders, 0) AS night_orders,
    fc.store_nights,
    round(fc.fixed_cost, 2) AS fixed_cost,
    round(coalesce(no.variable_cm, 0.0) - fc.fixed_cost, 2) AS total_cm,
    round((coalesce(no.variable_cm, 0.0) - fc.fixed_cost) / NULLIF(no.night_orders, 0), 2) AS cm_per_night_order
FROM city_fixed_cost fc
LEFT JOIN city_night_orders no
    ON no.city = fc.city
ORDER BY cm_per_night_order ASC NULLS FIRST;

-- Q8: "What is the night repeat rate: of customers with at least one night order since launch, what % placed 2 or more?"
-- Derivation type: SQL-derived (verified in SQLite against public/data/experiment_summary.json)
-- Tables & fields: orders(customer_id, daypart, since_launch)
--                  [aggregate eq.: experiment_summary(activeNightUsers, repeatNightUsers)]
-- Cleaning rules:  Cleaned delivered non-test unique orders placed 00:00–04:00 IST (04:00 excluded)
--                  on or after 2026-09-28 IST. Denominator excludes customers with 0 night orders.
-- Date range:      2026-09-28 through 2026-11-22 IST
-- Expected result: 7,687 / 8,968 = 85.72%
WITH per_customer AS (
    SELECT
        customer_id,
        count(*) AS night_orders
    FROM orders
    WHERE since_launch = TRUE
      AND daypart = 'night'
    GROUP BY customer_id
)
SELECT
    count(*) AS night_customers,
    count(*) FILTER (WHERE night_orders >= 2) AS repeaters,
    round(100.0 * count(*) FILTER (WHERE night_orders >= 2) / NULLIF(count(*), 0), 2) AS repeat_rate_pct
FROM per_customer;

-- Q9: "What is the refund rate (refunded GMV as % of GMV) for night and for day orders since launch?"
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv)
-- Tables & fields: orders(daypart, refund_amt, gmv, since_launch)
-- Cleaning rules:  Separate negative REFUNDED rows (-R order_id suffix, duplicates & test rows
--                  removed) attributed to the original delivered order's daypart and date.
-- Date range:      2026-09-28 through 2026-11-22 IST
-- Expected result: day = 1.81% (₹15,03,782.75 / ₹8,30,63,651.18) · night = 2.72% (₹3,78,998.28 / ₹1,39,40,154.26)
SELECT
    daypart,
    round(sum(refund_amt), 2) AS refunded_gmv,
    round(sum(gmv), 2) AS gross_gmv,
    round(100.0 * sum(refund_amt) / NULLIF(sum(gmv), 0), 2) AS refund_rate_pct
FROM orders
WHERE since_launch = TRUE
GROUP BY daypart
ORDER BY daypart;

-- Q10: "How many duplicate order rows did you remove?"
-- Derivation type: SQL-derived on raw orders.csv (NOT executable in this workspace: orders.csv absent)
-- Tables & fields: raw_cleaning_audit(duplicate_rows_removed, duplicate_refund_rows)
--                  derived from deduped_orders(order_id, status, dup_rank)
-- Cleaning rules:  Exact duplicate order_id rows keeping the first occurrence in file order.
--                  Count includes both duplicate order rows and duplicate refund rows (-R).
-- Date range:      2026-08-03 through 2026-11-22 IST (all 16 weeks, pre-filter raw file)
-- Expected result: 3,702 duplicate rows removed (including 123 duplicate refund rows)
--                  [Source of expected value: public/data/audit_summary.json & output_f3063130.txt]
SELECT
    duplicate_rows_removed,
    duplicate_refund_rows
FROM raw_cleaning_audit;

-- Q11: "How many raw rows have timestamps stamped in UTC?"
-- Derivation type: SQL-derived on raw orders.csv (NOT executable in this workspace: orders.csv absent)
-- Tables & fields: raw_cleaning_audit(utc_rows_raw) derived from raw_orders(created_at_raw, is_utc)
-- Cleaning rules:  Counted on RAW orders.csv BEFORE deduplication, test filtering, or status
--                  filtering: every raw row whose created_at ends with 'Z'.
-- Date range:      2026-08-03 through 2026-11-22 IST (all 340,249 raw rows)
-- Expected result: 102,224 raw rows stamped in UTC
--                  [Source of expected value: public/data/audit_summary.json & output_f3063130.txt]
SELECT
    utc_rows_raw AS utc_rows,
    raw_rows
FROM raw_cleaning_audit;

-- Q12: "Experiment: how many night orders per assigned user did the free-delivery group and the control group place since launch, and what is the % lift?"
-- Derivation type: SQL-derived for means & % lift (verified in SQLite against experiment_summary.json);
--                  Welch–Satterthwaite exact df, t-critical, & two-sided p-value are APPLICATION-ONLY
--                  (computed in src/utils/stats.ts & src/data/experimentMetrics.ts).
-- Tables & fields: exp(customer_id, experiment_group), orders(customer_id, daypart, since_launch)
--                  [aggregate eq.: experiment_summary(experiment_group, users, night_orders.sum)]
-- Cleaning rules:  Intention-to-treat (ITT) LEFT JOIN from all 42,000 assigned users so users
--                  with zero night orders remain in the denominator. Night = 00:00–04:00 IST
--                  (04:00 excluded). Do NOT join user-level assignments to store aggregates.
-- Date range:      2026-09-28 through 2026-11-22 IST (fixed 8-week experiment window)
-- Expected result:
--   control:       20,902 users · 13,589 night orders · 0.6501/user ·  0.00% lift
--   free_delivery: 21,098 users · 15,754 night orders · 0.7467/user · +14.85% lift
--   [Application-only Welch–Satterthwaite inference: +0.09658, 95% CI [+0.06696, +0.12619], p = 1.66e-10]
WITH per_user AS (
    SELECT
        e.customer_id,
        e.experiment_group,
        count(o.order_id) FILTER (WHERE o.since_launch AND o.daypart = 'night') AS night_orders
    FROM exp e
    LEFT JOIN orders o
        ON o.customer_id = e.customer_id
    GROUP BY e.customer_id, e.experiment_group
),
grouped AS (
    SELECT
        experiment_group,
        count(*) AS users,
        sum(night_orders) AS night_orders,
        avg(CAST(night_orders AS DOUBLE)) AS night_orders_per_user
    FROM per_user
    GROUP BY experiment_group
)
SELECT
    g.experiment_group,
    g.users,
    g.night_orders,
    round(g.night_orders_per_user, 4) AS night_orders_per_user,
    round(100.0 * (g.night_orders_per_user / (SELECT night_orders_per_user FROM grouped WHERE experiment_group = 'control') - 1.0), 2) AS lift_pct
FROM grouped g
ORDER BY g.experiment_group;
