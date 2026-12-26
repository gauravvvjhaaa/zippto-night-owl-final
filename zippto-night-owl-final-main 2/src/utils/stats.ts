/**
 * Exact statistical helpers for two-sample Welch–Satterthwaite inference
 * and chi-square independence checks. Zero external dependencies.
 */

const MAX_ITER = 200;
const EPS = 1e-12;

/** Lanczos approximation of ln(Gamma(z)) for z > 0. */
export function logGamma(z: number): number {
  const coeff = [
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const shifted = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < coeff.length; i += 1) {
    x += coeff[i] / (shifted + i + 1);
  }
  const t = shifted + coeff.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(x);
}

/** Continued fraction evaluation for regularized incomplete beta I_x(a, b). */
function betaContinuedFraction(x: number, a: number, b: number): number {
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITER; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;

    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta function I_x(a, b) for 0 <= x <= 1, a > 0, b > 0. */
export function regularizedBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const lnBt = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const bt = Math.exp(lnBt);

  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betaContinuedFraction(x, a, b)) / a;
  }
  return 1 - (bt * betaContinuedFraction(1 - x, b, a)) / b;
}

/** Two-sided p-value for Student's t statistic with df degrees of freedom. */
export function studentTTwoSidedPValue(tStat: number, df: number): number {
  if (!Number.isFinite(tStat) || !Number.isFinite(df) || df <= 0) return 1;
  const x = df / (df + tStat * tStat);
  return Math.min(1, Math.max(0, regularizedBeta(x, df / 2, 0.5)));
}

/** Two-tailed critical t value (e.g. alpha = 0.05 -> 95% CI) via bisection. */
export function studentTCritical(df: number, alpha = 0.05): number {
  if (!Number.isFinite(df) || df <= 0) return 1.959963984540054;
  // Bracket upper bound safely
  let low = 0;
  let high = 4;
  while (studentTTwoSidedPValue(high, df) > alpha && high < 1000) {
    high *= 2;
  }
  for (let i = 0; i < 80; i += 1) {
    const mid = 0.5 * (low + high);
    const p = studentTTwoSidedPValue(mid, df);
    if (p > alpha) {
      low = mid;
    } else {
      high = mid;
    }
    if (high - low < 1e-9) break;
  }
  return 0.5 * (low + high);
}

/** Regularized upper incomplete gamma Q(s, x) for chi-square survival function. */
export function regularizedUpperGamma(s: number, x: number): number {
  if (x <= 0) return 1;
  if (s <= 0) return 0;

  if (x < s + 1) {
    // Series expansion for P(s, x), return 1 - P(s, x)
    let sum = 1 / s;
    let term = sum;
    for (let n = 1; n <= MAX_ITER; n += 1) {
      term *= x / (s + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * EPS) break;
    }
    const p = sum * Math.exp(-x + s * Math.log(x) - logGamma(s));
    return Math.min(1, Math.max(0, 1 - p));
  }

  // Lentz continued fraction for Q(s, x)
  const fpMin = 1e-30;
  let b = x + 1 - s;
  let c = 1 / fpMin;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= MAX_ITER; i += 1) {
    const an = -i * (i - s);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = b + an / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.min(1, Math.max(0, Math.exp(-x + s * Math.log(x) - logGamma(s)) * h));
}

/** Upper-tail p-value for a chi-square statistic with df degrees of freedom. */
export function chiSquarePValue(chiSq: number, df: number): number {
  if (!Number.isFinite(chiSq) || !Number.isFinite(df) || df <= 0 || chiSq < 0) return 1;
  return regularizedUpperGamma(df / 2, chiSq / 2);
}

/** Format p-values cleanly for executive and statistical tables. */
export function formatPValue(p: number): string {
  if (!Number.isFinite(p)) return '—';
  if (p < 0.0001) return p.toExponential(2);
  if (p < 0.001) return p.toFixed(4);
  return p.toFixed(4);
}

/**
 * Step-down Holm–Bonferroni family-wise error rate adjustment.
 * Returns adjusted p-values aligned to the input index order, monotonic and capped at 1.
 */
export function holmBonferroniAdjust(rawPValues: number[]): number[] {
  const m = rawPValues.length;
  if (m === 0) return [];

  const indexed = rawPValues.map((p, index) => ({
    index,
    p: Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 1,
  }));
  indexed.sort((a, b) => a.p - b.p);

  const adjusted = new Array<number>(m);
  let runningMax = 0;
  for (let rank = 0; rank < m; rank += 1) {
    const multiplier = m - rank;
    const candidate = Math.min(1, indexed[rank].p * multiplier);
    runningMax = Math.max(runningMax, candidate);
    adjusted[indexed[rank].index] = runningMax;
  }
  return adjusted;
}
