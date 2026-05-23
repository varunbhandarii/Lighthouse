import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('moderator UI state copy', () => {
  it('keeps dashboard empty states helpful', () => {
    const recentFeed = read('src/client/components/RecentFeed.tsx');
    const topOffenders = read('src/client/components/TopOffenders.tsx');
    const headlines = read('src/client/components/HeadlineCards.tsx');

    expect(recentFeed).toContain('Lighthouse has not seen anything to flag yet.');
    expect(topOffenders).toContain('High-confidence flags, {topOffenders[0]?.windowDays ?? 30}d');
    expect(topOffenders).toContain('{offender.count} in {offender.windowDays}d');
    expect(headlines).toContain('previous === 0 && current === 0');
    expect(headlines).toContain("comparisonLabel = 'previous window'");
    expect(headlines).toContain('comparisonLabel');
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

  it('keeps checked empty, loading, and error states in source', () => {
    const dashboard = read('src/client/lighthouse.tsx');
    const evidencePanel = read('src/client/components/EvidencePanel.tsx');
    const combined = `${dashboard}\n${evidencePanel}`;

    for (const copy of [
      'Preparing the console',
      'Could not open Lighthouse',
      'Loading settings',
      'Could not load settings',
      'Dashboard unavailable',
      'No flags recorded yet.',
      'No high-confidence repeat authors yet.',
      'New flags will appear here as soon as the detector records them.',
      'No score yet',
    ]) {
      expect(combined).toContain(copy);
    }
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
    expect(css).toContain('.chart-plot');
    expect(css).toContain('.chart-axis span:not(.is-major)');
    expect(css).toContain('repeat(var(--chart-count, 30), minmax(0, 1fr))');
    expect(css).toContain('animation: pulse 1.2s ease-in-out infinite');
    expect(primitives).toContain('role="img"');
    expect(primitives).toContain('tabIndex={0}');
    expect(primitives).toContain("'--chart-count': String(Math.max(rows.length, 1))");
    expect(primitives).toContain('const labels = axisLabels(rows)');
    expect(primitives).toContain('gridColumn: `${label.start + 1} / span ${label.span}`');
    expect(primitives).toContain("parsed.toLocaleDateString('en-US'");
    expect(primitives).toContain('role="meter"');
    expect(dashboard).toContain('/api/lighthouse/dashboard?range=');
    expect(dashboard).toContain('High-confidence flags, {rangeDays}d');
    expect(dashboard).toContain('{offender.count} in {offender.windowDays}d');
    expect(dashboard).toContain("card.comparisonLabel ?? 'previous window'");
    expect(dashboard).toContain('/api/lighthouse/settings');
    expect(dashboard).toContain('/api/lighthouse/settings/test-connection');
    expect(dashboard).toContain('Open app settings');
  });

  it('keeps dashboard range windows wired through the API', () => {
    const api = read('src/server/routes/api.ts');

    expect(api).toContain('loadHeadlineCards(subredditName, now, rangeDays)');
    expect(api).toContain('loadTopOffenders(subredditName, now, rangeDays)');
    expect(api).toContain('Items scored ${rangeDays}d');
    expect(api).toContain('Items flagged ${rangeDays}d');
    expect(api).toContain('now - daysToMs(rangeDays)');
    expect(api).toContain('windowDays: rangeDays');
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

function read(filePath: string): string {
  return fs.readFileSync(path.resolve(filePath), 'utf8');
}
