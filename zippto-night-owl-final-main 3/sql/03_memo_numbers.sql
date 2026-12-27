-- =============================================================================
-- Zippto Night Owl — 03_memo_numbers.sql (DuckDB SQL)
-- Purpose: Supporting CFO memo queries (experiment variance inputs, control-only
--          scenario, weekly order trend, cohort retention, refund sensitivity,
--          and hourly variable contribution).
-- Prerequisite: Run sql/01_clean.sql first in the same DuckDB session.
--
-- IMPORTANT — SQL-derived vs. Application-only calculations:
--   SQL-derived (queries below):
--     - Experiment ITT group means, sample variances, trial rate, pre-orders,
--       and CM per assigned user (all-order and night-only, pre-fixed-cost).
--     - Control-only hypothetical city scenario (clearly a scenario, NOT actual).
--     - 16-week order trend (night vs day, IST Monday-start weeks).
--     - Weekly night-user cohort retention (Weeks 0–4, started <= 2026-10-19).
--     - Refund deduction sensitivity (22% vs 100% of refunded GMV deducted).
--     - Hourly variable contribution (00:00–23:00 IST; fixed cost excluded).
--
--   Application-only (computed in TypeScript, NOT SQL):
--     - Exact Welch–Satterthwaite degrees of freedom, Student's t critical
--       value, and two-sided p-values (src/utils/stats.ts).
--     - Chi-square p-value for city-level treatment allocation balance.
--     - Interactive Decision Lab sliders (fee, rider, packaging, volume,
--       stores, nights, free-delivery subsidy) in src/pages/DecisionLab.tsx.
--     - Deterministic Smart Insights ranking (src/data/smartInsights.ts).
--     - 24-hour 'Unavailable' display state for missing hourly_city.csv rows
--       (hours 04:00 & 05:00 have zero source rows; NOT confirmed zero).
--     - Applied-filter CSV metadata headers & Executive Presentation Mode.
-- =============================================================================

-- M1: Experiment group means, trial share, and sample variances (ITT)
-- Derivation type: SQL-derived sufficient stats (exact Welch–Satterthwaite CI & p-value are app-only)
-- Tables & fields: exp(customer_id, experiment_group), orders(customer_id, daypart, since_launch, net_revenue, rider_cost, packaging)
-- Date range:      Pre-launch 2026-08-03..2026-09-27 · Post-launch 2026-09-28..2026-11-22 IST
-- Expected result:
--   control       (n=20,902): night/user 0.650129 (var 2.125372), tried 21.18%, post 4.071429, pre 3.414123, cm_all ₹371.84 (var 107,438.19), cm_night ₹40.30
--   free_delivery (n=21,098): night/user 0.746706 (var 2.671868), tried 21.53%, post 4.200635, pre 3.407574, cm_all ₹364.37 (var 110,016.50), cm_night ₹27.82
WITH per_user AS (
    SELECT
        e.customer_id,
        e.experiment_group,
        count(o.order_id) FILTER (WHERE o.since_launch AND o.daypart = 'night') AS night_orders,
        count(o.order_id) FILTER (WHERE o.since_launch) AS post_orders,
        count(o.order_id) FILTER (WHERE NOT o.since_launch) AS pre_orders,
        coalesce(sum(o.net_revenue - o.rider_cost - o.packaging) FILTER (WHERE o.since_launch), 0.0) AS cm_all,
        coalesce(sum(o.net_revenue - o.rider_cost - o.packaging) FILTER (WHERE o.since_launch AND o.daypart = 'night'), 0.0) AS cm_night
    FROM exp e
    LEFT JOIN orders o
        ON o.customer_id = e.customer_id
    GROUP BY e.customer_id, e.experiment_group
)
SELECT
    experiment_group AS grp,
    count(*) AS users,
    round(avg(CAST(night_orders AS DOUBLE)), 6) AS night_per_user,
    round(var_samp(CAST(night_orders AS DOUBLE)), 6) AS night_var,
    round(avg(CASE WHEN night_orders > 0 THEN 1.0 ELSE 0.0 END), 6) AS tried_night,
    round(avg(CAST(post_orders AS DOUBLE)), 6) AS orders_per_user,
    round(avg(CAST(pre_orders AS DOUBLE)), 6) AS pre_per_user,
    round(var_samp(CAST(pre_orders AS DOUBLE)), 6) AS pre_var,
    round(avg(cm_all), 6) AS cm_all_per_user,
    round(var_samp(cm_all), 6) AS cm_all_var,
    round(avg(cm_night), 6) AS cm_night_per_user,
    round(var_samp(cm_night), 6) AS cm_night_var
FROM per_user
GROUP BY experiment_group
ORDER BY experiment_group;

-- M2: SCENARIO (NOT ACTUAL) — Every assigned user behaves like control (₹25 night fee)
-- Derivation type: SQL-derived counterfactual scenario (clearly NOT an actual result or forecast)
-- Tables & fields: exp, customers, orders, night_store_nights, cost_sheet
-- Assumptions:     Applies each city's control-group night order rate and control-group variable CM/order
--                  to all assigned users in that city, minus city fixed night cost (stores x 56 nights x ₹2,300).
-- Date range:      2026-09-28 through 2026-11-22 IST (8 weeks)
-- Expected result:
--   Bengaluru: +₹75,430.20 (breakeven 37.20 vs scenario 42.64 orders/store-night)
--   Gurugram:  -₹2,26,502.28 (breakeven 37.66 vs scenario 21.10 orders/store-night)
--   Hyderabad: -₹2,10,871.10 (breakeven 36.35 vs scenario 21.47 orders/store-night)
--   Mumbai:       -₹6,085.75 (breakeven 37.14 vs scenario 36.70 orders/store-night)
WITH city_users AS (
    SELECT
        c.city,
        count(*) AS total_users,
        count(*) FILTER (WHERE e.experiment_group = 'control') AS ctrl_users
    FROM exp e
    JOIN customers c
        ON c.customer_id = e.customer_id
    GROUP BY c.city
),
ctrl_night AS (
    SELECT
        o.city,
        count(*) AS ctrl_night_orders,
        sum(o.net_revenue - o.rider_cost - o.packaging) / NULLIF(count(*), 0) AS ctrl_var_cm_per_order
    FROM orders o
    JOIN exp e
        ON e.customer_id = o.customer_id
    WHERE o.since_launch = TRUE
      AND o.daypart = 'night'
      AND e.experiment_group = 'control'
    GROUP BY o.city
),
city_fixed AS (
    SELECT
        city,
        count(*) AS store_nights,
        sum(fixed_night_cost_inr) AS fixed_cost
    FROM night_store_nights
    GROUP BY city
)
SELECT
    cu.city,
    round((cu.total_users * (CAST(cn.ctrl_night_orders AS DOUBLE) / cu.ctrl_users)) * cn.ctrl_var_cm_per_order - cf.fixed_cost, 2) AS scenario_night_margin_8_weeks,
    round((cf.fixed_cost / cf.store_nights) / NULLIF(cn.ctrl_var_cm_per_order, 0), 6) AS breakeven_orders_per_store_night,
    round((cu.total_users * (CAST(cn.ctrl_night_orders AS DOUBLE) / cu.ctrl_users)) / cf.store_nights, 6) AS scenario_orders_per_store_night
FROM city_users cu
JOIN ctrl_night cn
    ON cn.city = cu.city
JOIN city_fixed cf
    ON cf.city = cu.city
ORDER BY cu.city;

-- M3: Weekly orders by daypart (all 16 weeks, Monday-start IST weeks)
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv)
-- Tables & fields: orders(order_date_ist, daypart)
-- Date range:      2026-08-03 through 2026-11-22 IST (night starts week of 2026-09-28)
-- Expected result: Weeks 2026-08-03..2026-09-21 have 0 night orders;
--                  2026-09-28 (3,946 night / 18,008 day) .. 2026-11-16 (3,538 night / 17,936 day)
SELECT
    CAST(date_trunc('week', order_date_ist) AS DATE) AS week,
    count(*) FILTER (WHERE daypart = 'night') AS night,
    count(*) FILTER (WHERE daypart = 'day') AS day
FROM orders
GROUP BY 1
ORDER BY 1;

-- M4: Weekly retention of night users who started by the week of 2026-10-19 (Weeks 0–4)
-- Derivation type: SQL-derived (matches public/data/weekly_retention.json pipeline logic)
-- Tables & fields: orders(customer_id, order_date_ist, daypart, since_launch)
-- Cohort rule:     First post-launch night week <= 2026-10-19 so every cohort has >= 4 follow-up weeks.
-- Date range:      Cohorts 2026-09-28..2026-10-19; observed through week of 2026-11-16
-- Expected result: Cohort n = 7,496 · W0 = 100.00% (7,496) · W1 = 32.76% (2,456) ·
--                  W2 = 32.32% (2,423) · W3 = 31.94% (2,394) · W4 = 31.47% (2,359)
WITH night_weeks AS (
    SELECT DISTINCT
        customer_id,
        CAST(date_trunc('week', order_date_ist) AS DATE) AS order_week
    FROM orders
    WHERE since_launch = TRUE
      AND daypart = 'night'
),
cohort AS (
    SELECT
        customer_id,
        min(order_week) AS first_week
    FROM night_weeks
    GROUP BY customer_id
    HAVING min(order_week) <= DATE '2026-10-19'
),
horizons AS (
    SELECT unnest([0, 1, 2, 3, 4]) AS weeks_later
)
SELECT
    h.weeks_later,
    count(DISTINCT c.customer_id) AS cohort_size,
    count(DISTINCT nw.customer_id) AS retained_users,
    round(100.0 * count(DISTINCT nw.customer_id) / NULLIF(count(DISTINCT c.customer_id), 0), 2) AS retention_pct
FROM horizons h
CROSS JOIN cohort c
LEFT JOIN night_weeks nw
    ON nw.customer_id = c.customer_id
   AND CAST((nw.order_week - c.first_week) / 7 AS INTEGER) = h.weeks_later
GROUP BY h.weeks_later
ORDER BY h.weeks_later;

-- M5: Sensitivity — Contribution margin per order if refunds were deducted (22% vs 100%)
-- Derivation type: SQL-derived (verified in SQLite against public/data/daily_store.csv)
-- Tables & fields: orders(daypart, net_revenue, rider_cost, packaging, refund_amt, since_launch), night_store_nights
-- Date range:      2026-09-28 through 2026-11-22 IST
-- Expected result:
--   22% refund deducted:  day = ₹94.88 · night = -₹24.36
--   100% refund deducted: day = ₹86.76 · night = -₹34.44
WITH shares AS (
    SELECT unnest([0.22, 1.00]) AS refund_share
),
fixed_cost AS (
    SELECT sum(fixed_night_cost_inr) AS total_night_fixed_cost FROM night_store_nights
),
by_daypart AS (
    SELECT
        daypart,
        count(*) AS orders,
        sum(net_revenue - rider_cost - packaging) AS var_cm,
        sum(refund_amt) AS refunds
    FROM orders
    WHERE since_launch = TRUE
    GROUP BY daypart
)
SELECT
    s.refund_share,
    b.daypart,
    round((b.var_cm - s.refund_share * b.refunds - CASE WHEN b.daypart = 'night' THEN fc.total_night_fixed_cost ELSE 0.0 END) / NULLIF(b.orders, 0), 6) AS margin_per_order
FROM shares s
CROSS JOIN by_daypart b
CROSS JOIN fixed_cost fc
ORDER BY s.refund_share, b.daypart;

-- M6: Explicit 24-hour IST variable contribution profile (post-launch; fixed night cost excluded)
-- Derivation type: SQL-derived (fixed night store cost is NOT allocated to individual hours)
-- Tables & fields: orders(hour_ist, gmv, refund_amt, net_revenue, rider_cost, packaging, on_time, since_launch)
-- Availability:    All 24 IST hours (0–23) are emitted via spine. Hours with 0 rows in the source
--                  return availability = 'unavailable' and NULL metrics (NOT fabricated 0s).
--                  In public/data/hourly_city.csv, hours 04:00 and 05:00 have zero source rows.
-- Date range:      2026-09-28 through 2026-11-22 IST
WITH hour_spine AS (
    SELECT CAST(h AS INTEGER) AS hour_ist
    FROM generate_series(0, 23) AS t(h)
),
hourly_agg AS (
    SELECT
        hour_ist,
        count(*) AS orders,
        sum(gmv) AS gmv,
        sum(refund_amt) AS refunds,
        sum(net_revenue) AS net_revenue,
        sum(rider_cost) AS rider_cost,
        sum(packaging) AS packaging,
        count(*) FILTER (WHERE on_time) AS on_time_orders
    FROM orders
    WHERE since_launch = TRUE
    GROUP BY hour_ist
)
SELECT
    s.hour_ist,
    CASE WHEN s.hour_ist < 4 THEN 'night' ELSE 'day' END AS daypart,
    CASE WHEN h.hour_ist IS NULL THEN 'unavailable' ELSE 'reported' END AS availability,
    h.orders,
    round(h.gmv, 2) AS gmv,
    round(h.net_revenue - h.rider_cost - h.packaging, 2) AS variable_cm_total,
    round((h.net_revenue - h.rider_cost - h.packaging) / NULLIF(h.orders, 0), 2) AS variable_cm_per_order,
    round(100.0 * h.on_time_orders / NULLIF(h.orders, 0), 2) AS on_time_pct
FROM hour_spine s
LEFT JOIN hourly_agg h
    ON h.hour_ist = s.hour_ist
ORDER BY s.hour_ist;
