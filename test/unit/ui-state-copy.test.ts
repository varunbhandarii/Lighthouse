import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('moderator UI state copy', () => {
  it('keeps dashboard empty states helpful', () => {
    const recentFeed = read('src/client/components/RecentFeed.tsx');
    const topOffenders = read('src/client/components/TopOffenders.tsx');
    const headlines = read('src/client/components/HeadlineCards.tsx');

    expect(recentFeed).toContain('Lighthouse has not seen anything to flag yet.');
    expect(topOffenders).toContain('No high-confidence repeats this week. Nice work.');
    expect(headlines).toContain('previous === 0 && current === 0');
  });

  it('uses moderator-facing score language in panel states', () => {
    const evidencePanel = read('src/client/components/EvidencePanel.tsx');
    const featureBars = read('src/client/components/FeatureBars.tsx');
    const visibleCopy = [
      'No score yet',
      'Score this item now',
      'Local signals',
      'LLM review',
      'The local detector scored this item without an LLM call.',
      'The local detector scored this item because LLM review is disabled.',
      'The local score is shown because no LLM API key is configured.',
      'LLM review is disabled in app settings',
      'no LLM API key is configured',
      'Signal details are unavailable for this older cached score.',
    ];

    for (const copy of visibleCopy) {
      expect(`${evidencePanel}\n${featureBars}`).toContain(copy);
    }
    expect(evidencePanel).not.toContain('No verdict visible');
    expect(featureBars).not.toContain('cached verdict');
  });

  it('documents the checked empty, loading, and error states', () => {
    const audit = read('docs/state-audit.md');

    for (const surface of [
      'Settings',
      'Evidence panel',
      'Dashboard',
      'Headline cards',
      'Top offenders',
      'Recent feed',
    ]) {
      expect(audit).toMatch(new RegExp(`\\|\\s*${escapeRegExp(surface)}\\s*\\|`));
    }
    expect(audit).toContain('Fresh Install Walkthrough Notes');
  });

  it('keeps dashboard polish hooks in place', () => {
    const css = read('src/client/index.css');
    const topOffenders = read('src/client/components/TopOffenders.tsx');
    const chart = read('src/client/components/TimeSeriesChart.tsx');
    const dashboard = read('src/client/lighthouse.tsx');

    expect(css).toContain('.lh-offender-row + .lh-offender-row');
    expect(css).toContain('@media (max-width: 540px)');
    expect(css).toContain('.lh-chart-axis span:not(.is-major)');
    expect(css).toContain('.lh-calibration-banner');
    expect(css).toContain('animation: lh-fade-in 200ms ease-out both');
    expect(topOffenders).toContain('truncateUsername');
    expect(chart).toContain('index % 5 === 0');
    expect(dashboard).toContain(
      "Threshold updated. Lighthouse will continue learning from your team's feedback.",
    );
  });

  it('keeps mobile evidence and tap-target hooks in place', () => {
    const css = read('src/client/index.css');
    const evidencePanel = read('src/client/components/EvidencePanel.tsx');
    const recentFeed = read('src/client/components/RecentFeed.tsx');
    const topOffenders = read('src/client/components/TopOffenders.tsx');
    const dashboard = read('src/client/lighthouse.tsx');

    expect(evidencePanel).toContain('Show full evidence');
    expect(evidencePanel).toContain('lh-detail-sections');
    expect(evidencePanel).not.toContain('flex-col overflow-hidden');
    expect(css).toContain('height: auto');
    expect(css).toContain('.lh-detail-sections:not(.is-expanded)');
    expect(css).toContain('.lh-detail-sections.is-expanded');
    expect(css).toContain('.lh-feed-section');
    expect(css).toContain('height: 48px');
    expect(css).toContain('min-height: 44px');
    expect(recentFeed).toContain('minHeight: 44');
    expect(topOffenders).toContain('minHeight: 44');
    expect(dashboard).toContain('minHeight: 44');
  });
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function read(filePath: string): string {
  return fs.readFileSync(path.resolve(filePath), 'utf8');
}
