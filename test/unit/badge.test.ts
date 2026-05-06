import { describe, expect, it } from 'vitest';
import { badgeLabel, bandForBadge } from '../../src/client/components/badgeLogic';

describe('badge bands', () => {
  it('uses red for high confidence verdicts', () => {
    expect(bandForBadge({ pAi: 0.91, stage: 'STAGE_1_2' })).toBe('red');
    expect(badgeLabel(0.91)).toBe('AI');
  });

  it('uses orange for medium confidence verdicts', () => {
    expect(bandForBadge({ pAi: 0.72, stage: 'STAGE_1_2' })).toBe('orange');
    expect(badgeLabel(0.72)).toBe('Likely AI');
  });

  it('uses gray for stage-one gray-zone verdicts', () => {
    expect(bandForBadge({ pAi: 0.5, stage: 'STAGE_1' })).toBe('gray');
    expect(badgeLabel(0.5)).toBe('Uncertain');
  });

  it('hides low confidence verdicts by default', () => {
    expect(bandForBadge({ pAi: 0.3, stage: 'STAGE_1' })).toBe('hidden');
  });

  it('honors a lower configured visibility threshold', () => {
    expect(bandForBadge({ pAi: 0.3, stage: 'STAGE_1', flagThreshold: 0.25 })).toBe('gray');
  });
});
