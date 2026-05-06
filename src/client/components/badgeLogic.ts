export type BadgeBand = 'red' | 'orange' | 'gray' | 'hidden';

export function bandForBadge({
  pAi,
  stage,
  flagThreshold = 0.65,
  forceVisible = false,
}: {
  pAi: number;
  stage?: string | undefined;
  flagThreshold?: number;
  forceVisible?: boolean;
}): BadgeBand {
  if (pAi >= 0.85) {
    return 'red';
  }
  if (pAi >= 0.65) {
    return 'orange';
  }
  if (pAi >= flagThreshold || forceVisible || isStage1GrayZone(pAi, stage)) {
    return 'gray';
  }

  return 'hidden';
}

export function badgeLabel(pAi: number): string {
  if (pAi >= 0.85) {
    return 'AI';
  }
  if (pAi >= 0.65) {
    return 'Likely AI';
  }

  return 'Uncertain';
}

function isStage1GrayZone(pAi: number, stage?: string): boolean {
  return stage === 'STAGE_1' && pAi >= 0.35 && pAi < 0.65;
}
