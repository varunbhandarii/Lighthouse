export type VerdictBand = 'low' | 'mid' | 'high';

export function bandFor(value: number): VerdictBand {
  if (value >= 0.85) {
    return 'high';
  }
  if (value >= 0.65) {
    return 'mid';
  }
  return 'low';
}

export function labelForScore(value: number): string {
  if (value >= 0.85) {
    return 'AI';
  }
  if (value >= 0.65) {
    return 'Likely AI';
  }
  if (value >= 0.35) {
    return 'Needs review';
  }
  return 'Likely human';
}
