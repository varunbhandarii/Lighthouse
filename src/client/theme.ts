export const confidenceColors = {
  red_85_plus: '#DC2626',
  orange_65_85: '#B45309',
  gray_uncertain: '#6B7280',
  green_below_20: '#059669',
} as const;

export const colors = {
  ...confidenceColors,
  redditOrange: '#D93900',
  redditOrangeHover: '#C23300',
  redditShell: '#E5EBEE',
  ink: 'var(--lh-ink)',
  muted: 'var(--lh-muted)',
  line: 'var(--lh-line)',
  surface: 'var(--lh-surface)',
  surfaceSubtle: 'var(--lh-surface-subtle)',
  successText: 'var(--lh-success)',
  badgeOnSolid: '#FFFFFF',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const radii = {
  sm: 4,
  md: 8,
  pill: 999,
} as const;

export const typography = {
  compact: {
    fontSize: 12,
    lineHeight: '16px',
    fontWeight: 500,
  },
  standard: {
    fontSize: 14,
    lineHeight: '20px',
    fontWeight: 400,
  },
  heading: {
    fontSize: 18,
    lineHeight: '24px',
    fontWeight: 700,
  },
} as const;

export function confidenceColor(pAi: number): string {
  if (pAi >= 0.85) {
    return confidenceColors.red_85_plus;
  }
  if (pAi >= 0.65) {
    return confidenceColors.orange_65_85;
  }
  if (pAi < 0.2) {
    return confidenceColors.green_below_20;
  }

  return confidenceColors.gray_uncertain;
}
