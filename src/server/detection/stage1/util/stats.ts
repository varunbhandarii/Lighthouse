export function variance(xs: number[]): number {
  if (xs.length === 0) {
    return 0;
  }

  const avg = mean(xs);
  return xs.reduce((sum, value) => sum + (value - avg) ** 2, 0) / xs.length;
}

export function stdev(xs: number[]): number {
  return Math.sqrt(variance(xs));
}

export function percentile(xs: number[], p: number): number {
  if (xs.length === 0) {
    return 0;
  }

  const clamped = Math.min(1, Math.max(0, p));
  const sorted = [...xs].sort((a, b) => a - b);
  const rank = (sorted.length - 1) * clamped;
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);

  if (lower === upper) {
    return sorted[lower]!;
  }

  const lowerValue = sorted[lower]!;
  const upperValue = sorted[upper]!;
  return lowerValue + (upperValue - lowerValue) * (rank - lower);
}

export function logisticNormalize(value: number, midpoint: number, slope: number): number {
  if (slope === 0) {
    return value >= midpoint ? 1 : 0;
  }

  return 1 / (1 + Math.exp(-slope * (value - midpoint)));
}

function mean(xs: number[]): number {
  return xs.reduce((sum, value) => sum + value, 0) / xs.length;
}
