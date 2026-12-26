export type CityName = 'Bengaluru' | 'Mumbai' | 'Gurugram' | 'Hyderabad';
export type Daypart = 'day' | 'night';
export type DaypartFilter = 'all' | Daypart;
export type ExperimentGroup = 'control' | 'free_delivery';
export type ExperimentGroupFilter = 'all' | ExperimentGroup;

export type NavSection =
  | 'overview'
  | 'unit-economics'
  | 'hourly'
  | 'cities'
  | 'customers'
  | 'experiment'
  | 'decision-lab'
  | 'insights'
  | 'data-trust'
  | 'audit';

export type DatePreset = 'since_launch' | 'full_period' | 'pre_launch' | 'custom';

export interface DailyStoreRow {
  date: string;
  store_id: string;
  city: CityName;
  daypart: Daypart;
  experiment_group: ExperimentGroup;
  orders: number;
  gmv: number;
  refunds: number;
  net_revenue: number;
  rider_cost: number;
  packaging: number;
  on_time: number;
}

export interface HourlyCityRow {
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

export interface SufficientStat {
  sum: number;
  sumSq: number;
}

export interface ExperimentSummaryCell {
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

export interface ExperimentSummaryFile {
  version: string;
  grain: string;
  postLaunchStart: string;
  postLaunchDays: number;
  cells: ExperimentSummaryCell[];
}

export interface WeeklyRetentionPoint {
  weeksLater: number;
  label: string;
  cohortSize: number;
  retainedUsers: number;
  retentionPct: number;
}

export interface WeeklyRetentionFile {
  version: string;
  cohortCutoffWeek: string;
  notes: string;
  seriesByCity: Record<string, WeeklyRetentionPoint[]>;
}

export interface AuditSummary {
  version: string;
  sourceLabel: string;
  rawRows: number;
  duplicateRowsRemoved: number;
  duplicateRefundRows: number;
  utcRowsConvertedToIst: number;
  cityAliasRepairs: number;
  testRowsExcluded: number;
  cancelledRowsExcluded: number;
  refundRowsRaw: number;
  linkedRefundCount: number;
  unlinkedRefundCount: number;
  deliveredOrders16Weeks: number;
  dailyStoreRows: number;
  hourlyCityRows: number;
  experimentAssignedUsers: number;
  avgDeliveryMinutesNight: number;
  avgDeliveryMinutesDay: number;
  nightPromiseMinutes: number;
  dayPromiseMinutes: number;
}

export interface StoreDimension {
  store_id: string;
  city: CityName;
  night_enabled: boolean;
}

export interface HourlyRiderCost {
  hour: number;
  rider_cost_per_order: number;
}

export interface CostSheet {
  gross_margin_on_goods: number;
  packaging_cost_per_order: number;
  night_store_cost_per_store_per_night_inr: number;
  notes: string;
}

export interface DashboardData {
  dailyStore: DailyStoreRow[];
  hourlyCity: HourlyCityRow[];
  experimentSummary: ExperimentSummaryFile;
  weeklyRetention: WeeklyRetentionFile;
  auditSummary: AuditSummary;
  stores: StoreDimension[];
  hourlyRiderCost: HourlyRiderCost[];
  costSheet: CostSheet;
  allCities: CityName[];
  minDate: string;
  maxDate: string;
}

export interface DashboardFilters {
  cities: CityName[];
  startDate: string;
  endDate: string;
  datePreset: DatePreset;
  daypart?: DaypartFilter;
  experimentGroup?: ExperimentGroupFilter;
  storeId?: string | null;
}

export interface StoreDailyRow {
  date: string;
  label: string;
  nightOrders: number;
  dayOrders: number;
  totalOrders: number;
  gmv: number;
  refunds: number;
  netRevenue: number;
  riderCost: number;
  packaging: number;
  fixedNightCost: number;
  variableCm: number;
  totalCm: number;
  nightCmPerOrder: number | null;
  onTimePct: number | null;
}

export interface DaypartStats {
  orders: number;
  gmv: number;
  refunds: number;
  netGmv: number;
  netRevenue: number;
  riderCost: number;
  packaging: number;
  fixedStoreCost: number;
  cmBeforeStoreCost: number;
  cmAfterStoreCost: number;
  cmPerOrder: number | null;
  cmBeforeStorePerOrder: number | null;
  storeCostPerOrder: number | null;
  netRevenuePerOrder: number | null;
  riderCostPerOrder: number | null;
  packagingPerOrder: number | null;
  aov: number | null;
  onTimeCount: number;
  onTimePct: number | null;
  refundRatePct: number | null;
}

export interface WeeklyVolumePoint {
  weekStart: string;
  label: string;
  night: number;
  day: number;
  total: number;
  nightSharePct: number;
  isPostLaunch: boolean;
}

export interface DailyTrendPoint {
  date: string;
  label: string;
  nightOrders: number;
  dayOrders: number;
  nightFixedCost: number;
  nightTotalCm: number;
  nightCmPerOrder: number | null;
  onTimeNightPct: number | null;
}

export interface CityPerformanceRow {
  city: CityName;
  nightStores: number;
  storeNights: number;
  gmv: number;
  refunds: number;
  netGmv: number;
  nightOrders: number;
  dayOrders: number;
  totalOrders: number;
  nightSharePct: number;
  nightAov: number | null;
  nightOnTimePct: number | null;
  nightRefundRatePct: number | null;
  nightCmBeforeStore: number;
  nightFixedCost: number;
  nightTotalCm: number;
  nightCmPerOrder: number | null;
  nightCmBeforeStorePerOrder: number | null;
  ordersPerStoreNight: number;
  breakevenOrdersPerStoreNight: number | null;
  gapToBreakeven: number | null;
}

export interface StoreNightRow {
  store_id: string;
  city: CityName;
  nights: number;
  nightOrders: number;
  gmv: number;
  refunds: number;
  netRevenue: number;
  riderCost: number;
  packaging: number;
  fixedCost: number;
  totalCm: number;
  cmPerOrder: number | null;
  ordersPerNight: number;
  onTimePct: number | null;
  refundRatePct: number | null;
  aov: number | null;
}

export interface ExperimentGroupSummary {
  group: ExperimentGroup;
  users: number;
  nightOrders: number;
  dayOrders: number;
  preOrders: number;
  activeNightUsers: number;
  repeatNightUsers: number;
  triedNightPct: number;
  repeatRatePct: number;
  nightPerUser: number;
  nightVar: number;
  dayPerUser: number;
  totalPostPerUser: number;
  prePerUser: number;
  preVar: number;
  cmAllPerUser: number;
  cmAllVar: number;
  cmNightPerUser: number;
  cmNightVar: number;
}

export interface WelchInference {
  diff: number;
  se: number;
  tStat: number;
  df: number;
  tCrit: number;
  low: number;
  high: number;
  pValue: number;
  significant: boolean;
  smd: number;
  nTreatment: number;
  nControl: number;
}

export interface CityAllocationRow {
  city: CityName;
  controlUsers: number;
  freeUsers: number;
  totalUsers: number;
  freeSharePct: number;
}

export interface CityAllocationBalance {
  rows: CityAllocationRow[];
  chiSquare: number;
  df: number;
  pValue: number;
  imbalanced: boolean;
}

export interface CityExperimentRow {
  city: CityName;
  controlUsers: number;
  freeUsers: number;
  controlNightPerUser: number;
  freeNightPerUser: number;
  liftPct: number;
  nightDiff: number;
  nightPValue: number;
  nightSignificant: boolean;
  controlTriedPct: number;
  freeTriedPct: number;
  controlPrePerUser: number;
  freePrePerUser: number;
  prePValue: number;
  controlTotalPostPerUser: number;
  freeTotalPostPerUser: number;
  controlCmPerUser: number;
  freeCmPerUser: number;
  cmDiff: number;
  cmPValue: number;
  cmHolmPValue: number;
  controlCmNightPerUser: number;
  freeCmNightPerUser: number;
  cmNightDiff: number;
  cmNightPValue: number;
  cmNightHolmPValue: number;
}

export interface WeeklyExperimentPoint {
  weekStart: string;
  label: string;
  weekNumber: number;
  controlUsers: number;
  freeUsers: number;
  controlNightOrders: number;
  freeNightOrders: number;
  controlOrdersPerUser: number;
  freeOrdersPerUser: number;
  diffOrdersPerUser: number;
  liftPct: number | null;
  controlVarCmPerUser: number;
  freeVarCmPerUser: number;
  cmDiffPerUser: number;
}

export interface DecisionLabBaseline {
  dateRangeLabel: string;
  citiesLabel: string;
  storeLabel: string | null;
  daypartPaused: boolean;
  singleArmExcludedFixedCost: boolean;
  hasOrders: boolean;
  nightOrders: number;
  freeNightOrders: number;
  controlNightOrders: number;
  freeDeliverySharePct: number;
  controlFeeBenchmarkInr: number;
  operatingStores: number;
  operatingNights: number;
  storeNights: number;
  fixedCostPerStoreNight: number;
  netRevenuePerOrder: number | null;
  riderCostPerOrder: number | null;
  packagingCostPerOrder: number | null;
  variableCmPerOrder: number | null;
  variableCmTotal: number;
  fixedNightCost: number;
  fullyLoadedCm: number;
  cmPerOrder: number | null;
  ordersPerStoreNight: number;
  breakEvenTotalOrders: number | null;
  breakEvenOrdersPerStoreNight: number | null;
}

export interface DecisionLabInputs {
  nightDeliveryFeeInr: number;
  freeDeliveryAdoptionPct: number;
  extraSubsidyPerOrderInr: number;
  riderCostDeltaInr: number;
  packagingCostPerOrderInr: number;
  volumeChangePct: number;
  operatingStores: number;
  operatingNights: number;
}

export interface DecisionLabScenarioMetrics {
  nightOrders: number;
  operatingStores: number;
  operatingNights: number;
  storeNights: number;
  ordersPerStoreNight: number;
  impliedAvgFeePerOrder: number;
  feeDeltaPerOrder: number;
  netRevenuePerOrder: number | null;
  riderCostPerOrder: number | null;
  packagingCostPerOrder: number | null;
  variableCmPerOrder: number | null;
  variableCmTotal: number;
  fixedNightCost: number;
  fullyLoadedCm: number;
  cmPerOrder: number | null;
  breakEvenTotalOrders: number | null;
  breakEvenOrdersPerStoreNight: number | null;
}

export interface DecisionLabResult {
  baseline: DecisionLabBaseline;
  inputs: DecisionLabInputs;
  scenario: DecisionLabScenarioMetrics;
  delta: {
    nightOrders: number;
    nightOrdersPct: number | null;
    storeNights: number;
    ordersPerStoreNight: number;
    variableCmPerOrder: number | null;
    variableCmTotal: number;
    fixedNightCost: number;
    fullyLoadedCm: number;
    cmPerOrder: number | null;
    breakEvenTotalOrders: number | null;
    breakEvenOrdersPerStoreNight: number | null;
  };
  baselineImpliedFeePerOrder: number;
  assumptions: string[];
  formulas: {
    feeDelta: string;
    variableCmPerOrder: string;
    fixedCost: string;
    fullyLoadedCm: string;
    breakEven: string;
  };
}

export interface DecisionLabPreset {
  id: string;
  label: string;
  description: string;
  patch: DecisionLabInputs;
}

export type InsightCategory =
  | 'city_problem'
  | 'positive_performance'
  | 'night_vs_day'
  | 'volume_vs_margin'
  | 'experiment_tradeoff'
  | 'breakeven_opportunity';

export type InsightTone = 'negative' | 'positive' | 'warning' | 'info';

export interface SmartInsight {
  id: string;
  category: InsightCategory;
  categoryLabel: string;
  tone: InsightTone;
  title: string;
  headlineMetric: string;
  comparison: string;
  summary: string;
  dateRange: string;
  sourceMetric: string;
  sourceDataset: string;
  targetSection: NavSection;
  targetLabel: string;
}

export type MetricValidationStatus =
  | 'Verified'
  | 'Reconciled'
  | 'Derived'
  | 'Scenario Only';

export type MetricDocKind = 'KPI' | 'Chart' | 'Table';

export interface MetricDocumentation {
  id: string;
  title: string;
  section: NavSection;
  sectionLabel: string;
  kind: MetricDocKind;
  definition: string;
  formula: string;
  sourceDataset: string;
  fields: string[];
  dateRange: string;
  timezone: string;
  numerator: string;
  denominator: string;
  cleaningRules: string[];
  financialAssumptions: string[];
  validationStatus: MetricValidationStatus;
  validationNote: string;
}


