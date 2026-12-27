const LOG_FACTORIAL: number[] = [0];
function logFactorial(n: number): number {
  for (let i = LOG_FACTORIAL.length; i <= n; i++) LOG_FACTORIAL.push(LOG_FACTORIAL[i - 1]! + Math.log(i));
  return LOG_FACTORIAL[n]!;
}
const logChoose = (n: number, k: number) => logFactorial(n) - logFactorial(k) - logFactorial(n - k);

/** Chance of k or more successes in n tries that each succeed with chance p. */
export function binomialAtLeast(k: number, n: number, p: number): number {
  if (k <= 0) return 1;
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let sum = 0;
  for (let i = k; i <= n; i++) sum += Math.exp(logChoose(n, i) + i * Math.log(p) + (n - i) * Math.log1p(-p));
  return Math.min(1, sum);
}

/** Chance that a random draw of `drawn` from `total` holds k or more of the `marked` ones (Fisher's exact test, one side). */
export function hypergeometricAtLeast(k: number, drawn: number, marked: number, total: number): number {
  let sum = 0;
  for (let i = Math.max(k, 0, drawn + marked - total); i <= Math.min(drawn, marked); i++) {
    sum += Math.exp(logChoose(marked, i) + logChoose(total - marked, drawn - i) - logChoose(total, drawn));
  }
  return Math.min(1, sum);
}

/**
 * The largest p-value to accept so that about `rate` of the accepted ones are flukes (Benjamini and Hochberg, 1995).
 * Testing hundreds of phrases at the usual 5% would raise dozens of false alarms every week.
 */
export function falseDiscoveryCutoff(pValues: number[], rate: number): number {
  const sorted = pValues.toSorted((a, b) => a - b);
  for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i]! <= (rate * (i + 1)) / sorted.length) return sorted[i]!;
  return 0;
}

/** How many times higher rate a/ta is than b/tb, with an exact 95% range. `high` is null when there is no upper limit. */
export function rateRatio(a: number, ta: number, b: number, tb: number): { ratio: number | null; low: number; high: number | null } {
  const n = a + b;
  const toRatio = (p: number) => (p >= 1 ? null : (p / (1 - p)) * (tb / ta));
  const solve = (above: (p: number) => boolean) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (above(mid)) hi = mid;
      else lo = mid;
    }
    return (lo + hi) / 2;
  };
  if (n === 0) return { ratio: null, low: 0, high: null };
  const low = a === 0 ? 0 : solve((p) => binomialAtLeast(a, n, p) > 0.025);
  const high = b === 0 ? 1 : solve((p) => 1 - binomialAtLeast(a + 1, n, p) < 0.025);
  return { ratio: b === 0 ? null : a / ta / (b / tb), low: toRatio(low) ?? 0, high: toRatio(high) };
}
