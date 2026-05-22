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
    const primitives = read('src/client/components/DesignPrimitives.tsx');
    const dashboard = read('src/client/lighthouse.tsx');

    expect(css).toContain('.offender-row');
    expect(css).toContain('.feed-row');
    expect(css).toContain('.calib-card');
    expect(css).toContain('.range-switch');
    expect(css).toContain('.settings-grid');
    expect(css).toContain('@media (max-width: 720px)');
    expect(css).toContain('.chart-axis span:not(.is-major)');
    expect(css).toContain('animation: pulse 1.2s ease-in-out infinite');
    expect(primitives).toContain('role="img"');
    expect(primitives).toContain('tabIndex={0}');
    expect(primitives).toContain('role="meter"');
    expect(dashboard).toContain('/api/lighthouse/dashboard?range=');
    expect(dashboard).toContain('/api/lighthouse/settings');
    expect(dashboard).toContain('/api/lighthouse/settings/test-connection');
    expect(dashboard).toContain('Open app settings');
  });

  it('keeps mobile evidence and tap-target hooks in place', () => {
    const css = read('src/client/index.css');
    const evidencePanel = read('src/client/components/EvidencePanel.tsx');
    const dashboard = read('src/client/lighthouse.tsx');

    expect(evidencePanel).toContain('showAllSignals');
    expect(evidencePanel).toContain('Show all');
    expect(evidencePanel).toContain('signal-list');
    expect(evidencePanel).toContain('review-main');
    expect(evidencePanel).toContain('review-card');
    expect(evidencePanel).not.toContain('flex-col overflow-hidden');
    expect(css).toContain('height: min(560px, 100vh)');
    expect(css).toContain('.mobile-overview-pane.has-recommendation');
    expect(css).toContain('height: 100vh');
    expect(css).toContain('overflow: hidden');
    expect(css).toContain('.review-main');
    expect(css).toContain('.feed-row');
    expect(css).toContain('.button-row');
    expect(css).toContain('min-height: 44px');
    expect(css).toContain('@media (max-width: 430px)');
    expect(dashboard).toContain('nav-tabs');
    expect(dashboard).toContain('filter-tabs');
    expect(dashboard).toContain('inline-feedback');
    expect(dashboard).toContain('has-recommendation');
  });
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function read(filePath: string): string {
  return fs.readFileSync(path.resolve(filePath), 'utf8');
}
