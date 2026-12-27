import {
  CityAllocationBalance,
  CityExperimentRow,
  CityName,
  DailyStoreRow,
  ExperimentGroup,
  ExperimentGroupFilter,
  ExperimentGroupSummary,
  ExperimentSummaryCell,
  StoreDimension,
  SufficientStat,
  WeeklyExperimentPoint,
  WelchInference,
} from '../types/analytics';
import { CITY_ORDER, LAUNCH_DATE } from './constants';
import { getNightStoreCountMap } from './dailyStoreMetrics';
import { formatShortDate } from '../utils/format';
import {
  chiSquarePValue,
  holmBonferroniAdjust,
  studentTCritical,
  studentTTwoSidedPValue,
} from '../utils/stats';

export function filterExperimentCells(
  cells: ExperimentSummaryCell[],
  selectedCities: CityName[],
  experimentGroup: ExperimentGroupFilter = 'all'
): ExperimentSummaryCell[] {
  const citySet = new Set(selectedCities);
  return cells.filter(
    (c) =>
      citySet.has(c.city) &&
      (experimentGroup === 'all' || c.experiment_group === experimentGroup)
  );
}

function combineStat(cells: ExperimentSummaryCell[], key: keyof Pick<ExperimentSummaryCell, 'night_orders' | 'day_orders' | 'pre_orders' | 'cm_all' | 'cm_night'>): SufficientStat {
  let sum = 0;
  let sumSq = 0;
  for (const c of cells) {
    sum += c[key].sum;
    sumSq += c[key].sumSq;
  }
  return { sum, sumSq };
}

function sampleVariance(stat: SufficientStat, n: number): number {
  if (n <= 1) return 0;
  const ss = stat.sumSq - (stat.sum * stat.sum) / n;
  return Math.max(0, ss / (n - 1));
}

function summarizeGroupFromCells(
  cells: ExperimentSummaryCell[],
  group: ExperimentGroup
): ExperimentGroupSummary {
  const grpCells = cells.filter((c) => c.experiment_group === group);
  const n = grpCells.reduce((s, c) => s + c.users, 0);
  if (n === 0) {
    return {
      group,
      users: 0,
      nightOrders: 0,
      dayOrders: 0,
      preOrders: 0,
      activeNightUsers: 0,
      repeatNightUsers: 0,
      triedNightPct: 0,
      repeatRatePct: 0,
      nightPerUser: 0,
      nightVar: 0,
      dayPerUser: 0,
      totalPostPerUser: 0,
      prePerUser: 0,
      preVar: 0,
      cmAllPerUser: 0,
      cmAllVar: 0,
      cmNightPerUser: 0,
      cmNightVar: 0,
    };
  }

  const nightStat = combineStat(grpCells, 'night_orders');
  const dayStat = combineStat(grpCells, 'day_orders');
  const preStat = combineStat(grpCells, 'pre_orders');
  const cmAllStat = combineStat(grpCells, 'cm_all');
  const cmNightStat = combineStat(grpCells, 'cm_night');

  const activeNightUsers = grpCells.reduce((s, c) => s + c.activeNightUsers, 0);
  const repeatNightUsers = grpCells.reduce((s, c) => s + c.repeatNightUsers, 0);

  return {
    group,
    users: n,
    nightOrders: nightStat.sum,
    dayOrders: dayStat.sum,
    preOrders: preStat.sum,
    activeNightUsers,
    repeatNightUsers,
    triedNightPct: (100 * activeNightUsers) / n,
    repeatRatePct: activeNightUsers > 0 ? (100 * repeatNightUsers) / activeNightUsers : 0,
    nightPerUser: nightStat.sum / n,
    nightVar: sampleVariance(nightStat, n),
    dayPerUser: dayStat.sum / n,
    totalPostPerUser: (nightStat.sum + dayStat.sum) / n,
    prePerUser: preStat.sum / n,
    preVar: sampleVariance(preStat, n),
    cmAllPerUser: cmAllStat.sum / n,
    cmAllVar: sampleVariance(cmAllStat, n),
    cmNightPerUser: cmNightStat.sum / n,
    cmNightVar: sampleVariance(cmNightStat, n),
  };
}

/**
 * Exact Welch–Satterthwaite two-sample inference (Treatment − Control).
 * Uses intention-to-treat assigned-user denominators including zero-order users.
 */
export function computeWelchInference(
  meanTreat: number,
  varTreat: number,
  nTreat: number,
  meanCtrl: number,
  varCtrl: number,
  nCtrl: number,
  alpha = 0.05
): WelchInference {
  const diff = meanTreat - meanCtrl;
  if (nTreat < 2 || nCtrl < 2) {
    return {
      diff,
      se: 0,
      tStat: 0,
      df: 0,
      tCrit: 0,
      low: diff,
      high: diff,
      pValue: 1,
      significant: false,
      smd: 0,
      nTreatment: nTreat,
      nControl: nCtrl,
    };
  }

  const termA = varTreat / nTreat;
  const termB = varCtrl / nCtrl;
  const sumTerms = termA + termB;
  const se = Math.sqrt(sumTerms);
  const pooledSd = Math.sqrt((varTreat + varCtrl) / 2);
  const smd = pooledSd > 0 ? diff / pooledSd : 0;

  if (sumTerms === 0) {
    return {
      diff,
      se: 0,
      tStat: 0,
      df: nTreat + nCtrl - 2,
      tCrit: 0,
      low: diff,
      high: diff,
      pValue: 1,
      significant: false,
      smd,
      nTreatment: nTreat,
      nControl: nCtrl,
    };
  }

  const dfDenom = (termA * termA) / (nTreat - 1) + (termB * termB) / (nCtrl - 1);
  const df = dfDenom > 0 ? (sumTerms * sumTerms) / dfDenom : nTreat + nCtrl - 2;
  const tStat = diff / se;
  const tCrit = studentTCritical(df, alpha);
  const pValue = studentTTwoSidedPValue(tStat, df);

  return {
    diff,
    se,
    tStat,
    df,
    tCrit,
    low: diff - tCrit * se,
    high: diff + tCrit * se,
    pValue,
    significant: pValue < alpha,
    smd,
    nTreatment: nTreat,
    nControl: nCtrl,
  };
}

export function computeExperimentSummary(cells: ExperimentSummaryCell[]) {
  const control = summarizeGroupFromCells(cells, 'control');
  const free = summarizeGroupFromCells(cells, 'free_delivery');

  const totalUsers = control.users + free.users;
  const activeNightUsers = control.activeNightUsers + free.activeNightUsers;
  const repeatNightUsers = control.repeatNightUsers + free.repeatNightUsers;
  const totalNightOrders = control.nightOrders + free.nightOrders;

  const liftPct =
    control.nightPerUser > 0 ? 100 * (free.nightPerUser / control.nightPerUser - 1) : 0;

  const nightOrdersTest = computeWelchInference(
    free.nightPerUser,
    free.nightVar,
    free.users,
    control.nightPerUser,
    control.nightVar,
    control.users
  );

  const cmAllTest = computeWelchInference(
    free.cmAllPerUser,
    free.cmAllVar,
    free.users,
    control.cmAllPerUser,
    control.cmAllVar,
    control.users
  );

  const cmNightTest = computeWelchInference(
    free.cmNightPerUser,
    free.cmNightVar,
    free.users,
    control.cmNightPerUser,
    control.cmNightVar,
    control.users
  );

  const preOrdersBalanceTest = computeWelchInference(
    free.prePerUser,
    free.preVar,
    free.users,
    control.prePerUser,
    control.preVar,
    control.users
  );

  const [cmNightHolmPValue, cmAllHolmPValue] = holmBonferroniAdjust([
    cmNightTest.pValue,
    cmAllTest.pValue,
  ]);

  return {
    control,
    free,
    totalUsers,
    activeNightUsers,
    repeatNightUsers,
    totalNightOrders,
    overallTriedNightPct: totalUsers > 0 ? (100 * activeNightUsers) / totalUsers : 0,
    overallRepeatRatePct: activeNightUsers > 0 ? (100 * repeatNightUsers) / activeNightUsers : 0,
    avgNightOrdersPerActiveUser: activeNightUsers > 0 ? totalNightOrders / activeNightUsers : 0,
    liftPct,
    nightOrdersCi: nightOrdersTest,
    marginCi: cmAllTest,
    cmNightCi: cmNightTest,
    secondaryHolm: {
      familySize: 2,
      cmNightAdjustedP: cmNightHolmPValue,
      cmNightSignificant: cmNightHolmPValue < 0.05,
      cmAllAdjustedP: cmAllHolmPValue,
      cmAllSignificant: cmAllHolmPValue < 0.05,
    },
    preOrdersBalanceTest,
  };
}

/**
 * Pearson chi-square test of independence between city and treatment allocation.
 */
export function computeCityAllocationBalance(
  cells: ExperimentSummaryCell[],
  selectedCities: CityName[]
): CityAllocationBalance {
  const cities = CITY_ORDER.filter((c) => selectedCities.includes(c));
  const counts = cities
    .map((city) => {
      const ctrl = cells.find((c) => c.city === city && c.experiment_group === 'control');
      const free = cells.find((c) => c.city === city && c.experiment_group === 'free_delivery');
      const controlUsers = ctrl?.users ?? 0;
      const freeUsers = free?.users ?? 0;
      const totalUsers = controlUsers + freeUsers;
      return {
        city,
        controlUsers,
        freeUsers,
        totalUsers,
        freeSharePct: totalUsers > 0 ? (100 * freeUsers) / totalUsers : 0,
      };
    })
    .filter((r) => r.totalUsers > 0);

  const totalControl = counts.reduce((s, r) => s + r.controlUsers, 0);
  const totalFree = counts.reduce((s, r) => s + r.freeUsers, 0);
  const grandTotal = totalControl + totalFree;

  if (counts.length < 2 || grandTotal === 0) {
    return { rows: counts, chiSquare: 0, df: 0, pValue: 1, imbalanced: false };
  }

  let chiSquare = 0;
  for (const r of counts) {
    const expCtrl = (r.totalUsers * totalControl) / grandTotal;
    const expFree = (r.totalUsers * totalFree) / grandTotal;
    if (expCtrl > 0) chiSquare += ((r.controlUsers - expCtrl) ** 2) / expCtrl;
    if (expFree > 0) chiSquare += ((r.freeUsers - expFree) ** 2) / expFree;
  }

  const df = counts.length - 1;
  const pValue = chiSquarePValue(chiSquare, df);

  return {
    rows: counts,
    chiSquare,
    df,
    pValue,
    imbalanced: pValue < 0.05,
  };
}

export function computeNightOrderFrequencyBuckets(cells: ExperimentSummaryCell[]) {
  const buckets = [
    { key: '1' as const, label: '1 order', control: 0, free: 0 },
    { key: '2-3' as const, label: '2–3 orders', control: 0, free: 0 },
    { key: '4-6' as const, label: '4–6 orders', control: 0, free: 0 },
    { key: '7+' as const, label: '7+ orders', control: 0, free: 0 },
  ];

  for (const c of cells) {
    for (const b of buckets) {
      const count = c.nightFrequencyBuckets[b.key];
      if (c.experiment_group === 'control') b.control += count;
      else b.free += count;
    }
  }

  return buckets.map((b) => ({
    ...b,
    total: b.control + b.free,
  }));
}

export function computeCityExperimentBreakdown(
  cells: ExperimentSummaryCell[],
  selectedCities: CityName[]
): CityExperimentRow[] {
  const cities = CITY_ORDER.filter((c) => selectedCities.includes(c));
  const rawRows = cities
    .map((city) => {
      const cCells = cells.filter((c) => c.city === city);
      const ctrl = summarizeGroupFromCells(cCells, 'control');
      const free = summarizeGroupFromCells(cCells, 'free_delivery');
      const liftPct = ctrl.nightPerUser > 0 ? 100 * (free.nightPerUser / ctrl.nightPerUser - 1) : 0;

      const nightTest = computeWelchInference(
        free.nightPerUser,
        free.nightVar,
        free.users,
        ctrl.nightPerUser,
        ctrl.nightVar,
        ctrl.users
      );
      const preTest = computeWelchInference(
        free.prePerUser,
        free.preVar,
        free.users,
        ctrl.prePerUser,
        ctrl.preVar,
        ctrl.users
      );
      const cmTest = computeWelchInference(
        free.cmAllPerUser,
        free.cmAllVar,
        free.users,
        ctrl.cmAllPerUser,
        ctrl.cmAllVar,
        ctrl.users
      );
      const cmNightTest = computeWelchInference(
        free.cmNightPerUser,
        free.cmNightVar,
        free.users,
        ctrl.cmNightPerUser,
        ctrl.cmNightVar,
        ctrl.users
      );

      return {
        city,
        controlUsers: ctrl.users,
        freeUsers: free.users,
        controlNightPerUser: ctrl.nightPerUser,
        freeNightPerUser: free.nightPerUser,
        liftPct,
        nightDiff: nightTest.diff,
        nightPValue: nightTest.pValue,
        nightSignificant: nightTest.significant,
        controlTriedPct: ctrl.triedNightPct,
        freeTriedPct: free.triedNightPct,
        controlPrePerUser: ctrl.prePerUser,
        freePrePerUser: free.prePerUser,
        prePValue: preTest.pValue,
        controlTotalPostPerUser: ctrl.totalPostPerUser,
        freeTotalPostPerUser: free.totalPostPerUser,
        controlCmPerUser: ctrl.cmAllPerUser,
        freeCmPerUser: free.cmAllPerUser,
        cmDiff: cmTest.diff,
        cmPValue: cmTest.pValue,
        controlCmNightPerUser: ctrl.cmNightPerUser,
        freeCmNightPerUser: free.cmNightPerUser,
        cmNightDiff: cmNightTest.diff,
        cmNightPValue: cmNightTest.pValue,
      };
    })
    .filter((r) => r.controlUsers + r.freeUsers > 0);

  // Holm–Bonferroni across all displayed secondary city-level financial margin tests (m = 2 × cities).
  const secondaryRawPs = rawRows.flatMap((r) => [r.cmNightPValue, r.cmPValue]);
  const secondaryAdjustedPs = holmBonferroniAdjust(secondaryRawPs);

  return rawRows.map((r, idx) => ({
    ...r,
    cmNightHolmPValue: secondaryAdjustedPs[idx * 2],
    cmHolmPValue: secondaryAdjustedPs[idx * 2 + 1],
  }));
}

/**
 * Counterfactual rollout scenario: if every assigned user in the city behaved
 * like the control group (₹25 night delivery fee) over the full 8-week post-launch period.
 * Uses night-enabled store counts derived strictly from stores.csv (no hardcoded fallbacks).
 */
export function computeControlFeeScenario(
  cells: ExperimentSummaryCell[],
  selectedCities: CityName[],
  stores: StoreDimension[],
  nightStoreCostPerStoreNight: number,
  postLaunchDays = 56
) {
  const nightStoreMap = getNightStoreCountMap(stores);
  const cities = CITY_ORDER.filter((c) => selectedCities.includes(c));

  return cities.map((city) => {
    const ctrl = cells.find((c) => c.city === city && c.experiment_group === 'control');
    const free = cells.find((c) => c.city === city && c.experiment_group === 'free_delivery');
    const ctrlUsers = ctrl?.users ?? 0;
    const freeUsers = free?.users ?? 0;
    const totalUsers = ctrlUsers + freeUsers;

    const ctrlNightOrders = ctrl?.night_orders.sum ?? 0;
    const ctrlCmNight = ctrl?.cm_night.sum ?? 0;
    const actualCmNight = ctrlCmNight + (free?.cm_night.sum ?? 0);

    const nightStores = nightStoreMap[city] ?? 0;
    const storeNights = nightStores * postLaunchDays;
    const fixedCost = storeNights * nightStoreCostPerStoreNight;

    const varCmPerCtrlOrder = ctrlNightOrders > 0 ? ctrlCmNight / ctrlNightOrders : 0;
    const projectedOrders = ctrlUsers > 0 ? (ctrlNightOrders / ctrlUsers) * totalUsers : 0;
    const projectedCmBeforeStore = ctrlUsers > 0 ? (ctrlCmNight / ctrlUsers) * totalUsers : 0;
    const projectedMargin8Weeks = projectedCmBeforeStore - fixedCost;
    const breakevenOrdersPerStoreNight =
      varCmPerCtrlOrder > 0 ? nightStoreCostPerStoreNight / varCmPerCtrlOrder : null;
    const projectedOrdersPerStoreNight = storeNights > 0 ? projectedOrders / storeNights : 0;
    const actualMargin8Weeks = actualCmNight - fixedCost;

    return {
      city,
      nightStores,
      actualMargin8Weeks,
      scenarioMargin8Weeks: projectedMargin8Weeks,
      deltaMargin: projectedMargin8Weeks - actualMargin8Weeks,
      breakevenOrdersPerStoreNight,
      scenarioOrdersPerStoreNight: projectedOrdersPerStoreNight,
      projectedOrders,
      varCmPerCtrlOrder,
    };
  });
}

function getMondayStartIso(isoDate: string): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  const day = dt.getUTCDay();
  const diff = (day + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - diff);
  return dt.toISOString().slice(0, 10);
}

/**
 * Weekly post-launch treatment-vs-control comparison to inspect potential novelty effects.
 * Combines weekly aggregate night orders/variable CM from daily_store.csv with fixed
 * randomized assigned-user counts from experiment_summary.json.
 * Note: daily_store.csv does NOT store user-level weekly variance (sumSq), so weekly
 * Welch CIs and p-values cannot be computed honestly from public aggregates.
 */
export function computeWeeklyExperimentComparison(
  dailyStoreRows: DailyStoreRow[],
  experimentCells: ExperimentSummaryCell[],
  selectedCities: CityName[]
): WeeklyExperimentPoint[] {
  const citySet = new Set(selectedCities);
  const ctrlUsers = experimentCells
    .filter((c) => citySet.has(c.city) && c.experiment_group === 'control')
    .reduce((s, c) => s + c.users, 0);
  const freeUsers = experimentCells
    .filter((c) => citySet.has(c.city) && c.experiment_group === 'free_delivery')
    .reduce((s, c) => s + c.users, 0);

  if (ctrlUsers === 0 || freeUsers === 0) return [];

  const buckets = new Map<
    string,
    { ctrlOrd: number; freeOrd: number; ctrlVarCm: number; freeVarCm: number }
  >();

  for (const r of dailyStoreRows) {
    if (r.date < LAUNCH_DATE || r.daypart !== 'night' || !citySet.has(r.city)) continue;
    const weekStart = getMondayStartIso(r.date);
    let b = buckets.get(weekStart);
    if (!b) {
      b = { ctrlOrd: 0, freeOrd: 0, ctrlVarCm: 0, freeVarCm: 0 };
      buckets.set(weekStart, b);
    }
    const varCm = r.net_revenue - r.rider_cost - r.packaging;
    if (r.experiment_group === 'control') {
      b.ctrlOrd += r.orders;
      b.ctrlVarCm += varCm;
    } else {
      b.freeOrd += r.orders;
      b.freeVarCm += varCm;
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, b], idx) => {
      const controlOrdersPerUser = b.ctrlOrd / ctrlUsers;
      const freeOrdersPerUser = b.freeOrd / freeUsers;
      const liftPct =
        controlOrdersPerUser > 0 ? 100 * (freeOrdersPerUser / controlOrdersPerUser - 1) : null;
      const controlVarCmPerUser = b.ctrlVarCm / ctrlUsers;
      const freeVarCmPerUser = b.freeVarCm / freeUsers;
      return {
        weekStart,
        label: `Wk ${idx + 9} (${formatShortDate(weekStart)})`,
        weekNumber: idx + 9,
        controlUsers: ctrlUsers,
        freeUsers: freeUsers,
        controlNightOrders: b.ctrlOrd,
        freeNightOrders: b.freeOrd,
        controlOrdersPerUser,
        freeOrdersPerUser,
        diffOrdersPerUser: freeOrdersPerUser - controlOrdersPerUser,
        liftPct,
        controlVarCmPerUser,
        freeVarCmPerUser,
        cmDiffPerUser: freeVarCmPerUser - controlVarCmPerUser,
      };
    });
}
