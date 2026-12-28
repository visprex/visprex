export type LinearScale = {
  (value: number): number;
  invert: (px: number) => number;
  domain: () => [number, number];
  range: () => [number, number];
  ticks: (count?: number) => number[];
  nice: (count?: number) => LinearScale;
};

export type BandScale = {
  (key: string): number | undefined;
  bandwidth: () => number;
  domain: () => string[];
  range: () => [number, number];
};

export type HistogramBin = {
  x0: number;
  x1: number;
  length: number;
};

const E10 = Math.sqrt(50);
const E5 = Math.sqrt(10);
const E2 = Math.sqrt(2);

function tickIncrement(start: number, stop: number, count: number): number {
  const step = (stop - start) / Math.max(0, count);
  const power = Math.floor(Math.log10(step));
  const error = step / Math.pow(10, power);
  const factor = error >= E10 ? 10 : error >= E5 ? 5 : error >= E2 ? 2 : 1;
  return power >= 0 ? factor * Math.pow(10, power) : -Math.pow(10, -power) / factor;
}

export function generateTicks(start: number, stop: number, count: number = 10): number[] {
  if (!Number.isFinite(start) || !Number.isFinite(stop) || count <= 0) return [];
  if (start === stop) return [start];

  const reverse = stop < start;
  const lo = reverse ? stop : start;
  const hi = reverse ? start : stop;
  const step = tickIncrement(lo, hi, count);
  if (step === 0 || !Number.isFinite(step)) return [];

  let ticks: number[];
  if (step > 0) {
    const r0 = Math.ceil(lo / step);
    const r1 = Math.floor(hi / step);
    const n = Math.max(0, r1 - r0 + 1);
    ticks = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      ticks[i] = (r0 + i) * step;
    }
  } else {
    const invStep = -step;
    const r0 = Math.ceil(lo * invStep);
    const r1 = Math.floor(hi * invStep);
    const n = Math.max(0, r1 - r0 + 1);
    ticks = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      ticks[i] = (r0 + i) / invStep;
    }
  }

  return reverse ? ticks.reverse() : ticks;
}

export function createLinearScale(
  domain: [number, number],
  range: [number, number]
): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const dSpan = d1 - d0;
  const rSpan = r1 - r0;

  const scale = ((value: number): number => {
    if (dSpan === 0) return (r0 + r1) / 2;
    return r0 + ((value - d0) / dSpan) * rSpan;
  }) as LinearScale;

  scale.invert = (px: number): number => {
    if (rSpan === 0) return (d0 + d1) / 2;
    return d0 + ((px - r0) / rSpan) * dSpan;
  };
  scale.domain = () => [d0, d1];
  scale.range = () => [r0, r1];
  scale.ticks = (count: number = 10) => generateTicks(d0, d1, count);
  scale.nice = (count: number = 10): LinearScale => {
    if (d0 === d1 || !Number.isFinite(d0) || !Number.isFinite(d1)) {
      return createLinearScale([d0, d1], [r0, r1]);
    }
    const reverse = d1 < d0;
    const lo = reverse ? d1 : d0;
    const hi = reverse ? d0 : d1;
    const step = tickIncrement(lo, hi, count);
    if (step === 0 || !Number.isFinite(step)) {
      return createLinearScale([d0, d1], [r0, r1]);
    }
    let niceLo: number;
    let niceHi: number;
    if (step > 0) {
      niceLo = Math.floor(lo / step) * step;
      niceHi = Math.ceil(hi / step) * step;
    } else {
      const inv = -step;
      niceLo = Math.floor(lo * inv) / inv;
      niceHi = Math.ceil(hi * inv) / inv;
    }
    return createLinearScale(reverse ? [niceHi, niceLo] : [niceLo, niceHi], [r0, r1]);
  };

  return scale;
}

export function createBandScale(
  domain: string[],
  range: [number, number],
  padding: number = 0
): BandScale {
  const [r0, r1] = range;
  const n = domain.length;
  const positions = new Map<string, number>();

  let bw = 0;
  if (n > 0) {
    const step = (r1 - r0) / Math.max(1, n - padding + padding * 2);
    bw = Math.max(0, step * (1 - padding));
    const start = r0 + step * padding;
    for (let i = 0; i < n; i++) {
      positions.set(domain[i], start + i * step);
    }
  }

  const scale = ((key: string): number | undefined => positions.get(key)) as BandScale;
  scale.bandwidth = () => bw;
  scale.domain = () => domain;
  scale.range = () => [r0, r1];

  return scale;
}

/**
 * Linear RGB interpolation matching [-1, 0, 1] -> ["#B22222", "#FFFFFF", "#000080"].
 */
export function interpolateCorrelationColor(coef: number): string {
  const t = Math.max(-1, Math.min(1, coef));
  let r: number;
  let g: number;
  let b: number;
  if (t < 0) {
    const w = -t; // 0 at white, 1 at firebrick (#B22222 = 178, 34, 34)
    r = Math.round(255 + (178 - 255) * w);
    g = Math.round(255 + (34 - 255) * w);
    b = Math.round(255 + (34 - 255) * w);
  } else {
    const w = t; // 0 at white, 1 at navy (#000080 = 0, 0, 128)
    r = Math.round(255 - 255 * w);
    g = Math.round(255 - 255 * w);
    b = Math.round(255 + (128 - 255) * w);
  }
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Counts values into histogram bins defined by domain and sorted inner thresholds
 * without allocating per-bin value arrays.
 */
export function computeHistogramBins(
  values: number[],
  domain: [number, number],
  thresholds: number[]
): HistogramBin[] {
  const [x0, x1] = domain;
  if (!Number.isFinite(x0) || !Number.isFinite(x1)) return [];

  const inner: number[] = [];
  for (let i = 0; i < thresholds.length; i++) {
    const th = thresholds[i];
    if (th > x0 && th < x1 && (inner.length === 0 || th > inner[inner.length - 1])) {
      inner.push(th);
    }
  }

  const numBins = inner.length + 1;
  const bins: HistogramBin[] = new Array(numBins);
  for (let i = 0; i < numBins; i++) {
    bins[i] = {
      x0: i === 0 ? x0 : inner[i - 1],
      x1: i === numBins - 1 ? x1 : inner[i],
      length: 0,
    };
  }

  const nThresh = inner.length;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== 'number' || Number.isNaN(v) || v < x0 || v > x1) continue;
    let lo = 0;
    let hi = nThresh;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (v >= inner[mid]) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    bins[lo].length++;
  }

  return bins;
}

/**
 * Generates a monotone cubic Hermite spline SVG path (`curveMonotoneX`).
 */
export function generateMonotoneXPath(points: { x: number; y: number }[]): string {
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M${points[0].x},${points[0].y}`;
  if (n === 2) return `M${points[0].x},${points[0].y}L${points[1].x},${points[1].y}`;

  const dx = new Float64Array(n - 1);
  const slopes = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    slopes[i] = dx[i] !== 0 ? (points[i + 1].y - points[i].y) / dx[i] : 0;
  }

  const tangents = new Float64Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i++) {
    const s0 = slopes[i - 1];
    const s1 = slopes[i];
    if (s0 * s1 <= 0 || dx[i - 1] === 0 || dx[i] === 0) {
      tangents[i] = 0;
    } else {
      const w0 = dx[i - 1] + 2 * dx[i];
      const w1 = 2 * dx[i - 1] + dx[i];
      tangents[i] = (w0 + w1) / (w0 / s0 + w1 / s1);
    }
  }

  const parts: string[] = [`M${points[0].x},${points[0].y}`];
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = dx[i] / 3;
    const cx1 = p0.x + h;
    const cy1 = p0.y + tangents[i] * h;
    const cx2 = p1.x - h;
    const cy2 = p1.y - tangents[i + 1] * h;
    parts.push(`C${cx1},${cy1},${cx2},${cy2},${p1.x},${p1.y}`);
  }

  return parts.join('');
}

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

const FIXED_TIME_STEPS = [
  SEC, 5 * SEC, 15 * SEC, 30 * SEC,
  MIN, 5 * MIN, 15 * MIN, 30 * MIN,
  HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 7 * DAY, 14 * DAY,
];

const MONTH_STEPS = [1, 3, 6];

export function generateTimeTicks(
  minMs: number,
  maxMs: number,
  targetCount: number = 8
): { time: number; label: string }[] {
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs) || maxMs <= minMs || targetCount <= 0) {
    return [];
  }

  const span = maxMs - minMs;
  const targetStep = span / targetCount;
  const times: number[] = [];

  if (targetStep < MONTH) {
    let step = FIXED_TIME_STEPS[FIXED_TIME_STEPS.length - 1];
    for (let i = 0; i < FIXED_TIME_STEPS.length; i++) {
      if (FIXED_TIME_STEPS[i] >= targetStep) {
        step = FIXED_TIME_STEPS[i];
        break;
      }
    }
    const first = Math.ceil(minMs / step) * step;
    for (let t = first; t <= maxMs; t += step) {
      times.push(t);
    }
  } else if (targetStep < YEAR) {
    let monthStep = 6;
    for (let i = 0; i < MONTH_STEPS.length; i++) {
      if (MONTH_STEPS[i] * MONTH >= targetStep) {
        monthStep = MONTH_STEPS[i];
        break;
      }
    }
    const start = new Date(minMs);
    let y = start.getFullYear();
    let m = Math.floor(start.getMonth() / monthStep) * monthStep;
    let cur = new Date(y, m, 1).getTime();
    while (cur < minMs) {
      m += monthStep;
      if (m >= 12) {
        y += Math.floor(m / 12);
        m %= 12;
      }
      cur = new Date(y, m, 1).getTime();
    }
    while (cur <= maxMs) {
      times.push(cur);
      m += monthStep;
      if (m >= 12) {
        y += Math.floor(m / 12);
        m %= 12;
      }
      cur = new Date(y, m, 1).getTime();
    }
  } else {
    const startYear = new Date(minMs).getFullYear();
    const endYear = new Date(maxMs).getFullYear();
    const yearTicks = generateTicks(startYear, endYear, targetCount);
    for (let i = 0; i < yearTicks.length; i++) {
      const yr = Math.round(yearTicks[i]);
      const t = new Date(yr, 0, 1).getTime();
      if (t >= minMs && t <= maxMs) {
        times.push(t);
      }
    }
  }

  const fmtOptions: Intl.DateTimeFormatOptions =
    span < DAY
      ? { hour: '2-digit', minute: '2-digit' }
      : span < 6 * MONTH
      ? { month: 'short', day: 'numeric' }
      : span < 2 * YEAR
      ? { year: 'numeric', month: 'short' }
      : { year: 'numeric' };

  const formatter = new Intl.DateTimeFormat(undefined, fmtOptions);
  return times.map((time) => ({
    time,
    label: formatter.format(new Date(time)),
  }));
}
