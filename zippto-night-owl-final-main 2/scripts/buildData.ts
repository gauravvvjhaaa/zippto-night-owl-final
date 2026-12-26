/**
 * Reproducible offline data-build pipeline for Zippto Night Owl.
 *
 * Reads private source files from optional `ZIPPTO_RAW_DATA_DIR` (or `--raw-dir=<path>`),
 * defaulting to `./data/raw` for local development. This variable is a directory path,
 * NOT a secret credential. Never assumes `orders.csv` is committed to the public
 * repository, never fabricates data, and NEVER overwrites existing valid aggregate files
 * if any required input file is missing or validation fails.
 *
 * Usage:
 *   npm run check:raw                                      # Check ./data/raw availability
 *   npm run build:data                                     # Rebuild from ./data/raw
 *   ZIPPTO_RAW_DATA_DIR=/secure/path/zippto-raw npm run build:data
 *   tsx scripts/buildData.ts --raw-dir=tests/fixtures/sample_raw --out-dir=/tmp/out --fixture
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import Papa from 'papaparse';

const DEFAULT_RAW_DIR = path.resolve(process.cwd(), 'data/raw');
const DEFAULT_OUT_DIR = path.resolve(process.cwd(), 'public/data');
const LAUNCH_DATE = '2026-09-28';
const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000; // +05:30

export const REQUIRED_INPUT_FILES = [
  'orders.csv',
  'customers.csv',
  'experiment_assignment.csv',
  'stores.csv',
  'cost_rider_by_hour.csv',
  'cost_sheet.json',
] as const;

interface PipelineConfig {
  rawDir: string;
  outDir: string;
  fixtureMode: boolean;
  checkOnly: boolean;
}

export interface InputInspectionResult {
  available: boolean;
  directoryExists: boolean;
  rawDir: string;
  missingFiles: string[];
}

function getArgValue(prefix: string): string | undefined {
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

export function resolvePipelineConfig(): PipelineConfig {
  const rawArg = getArgValue('--raw-dir=');
  const outArg = getArgValue('--out-dir=');
  const envRawDir = process.env.ZIPPTO_RAW_DATA_DIR?.trim();
  const envOutDir = process.env.ZIPPTO_OUT_DIR?.trim();
  const fixtureMode =
    process.argv.includes('--fixture') || process.env.ZIPPTO_FIXTURE_MODE === '1';
  const checkOnly = process.argv.includes('--check');

  const rawDir = path.resolve(
    process.cwd(),
    rawArg || envRawDir || DEFAULT_RAW_DIR
  );
  const outDir = path.resolve(
    process.cwd(),
    outArg || envOutDir || DEFAULT_OUT_DIR
  );
  return { rawDir, outDir, fixtureMode, checkOnly };
}

export function inspectRequiredInputs(rawDir: string): InputInspectionResult {
  if (!fs.existsSync(rawDir) || !fs.statSync(rawDir).isDirectory()) {
    return {
      available: false,
      directoryExists: false,
      rawDir,
      missingFiles: [...REQUIRED_INPUT_FILES],
    };
  }

  const missingFiles: string[] = [];
  for (const filename of REQUIRED_INPUT_FILES) {
    const full = path.join(rawDir, filename);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      missingFiles.push(filename);
    }
  }

  return {
    available: missingFiles.length === 0,
    directoryExists: true,
    rawDir,
    missingFiles,
  };
}

export function validateRequiredInputs(rawDir: string): void {
  const status = inspectRequiredInputs(rawDir);

  if (!status.directoryExists) {
    throw new Error(
      `Raw-data rebuild unavailable — source directory does not exist: "${rawDir}".\n` +
        `No data was fabricated and existing verified aggregate datasets in public/data/ were NOT modified.\n` +
        `The dashboard continues operating on the existing verified aggregate datasets.\n` +
        `Optional: place authorized private files in ./data/raw (default) or pass ZIPPTO_RAW_DATA_DIR="/path/to/private/raw" (local path, not a secret credential).`
    );
  }

  if (status.missingFiles.length > 0) {
    throw new Error(
      `Raw-data rebuild unavailable — missing required input file(s) in "${rawDir}": ${status.missingFiles.join(', ')}.\n` +
        `Raw source datasets (especially orders.csv) are intentionally excluded from the public repository and production build.\n` +
        `No data was fabricated and existing verified aggregate datasets in public/data/ were NOT modified or overwritten.\n` +
        `The dashboard continues operating on the existing verified aggregate datasets until the missing private source file(s) are supplied.\n` +
        `Place all required files in ./data/raw (default) or pass the optional local path:\n` +
        `  ZIPPTO_RAW_DATA_DIR="/path/to/private/raw" npm run build:data\n` +
        `Required files: ${REQUIRED_INPUT_FILES.join(', ')}.`
    );
  }
}

type CityName = 'Bengaluru' | 'Mumbai' | 'Gurugram' | 'Hyderabad';
type ExperimentGroup = 'control' | 'free_delivery';

const CITY_ORDER: CityName[] = ['Bengaluru', 'Mumbai', 'Gurugram', 'Hyderabad'];

const CITY_ALIASES: Record<string, CityName> = {
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  gurugram: 'Gurugram',
  gurgaon: 'Gurugram',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
};

function normalizeCity(raw: string): { city: CityName; repaired: boolean } {
  const trimmed = raw.trim();
  const mapped = CITY_ALIASES[trimmed.toLowerCase()];
  if (!mapped) {
    throw new Error(`Unknown city value in raw orders: "${raw}"`);
  }
  return { city: mapped, repaired: raw !== mapped };
}

/**
 * Convert raw timestamp string to IST calendar date (YYYY-MM-DD) and hour (0-23).
 * Timestamps ending in 'Z' are UTC and shifted by +05:30 to IST.
 * Non-'Z' timestamps are already IST local strings.
 */
function parseTimestampToIst(raw: string): { date: string; hour: number; isUtc: boolean } {
  const trimmed = raw.trim();
  if (trimmed.endsWith('Z')) {
    const ms = Date.parse(trimmed);
    if (Number.isNaN(ms)) throw new Error(`Invalid UTC timestamp: "${raw}"`);
    const ist = new Date(ms + IST_OFFSET_MS);
    const yyyy = ist.getUTCFullYear();
    const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(ist.getUTCDate()).padStart(2, '0');
    return {
      date: `${yyyy}-${mm}-${dd}`,
      hour: ist.getUTCHours(),
      isUtc: true,
    };
  }
  // Expected format: "YYYY-MM-DD HH:MM:SS"
  const datePart = trimmed.slice(0, 10);
  const hourStr = trimmed.slice(11, 13);
  const hourPart = /^\d{2}$/.test(hourStr) ? Number(hourStr) : NaN;
  if (!isValidIsoCalendarDate(datePart) || !Number.isInteger(hourPart) || hourPart < 0 || hourPart > 23) {
    throw new Error(`Invalid IST timestamp: "${raw}"`);
  }
  return { date: datePart, hour: hourPart, isUtc: false };
}

function getMondayStart(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay();
  const diff = (day + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

function weekDiff(weekStartA: string, weekStartB: string): number {
  const a = new Date(`${weekStartA}T00:00:00Z`).getTime();
  const b = new Date(`${weekStartB}T00:00:00Z`).getTime();
  return Math.round((b - a) / (7 * DAY_MS));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function isValidIsoCalendarDate(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseStrictBoolean(raw: string, field: string, ctx: string): boolean {
  const norm = raw.trim().toLowerCase();
  if (norm === 'true') return true;
  if (norm === 'false') return false;
  throw new Error(`Invalid boolean "${raw}" for "${field}" in ${ctx} (expected true/false)`);
}

function parseFiniteNumber(raw: string, field: string, ctx: string): number {
  const trimmed = raw.trim();
  if (trimmed === '') throw new Error(`Missing numeric value for "${field}" in ${ctx}`);
  const n = Number(trimmed);
  if (!Number.isFinite(n)) throw new Error(`Invalid numeric value "${raw}" for "${field}" in ${ctx}`);
  return n;
}

export function parseCsvWithPapa(filePath: string): Array<Record<string, string>> {
  const text = fs.readFileSync(filePath, 'utf8');
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    dynamicTyping: false,
    transformHeader: (h) => h.trim(),
    transform: (v) => v.trim(),
  });
  if (parsed.errors.length > 0) {
    const first = parsed.errors[0];
    throw new Error(
      `CSV parse error in ${path.basename(filePath)} (row ${first.row ?? '?'}): ${first.message}`
    );
  }
  return parsed.data;
}

interface SufficientStat {
  sum: number;
  sumSq: number;
}

interface CityGroupAccumulator {
  city: CityName;
  experiment_group: ExperimentGroup;
  users: number;
  activeNightUsers: number;
  repeatNightUsers: number;
  night_orders: SufficientStat;
  day_orders: SufficientStat;
  pre_orders: SufficientStat;
  cm_all: SufficientStat;
  cm_night: SufficientStat;
  nightFrequencyBuckets: {
    '1': number;
    '2-3': number;
    '4-6': number;
    '7+': number;
  };
}

function createAccumulator(city: CityName, experiment_group: ExperimentGroup): CityGroupAccumulator {
  return {
    city,
    experiment_group,
    users: 0,
    activeNightUsers: 0,
    repeatNightUsers: 0,
    night_orders: { sum: 0, sumSq: 0 },
    day_orders: { sum: 0, sumSq: 0 },
    pre_orders: { sum: 0, sumSq: 0 },
    cm_all: { sum: 0, sumSq: 0 },
    cm_night: { sum: 0, sumSq: 0 },
    nightFrequencyBuckets: { '1': 0, '2-3': 0, '4-6': 0, '7+': 0 },
  };
}

interface DeliveredOrder {
  order_id: string;
  customer_id: string;
  store_id: string;
  city: CityName;
  date: string;
  hour: number;
  daypart: 'day' | 'night';
  since_launch: boolean;
  experiment_group: ExperimentGroup;
  gmv: number;
  refund_amt: number;
  net_revenue: number;
  rider_cost: number;
  packaging: number;
  on_time: number;
  delivered_minutes: number;
  promised_minutes: number;
}

async function run() {
  const startMs = Date.now();
  const { rawDir: RAW_DIR, outDir: OUT_DIR, fixtureMode, checkOnly } = resolvePipelineConfig();

  // Safety guard: never allow synthetic fixture runs to overwrite public/data/
  if (fixtureMode && !checkOnly && path.resolve(OUT_DIR) === path.resolve(DEFAULT_OUT_DIR)) {
    throw new Error(
      'Refusing to write synthetic fixture output into public/data/.\n' +
        'Pass a separate --out-dir=/tmp/zippto-fixture-out (or ZIPPTO_OUT_DIR) when using --fixture.'
    );
  }

  // Pre-flight check: fail cleanly BEFORE touching any output directory or existing aggregates
  validateRequiredInputs(RAW_DIR);

  if (checkOnly) {
    console.log(
      `Raw-data rebuild available — all ${REQUIRED_INPUT_FILES.length} required input files found in "${RAW_DIR}".`
    );
    return;
  }

  // Stage all outputs in a temporary directory; promote to OUT_DIR only after validation succeeds
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zippto-build-stage-'));

  try {
  // 1. Load reference dimensions & cost sheet
  const costSheet = JSON.parse(fs.readFileSync(path.join(RAW_DIR, 'cost_sheet.json'), 'utf8')) as {
    gross_margin_on_goods: number;
    packaging_cost_per_order: number;
    night_store_cost_per_store_per_night_inr: number;
    notes: string;
  };

  const hourlyRows = parseCsvWithPapa(path.join(RAW_DIR, 'cost_rider_by_hour.csv'));
  const riderCostByHour = new Map<number, number>();
  for (let i = 0; i < hourlyRows.length; i += 1) {
    const r = hourlyRows[i];
    const ctx = `cost_rider_by_hour.csv row ${i + 2}`;
    const hour = parseFiniteNumber(r.hour ?? '', 'hour', ctx);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      throw new Error(`Invalid hour ${hour} in ${ctx} (expected integer 0..23)`);
    }
    if (riderCostByHour.has(hour)) {
      throw new Error(`Duplicate hour ${hour} in ${ctx}`);
    }
    const cost = parseFiniteNumber(r.rider_cost_per_order ?? '', 'rider_cost_per_order', ctx);
    if (cost < 0) throw new Error(`Negative rider cost ${cost} in ${ctx}`);
    riderCostByHour.set(hour, cost);
  }

  const storeRows = parseCsvWithPapa(path.join(RAW_DIR, 'stores.csv'));
  const storeCityMap = new Map<string, CityName>();
  const nightEnabledByCity = new Map<CityName, number>();
  for (const c of CITY_ORDER) nightEnabledByCity.set(c, 0);
  for (let i = 0; i < storeRows.length; i += 1) {
    const r = storeRows[i];
    const ctx = `stores.csv row ${i + 2}`;
    const storeId = (r.store_id ?? '').trim();
    if (!storeId) throw new Error(`Missing store_id in ${ctx}`);
    if (storeCityMap.has(storeId)) throw new Error(`Duplicate store_id "${storeId}" in ${ctx}`);
    const c = normalizeCity(r.city ?? '').city;
    storeCityMap.set(storeId, c);
    if (parseStrictBoolean(r.night_enabled ?? '', 'night_enabled', ctx)) {
      nightEnabledByCity.set(c, (nightEnabledByCity.get(c) ?? 0) + 1);
    }
  }

  // 2. Load customers & experiment assignments
  const customerCity = new Map<string, CityName>();
  const customerRows = parseCsvWithPapa(path.join(RAW_DIR, 'customers.csv'));
  for (let i = 0; i < customerRows.length; i += 1) {
    const r = customerRows[i];
    const ctx = `customers.csv row ${i + 2}`;
    const cid = (r.customer_id ?? '').trim();
    if (!cid) throw new Error(`Missing customer_id in ${ctx}`);
    if (customerCity.has(cid)) throw new Error(`Duplicate customer_id "${cid}" in ${ctx}`);
    customerCity.set(cid, normalizeCity(r.city ?? '').city);
  }

  const customerGroup = new Map<string, ExperimentGroup>();
  const assignmentRows = parseCsvWithPapa(path.join(RAW_DIR, 'experiment_assignment.csv'));
  for (let i = 0; i < assignmentRows.length; i += 1) {
    const r = assignmentRows[i];
    const ctx = `experiment_assignment.csv row ${i + 2}`;
    const cid = (r.customer_id ?? '').trim();
    if (!cid) throw new Error(`Missing customer_id in ${ctx}`);
    if (customerGroup.has(cid)) throw new Error(`Duplicate assignment for "${cid}" in ${ctx}`);
    const grp = (r.experiment_group ?? '').trim() as ExperimentGroup;
    if (grp !== 'control' && grp !== 'free_delivery') {
      throw new Error(`Invalid experiment group "${r.experiment_group}" for ${cid} in ${ctx}`);
    }
    customerGroup.set(cid, grp);
  }

  // 3. Stream raw orders.csv via PapaParse — handles quoted fields, escaped quotes, and newlines
  let rawRows = 0;
  let utcRows = 0;
  let duplicateRowsRemoved = 0;
  let duplicateRefundRows = 0;
  let cityAliasRepairs = 0;
  let testRowsExcluded = 0;
  let cancelledRowsExcluded = 0;
  let refundRowsRaw = 0;

  const seenOrderIds = new Set<string>();
  const refundsByOrderId = new Map<string, number>();
  const deliveredOrders: DeliveredOrder[] = [];

  await new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(path.join(RAW_DIR, 'orders.csv'), { encoding: 'utf8' });
    let failed = false;
    const fail = (err: unknown) => {
      if (failed) return;
      failed = true;
      stream.destroy();
      reject(err);
    };

    Papa.parse<Record<string, string>>(stream, {
      header: true,
      skipEmptyLines: 'greedy',
      dynamicTyping: false,
      transformHeader: (h) => h.trim(),
      step: (result) => {
        if (failed) return;
        try {
          if (result.errors.length > 0) {
            throw new Error(
              `CSV parse error in orders.csv row ${rawRows + 2}: ${result.errors[0].message}`
            );
          }
          const row = result.data;
          rawRows += 1;
          const ctx = `orders.csv row ${rawRows + 1}`;
          const orderId = (row.order_id ?? '').trim();
          const createdAt = row.created_at ?? '';
          const status = (row.status ?? '').trim();
          const isTest = parseStrictBoolean(row.is_test ?? '', 'is_test', ctx);

          // Track raw UTC count before deduplication (matches Q11 definition)
          const { date, hour, isUtc } = parseTimestampToIst(createdAt);
          if (isUtc) utcRows += 1;

          // Deduplicate strictly by order_id (keep first occurrence)
          if (seenOrderIds.has(orderId)) {
            duplicateRowsRemoved += 1;
            if (status === 'REFUNDED') duplicateRefundRows += 1;
            return;
          }
          seenOrderIds.add(orderId);

          const { city, repaired } = normalizeCity(row.city ?? '');
          if (repaired) cityAliasRepairs += 1;

          if (status === 'REFUNDED') {
            refundRowsRaw += 1;
            if (isTest) {
              testRowsExcluded += 1;
              return;
            }
            const origId = orderId.endsWith('-R') ? orderId.slice(0, -2) : orderId;
            const amt = Math.abs(parseFiniteNumber(row.gmv ?? '0', 'gmv', ctx));
            refundsByOrderId.set(origId, (refundsByOrderId.get(origId) ?? 0) + amt);
            return;
          }

          if (isTest) {
            testRowsExcluded += 1;
            return;
          }

          if (status !== 'DELIVERED') {
            cancelledRowsExcluded += 1;
            return;
          }

          const customerId = (row.customer_id ?? '').trim();
          const storeId = (row.store_id ?? '').trim();
          const expectedStoreCity = storeCityMap.get(storeId);
          if (!expectedStoreCity) {
            throw new Error(`Unknown store_id "${storeId}" in ${ctx}`);
          }
          if (expectedStoreCity !== city) {
            throw new Error(
              `Store-to-city mismatch for "${storeId}" in ${ctx}: order="${city}", store="${expectedStoreCity}"`
            );
          }

          const gmv = parseFiniteNumber(row.gmv ?? '', 'gmv', ctx);
          const discount = parseFiniteNumber(row.discount ?? '', 'discount', ctx);
          const deliveryFee = parseFiniteNumber(row.delivery_fee ?? '', 'delivery_fee', ctx);
          const promisedMinutes = parseFiniteNumber(row.promised_minutes ?? '', 'promised_minutes', ctx);
          const deliveredMinutes = parseFiniteNumber(row.delivered_minutes ?? '', 'delivered_minutes', ctx);
          if (gmv < 0 || discount < 0 || deliveryFee < 0 || promisedMinutes < 0 || deliveredMinutes < 0) {
            throw new Error(`Negative numeric value in ${ctx}`);
          }

          const expGroup = customerGroup.get(customerId);
          if (!expGroup) {
            throw new Error(`Missing experiment assignment for customer ${customerId} in ${ctx}`);
          }

          const riderCost = riderCostByHour.get(hour);
          if (riderCost === undefined) {
            throw new Error(`Missing rider cost for hour ${hour} in ${ctx}`);
          }

          const netRevenue = costSheet.gross_margin_on_goods * (gmv - discount) + deliveryFee;
          const packaging = costSheet.packaging_cost_per_order;
          const daypart: 'day' | 'night' = hour < 4 ? 'night' : 'day';
          const sinceLaunch = date >= LAUNCH_DATE;
          const onTime = deliveredMinutes <= promisedMinutes ? 1 : 0;

          deliveredOrders.push({
            order_id: orderId,
            customer_id: customerId,
            store_id: storeId,
            city,
            date,
            hour,
            daypart,
            since_launch: sinceLaunch,
            experiment_group: expGroup,
            gmv,
            refund_amt: 0,
            net_revenue: netRevenue,
            rider_cost: riderCost,
            packaging,
            on_time: onTime,
            delivered_minutes: deliveredMinutes,
            promised_minutes: promisedMinutes,
          });
        } catch (err) {
          fail(err);
        }
      },
      complete: () => {
        if (!failed) resolve();
      },
      error: (err) => fail(err),
    });
  });

  // 4. Link refunds back to original delivered orders
  const deliveredOrderMap = new Map<string, DeliveredOrder>();
  for (const o of deliveredOrders) deliveredOrderMap.set(o.order_id, o);

  let linkedRefundCount = 0;
  let unlinkedRefundCount = 0;
  for (const [origId, amt] of refundsByOrderId.entries()) {
    const target = deliveredOrderMap.get(origId);
    if (target) {
      target.refund_amt += amt;
      linkedRefundCount += 1;
    } else {
      unlinkedRefundCount += 1;
    }
  }

  // 5. Aggregate daily_store.csv AND hourly_city.csv AND per-user experiment stats
  const dailyMap = new Map<
    string,
    {
      date: string;
      store_id: string;
      city: CityName;
      daypart: 'day' | 'night';
      experiment_group: ExperimentGroup;
      orders: number;
      gmv: number;
      refunds: number;
      net_revenue: number;
      rider_cost: number;
      packaging: number;
      on_time: number;
    }
  >();

  const hourlyMap = new Map<
    string,
    {
      date: string;
      city: CityName;
      hour: number;
      orders: number;
      gmv: number;
      refunds: number;
      net_revenue: number;
      rider_cost: number;
      packaging: number;
      on_time: number;
    }
  >();

  const userStats = new Map<
    string,
    { night_orders: number; day_orders: number; pre_orders: number; cm_all: number; cm_night: number }
  >();
  for (const cid of customerGroup.keys()) {
    userStats.set(cid, { night_orders: 0, day_orders: 0, pre_orders: 0, cm_all: 0, cm_night: 0 });
  }

  // Track night user order weeks for cohort retention (all-city & per-city)
  const userNightWeeks = new Map<string, { city: CityName; weeks: Set<string> }>();

  let postLaunchNightDeliveredSum = 0;
  let postLaunchDayDeliveredSum = 0;
  let nightDeliveryMinsSum = 0;
  let dayDeliveryMinsSum = 0;

  for (const o of deliveredOrders) {
    // Daily store aggregate
    const dKey = `${o.date}|${o.store_id}|${o.city}|${o.daypart}|${o.experiment_group}`;
    let dBucket = dailyMap.get(dKey);
    if (!dBucket) {
      dBucket = {
        date: o.date,
        store_id: o.store_id,
        city: o.city,
        daypart: o.daypart,
        experiment_group: o.experiment_group,
        orders: 0,
        gmv: 0,
        refunds: 0,
        net_revenue: 0,
        rider_cost: 0,
        packaging: 0,
        on_time: 0,
      };
      dailyMap.set(dKey, dBucket);
    }
    dBucket.orders += 1;
    dBucket.gmv += o.gmv;
    dBucket.refunds += o.refund_amt;
    dBucket.net_revenue += o.net_revenue;
    dBucket.rider_cost += o.rider_cost;
    dBucket.packaging += o.packaging;
    dBucket.on_time += o.on_time;

    // Hourly city aggregate
    const hKey = `${o.date}|${o.city}|${String(o.hour).padStart(2, '0')}`;
    let hBucket = hourlyMap.get(hKey);
    if (!hBucket) {
      hBucket = {
        date: o.date,
        city: o.city,
        hour: o.hour,
        orders: 0,
        gmv: 0,
        refunds: 0,
        net_revenue: 0,
        rider_cost: 0,
        packaging: 0,
        on_time: 0,
      };
      hourlyMap.set(hKey, hBucket);
    }
    hBucket.orders += 1;
    hBucket.gmv += o.gmv;
    hBucket.refunds += o.refund_amt;
    hBucket.net_revenue += o.net_revenue;
    hBucket.rider_cost += o.rider_cost;
    hBucket.packaging += o.packaging;
    hBucket.on_time += o.on_time;

    // Per-user experiment stats (before fixed night store overhead)
    const u = userStats.get(o.customer_id)!;
    const orderCm = o.net_revenue - o.rider_cost - o.packaging;
    if (!o.since_launch) {
      u.pre_orders += 1;
    } else {
      u.cm_all += orderCm;
      if (o.daypart === 'night') {
        u.night_orders += 1;
        u.cm_night += orderCm;
        postLaunchNightDeliveredSum += 1;
        nightDeliveryMinsSum += o.delivered_minutes;

        const wk = getMondayStart(o.date);
        let nw = userNightWeeks.get(o.customer_id);
        if (!nw) {
          nw = { city: customerCity.get(o.customer_id) ?? o.city, weeks: new Set() };
          userNightWeeks.set(o.customer_id, nw);
        }
        nw.weeks.add(wk);
      } else {
        u.day_orders += 1;
        postLaunchDayDeliveredSum += 1;
        dayDeliveryMinsSum += o.delivered_minutes;
      }
    }
  }

  // 6. Collapse 42,000 user rows into compact city × treatment sufficient statistics
  const expAccum = new Map<string, CityGroupAccumulator>();
  for (const city of CITY_ORDER) {
    for (const grp of ['control', 'free_delivery'] as ExperimentGroup[]) {
      expAccum.set(`${city}|${grp}`, createAccumulator(city, grp));
    }
  }

  for (const [cid, grp] of customerGroup.entries()) {
    const city = customerCity.get(cid);
    if (!city) throw new Error(`Missing city for customer ${cid}`);
    const u = userStats.get(cid)!;
    // Preserve full floating-point precision before sum and sumSq accumulation
    // so Welch–Satterthwaite variances have zero pre-aggregation rounding bias
    const cmAll = u.cm_all;
    const cmNight = u.cm_night;
    const acc = expAccum.get(`${city}|${grp}`)!;

    acc.users += 1;
    if (u.night_orders > 0) {
      acc.activeNightUsers += 1;
      if (u.night_orders >= 2) acc.repeatNightUsers += 1;
      if (u.night_orders === 1) acc.nightFrequencyBuckets['1'] += 1;
      else if (u.night_orders <= 3) acc.nightFrequencyBuckets['2-3'] += 1;
      else if (u.night_orders <= 6) acc.nightFrequencyBuckets['4-6'] += 1;
      else acc.nightFrequencyBuckets['7+'] += 1;
    }

    acc.night_orders.sum += u.night_orders;
    acc.night_orders.sumSq += u.night_orders * u.night_orders;
    acc.day_orders.sum += u.day_orders;
    acc.day_orders.sumSq += u.day_orders * u.day_orders;
    acc.pre_orders.sum += u.pre_orders;
    acc.pre_orders.sumSq += u.pre_orders * u.pre_orders;
    acc.cm_all.sum += cmAll;
    acc.cm_all.sumSq += cmAll * cmAll;
    acc.cm_night.sum += cmNight;
    acc.cm_night.sumSq += cmNight * cmNight;
  }

  // 7. Compute weekly cohort retention (night users starting by week of 2026-10-19)
  const MAX_COHORT_START = '2026-10-19';
  const retentionByScope: Record<
    string,
    Array<{ weeksLater: number; label: string; cohortSize: number; retainedUsers: number; retentionPct: number }>
  > = {};

  const scopes: Array<{ key: string; cityFilter: CityName | null }> = [
    { key: 'all', cityFilter: null },
    ...CITY_ORDER.map((c) => ({ key: c, cityFilter: c })),
  ];

  for (const scope of scopes) {
    const cohorts: Array<{ firstWeek: string; weeks: Set<string> }> = [];
    for (const entry of userNightWeeks.values()) {
      if (scope.cityFilter && entry.city !== scope.cityFilter) continue;
      const sortedWeeks = Array.from(entry.weeks).sort();
      const firstWeek = sortedWeeks[0];
      if (firstWeek <= MAX_COHORT_START) {
        cohorts.push({ firstWeek, weeks: entry.weeks });
      }
    }
    const n = cohorts.length;
    const series = [];
    for (let k = 0; k <= 4; k += 1) {
      let retained = 0;
      for (const c of cohorts) {
        for (const w of c.weeks) {
          if (weekDiff(c.firstWeek, w) === k) {
            retained += 1;
            break;
          }
        }
      }
      series.push({
        weeksLater: k,
        label: `Week ${k}`,
        cohortSize: n,
        retainedUsers: retained,
        retentionPct: n > 0 ? round2((100 * retained) / n) : 0,
      });
    }
    retentionByScope[scope.key] = series;
  }

  // 8. Reconcile generated aggregates against verified benchmarks BEFORE writing
  const allDaily = Array.from(dailyMap.values()).sort((a, b) =>
    `${a.date}|${a.store_id}|${a.daypart}|${a.experiment_group}`.localeCompare(
      `${b.date}|${b.store_id}|${b.daypart}|${b.experiment_group}`
    )
  );
  const allHourly = Array.from(hourlyMap.values()).sort((a, b) =>
    `${a.date}|${a.city}|${String(a.hour).padStart(2, '0')}`.localeCompare(
      `${b.date}|${b.city}|${String(b.hour).padStart(2, '0')}`
    )
  );

  let plNightN = 0, plNightGmv = 0, plNightRef = 0, plNightNr = 0, plNightRc = 0, plNightPk = 0, plNightOt = 0;
  let plDayN = 0, plDayGmv = 0, plDayRef = 0, plDayNr = 0, plDayRc = 0, plDayPk = 0, plDayOt = 0;
  for (const r of allDaily) {
    if (r.date < LAUNCH_DATE) continue;
    if (r.daypart === 'night') {
      plNightN += r.orders; plNightGmv += r.gmv; plNightRef += r.refunds;
      plNightNr += r.net_revenue; plNightRc += r.rider_cost; plNightPk += r.packaging; plNightOt += r.on_time;
    } else {
      plDayN += r.orders; plDayGmv += r.gmv; plDayRef += r.refunds;
      plDayNr += r.net_revenue; plDayRc += r.rider_cost; plDayPk += r.packaging; plDayOt += r.on_time;
    }
  }

  const totalNightStores = Array.from(nightEnabledByCity.values()).reduce((a, b) => a + b, 0);
  const postLaunchDays = fixtureMode
    ? Math.max(1, new Set(allDaily.filter((r) => r.date >= LAUNCH_DATE).map((r) => r.date)).size)
    : 56;
  const fixedCost = totalNightStores * postLaunchDays * costSheet.night_store_cost_per_store_per_night_inr;

  const hourlyTotalOrders = allHourly.reduce((s, r) => s + r.orders, 0);
  const expCells = Array.from(expAccum.values());
  const totalExpUsers = expCells.reduce((s, c) => s + c.users, 0);
  const totalActive = expCells.reduce((s, c) => s + c.activeNightUsers, 0);
  const totalRepeat = expCells.reduce((s, c) => s + c.repeatNightUsers, 0);
  const ctrlUsers = expCells.filter((c) => c.experiment_group === 'control').reduce((s, c) => s + c.users, 0);
  const ctrlNight = expCells.filter((c) => c.experiment_group === 'control').reduce((s, c) => s + c.night_orders.sum, 0);
  const freeUsers = expCells.filter((c) => c.experiment_group === 'free_delivery').reduce((s, c) => s + c.users, 0);
  const freeNight = expCells.filter((c) => c.experiment_group === 'free_delivery').reduce((s, c) => s + c.night_orders.sum, 0);

  // Structural reconciliation checks (always enforced — both fixture & production)
  assert.equal(hourlyTotalOrders, deliveredOrders.length, 'Hourly aggregate order total mismatch');
  assert.equal(
    allDaily.reduce((s, r) => s + r.orders, 0),
    deliveredOrders.length,
    'Daily aggregate order total mismatch'
  );
  assert.equal(totalExpUsers, customerGroup.size, 'Experiment users count mismatch');
  assert.equal(ctrlNight + freeNight, plNightN, 'Experiment post-launch night orders mismatch');

  // Production-only verified benchmark assertions
  if (!fixtureMode) {
    assert.equal(deliveredOrders.length, 316981, 'Delivered orders benchmark mismatch');
    assert.equal(duplicateRowsRemoved, 3702, 'Duplicate rows removed benchmark mismatch');
    assert.equal(duplicateRefundRows, 123, 'Duplicate refund rows benchmark mismatch');
    assert.equal(utcRows, 102224, 'UTC raw rows benchmark mismatch');
    assert.equal(allDaily.length, 8064, 'daily_store row count mismatch');
    assert.equal(plNightN, 29343, 'Post-launch night orders mismatch');
    assert.equal(plDayN, 144383, 'Post-launch day orders mismatch');
    assert.equal(round2((100 * plNightN) / (plNightN + plDayN)), 16.89, 'Night share % mismatch');
    assert.equal(round2(plNightGmv / plNightN), 475.08, 'Night AOV mismatch');
    assert.equal(round2(plDayGmv / plDayN), 575.3, 'Day AOV mismatch');
    assert.equal(round2((100 * plNightOt) / plNightN), 80.31, 'Night on-time % mismatch');
    assert.equal(round2((100 * plDayOt) / plDayN), 66.58, 'Day on-time % mismatch');
    assert.equal(round2((plNightNr - plNightRc - plNightPk - fixedCost) / plNightN), -21.52, 'Night CM/order mismatch');
    assert.equal(round2((plDayNr - plDayRc - plDayPk) / plDayN), 97.17, 'Day CM/order mismatch');
    assert.equal(round2((100 * plNightRef) / plNightGmv), 2.72, 'Night refund % mismatch');
    assert.equal(round2((100 * plDayRef) / plDayGmv), 1.81, 'Day refund % mismatch');
    assert.equal(totalExpUsers, 42000, 'Experiment users mismatch');
    assert.equal(totalActive, 8968, 'Active night users mismatch');
    assert.equal(totalRepeat, 7687, 'Repeat night users mismatch');
    assert.equal(round2((100 * totalRepeat) / totalActive), 85.72, 'Repeat rate mismatch');
    assert.equal(round2(100 * ((freeNight / freeUsers) / (ctrlNight / ctrlUsers) - 1)), 14.85, 'Lift mismatch');
  }

  // 9. Write compact derived files to staging directory first
  const dailyCsvLines = [
    'date,store_id,city,daypart,experiment_group,orders,gmv,refunds,net_revenue,rider_cost,packaging,on_time',
    ...allDaily.map((r) =>
      [
        r.date,
        r.store_id,
        r.city,
        r.daypart,
        r.experiment_group,
        r.orders,
        round2(r.gmv),
        round2(r.refunds),
        round2(r.net_revenue),
        round2(r.rider_cost),
        round2(r.packaging),
        r.on_time,
      ].join(',')
    ),
  ];
  fs.writeFileSync(path.join(stageDir, 'daily_store.csv'), `${dailyCsvLines.join('\n')}\n`, 'utf8');

  const hourlyCsvLines = [
    'date,city,hour,orders,gmv,refunds,net_revenue,rider_cost,packaging,on_time',
    ...allHourly.map((r) =>
      [
        r.date,
        r.city,
        r.hour,
        r.orders,
        round2(r.gmv),
        round2(r.refunds),
        round2(r.net_revenue),
        round2(r.rider_cost),
        round2(r.packaging),
        r.on_time,
      ].join(',')
    ),
  ];
  fs.writeFileSync(path.join(stageDir, 'hourly_city.csv'), `${hourlyCsvLines.join('\n')}\n`, 'utf8');

  fs.writeFileSync(
    path.join(stageDir, 'experiment_summary.json'),
    JSON.stringify(
      {
        version: '1.0',
        grain: 'city × experiment_group sufficient statistics (no user-level PII)',
        postLaunchStart: LAUNCH_DATE,
        postLaunchDays,
        cells: expCells,
      },
      null,
      2
    ),
    'utf8'
  );

  fs.writeFileSync(
    path.join(stageDir, 'weekly_retention.json'),
    JSON.stringify(
      {
        version: '1.0',
        cohortCutoffWeek: MAX_COHORT_START,
        notes: 'Night users whose first post-launch night order occurred on or before the week of 19 Oct 2026.',
        seriesByCity: retentionByScope,
      },
      null,
      2
    ),
    'utf8'
  );

  const auditSummary = {
    version: '1.0',
    sourceLabel: fixtureMode
      ? 'Synthetic fixture run (scripts/buildData.ts --fixture)'
      : 'Reproducible pipeline (scripts/buildData.ts)',
    rawRows,
    duplicateRowsRemoved,
    duplicateRefundRows,
    utcRowsConvertedToIst: utcRows,
    cityAliasRepairs,
    testRowsExcluded,
    cancelledRowsExcluded,
    refundRowsRaw,
    linkedRefundCount,
    unlinkedRefundCount,
    deliveredOrders16Weeks: deliveredOrders.length,
    dailyStoreRows: allDaily.length,
    hourlyCityRows: allHourly.length,
    experimentAssignedUsers: totalExpUsers,
    avgDeliveryMinutesNight:
      postLaunchNightDeliveredSum > 0
        ? Number((nightDeliveryMinsSum / postLaunchNightDeliveredSum).toFixed(1))
        : 0,
    avgDeliveryMinutesDay:
      postLaunchDayDeliveredSum > 0
        ? Number((dayDeliveryMinsSum / postLaunchDayDeliveredSum).toFixed(1))
        : 0,
    nightPromiseMinutes: 15,
    dayPromiseMinutes: 10,
  };
  fs.writeFileSync(path.join(stageDir, 'audit_summary.json'), JSON.stringify(auditSummary, null, 2), 'utf8');

  // Copy tiny dimension & cost files into staging
  fs.copyFileSync(path.join(RAW_DIR, 'stores.csv'), path.join(stageDir, 'stores.csv'));
  fs.copyFileSync(path.join(RAW_DIR, 'cost_rider_by_hour.csv'), path.join(stageDir, 'cost_rider_by_hour.csv'));
  fs.copyFileSync(path.join(RAW_DIR, 'cost_sheet.json'), path.join(stageDir, 'cost_sheet.json'));

  // 10. Promote validated files from staging to OUT_DIR
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const filename of fs.readdirSync(stageDir)) {
    fs.copyFileSync(path.join(stageDir, filename), path.join(OUT_DIR, filename));
  }

  const elapsedMs = Date.now() - startMs;
  console.log(
    `Pipeline complete in ${elapsedMs}ms (${fixtureMode ? 'fixture mode' : 'all benchmarks reconciled'}) -> ${OUT_DIR}`
  );
  console.log(JSON.stringify(auditSummary, null, 2));
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  run().catch((err) => {
    console.error('Data pipeline failed:');
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
