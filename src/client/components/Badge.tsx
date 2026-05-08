import type { CSSProperties } from 'react';
import { colors, confidenceColors, radii, spacing, typography } from '../theme';
import { badgeLabel, bandForBadge } from './badgeLogic';
import type { BadgeBand } from './badgeLogic';

export interface BadgeProps {
  pAi: number;
  stage?: string | undefined;
  label?: string;
  version?: string;
  flagThreshold?: number;
  forceVisible?: boolean;
}

export function Badge({
  pAi,
  stage,
  label = badgeLabel(pAi),
  version,
  flagThreshold = 0.65,
  forceVisible = false,
}: BadgeProps) {
  const band = bandForBadge({ pAi, stage, flagThreshold, forceVisible });
  if (band === 'hidden') {
    return null;
  }

  const style = badgeStyleForBand(band);
  const percent = `${Math.round(pAi * 100)}%`;
  const accessibleVersion = version ? `, ${version}` : '';

  return (
    <span
      aria-label={`Lighthouse ${label}, ${percent}${accessibleVersion}`}
      title={version ? `Lighthouse ${version}` : `Lighthouse ${label}`}
      style={style}
    >
      <span aria-hidden="true" style={iconStyleForBand(band)}>
        L
      </span>
      <span className="truncate">{label}</span>
      <span>{percent}</span>
    </span>
  );
}

export function BadgeReferenceStrip() {
  return (
    <div className="flex flex-wrap items-center" style={{ gap: spacing.sm }}>
      <Badge pAi={0.91} stage="STAGE_1_2" version="red reference" />
      <Badge pAi={0.74} stage="STAGE_1_2" version="orange reference" />
      <Badge pAi={0.5} stage="STAGE_1" version="gray reference" forceVisible />
    </div>
  );
}

function badgeStyleForBand(band: Exclude<BadgeBand, 'hidden'>): CSSProperties {
  const solid = band === 'red' || band === 'orange';
  const background =
    band === 'red'
      ? confidenceColors.red_85_plus
      : band === 'orange'
        ? confidenceColors.orange_65_85
        : 'transparent';
  const foreground = solid ? colors.badgeOnSolid : confidenceColors.gray_uncertain;

  return {
    ...typography.compact,
    alignItems: 'center',
    background,
    border: solid ? '1px solid transparent' : `1px solid ${confidenceColors.gray_uncertain}`,
    borderRadius: radii.pill,
    color: foreground,
    display: 'inline-flex',
    gap: spacing.xs,
    maxWidth: 110,
    minHeight: 24,
    padding: `${spacing.xs}px ${spacing.sm}px`,
    whiteSpace: 'nowrap',
  };
}

function iconStyleForBand(band: Exclude<BadgeBand, 'hidden'>): CSSProperties {
  const solid = band === 'red' || band === 'orange';

  return {
    alignItems: 'center',
    border: solid
      ? `1px solid ${colors.badgeOnSolid}`
      : `1px solid ${confidenceColors.gray_uncertain}`,
    borderRadius: radii.pill,
    display: 'inline-flex',
    flex: '0 0 auto',
    fontSize: 9,
    fontWeight: 800,
    height: 14,
    justifyContent: 'center',
    lineHeight: '14px',
    width: 14,
  };
}
