import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const outDir = resolve('docs/screenshots');
const tmpDir = resolve('.tmp/screenshots');

type Shot = {
  file: string;
  width: number;
  height: number;
  html: string;
  fullPage?: boolean;
};

const palette = {
  bg: '#f4f6f8',
  ink: '#111827',
  muted: '#586174',
  faint: '#eef1f5',
  line: '#c9d0da',
  red: '#dc2626',
  orange: '#b95c00',
  green: '#047857',
  blue: '#2563eb',
};

const css = String.raw`
  * {
    box-sizing: border-box;
  }

  html,
  body {
    margin: 0;
    width: 100%;
    min-height: 100%;
    background: ${palette.bg};
    color: ${palette.ink};
    font-family:
      Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
      sans-serif;
    letter-spacing: 0;
  }

  body {
    overflow: hidden;
  }

  .shot {
    width: 100vw;
    height: 100vh;
    padding: 40px;
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.82), rgba(244, 246, 248, 0.95)),
      ${palette.bg};
  }

  .mobile-shot {
    padding: 16px;
  }

  .shell {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .topbar,
  .row,
  .split,
  .toolbar,
  .actions,
  .metric-grid,
  .health-grid,
  .setting-row,
  .offender-row,
  .recent-row,
  .chart-header {
    display: flex;
    align-items: center;
  }

  .topbar {
    justify-content: space-between;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .logo {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: ${palette.ink};
    color: #fff;
    font-size: 28px;
    font-weight: 900;
  }

  h1,
  h2,
  h3,
  p {
    margin: 0;
  }

  h1 {
    font-size: 38px;
    line-height: 1.08;
    font-weight: 850;
  }

  h2 {
    font-size: 28px;
    line-height: 1.15;
    font-weight: 800;
  }

  h3 {
    font-size: 20px;
    line-height: 1.2;
    font-weight: 800;
  }

  .muted {
    color: ${palette.muted};
  }

  .eyebrow {
    color: ${palette.muted};
    font-size: 15px;
    font-weight: 650;
  }

  .panel,
  .card,
  .section,
  .banner {
    border: 1.5px solid ${palette.line};
    background: rgba(255, 255, 255, 0.92);
  }

  .panel {
    flex: 1;
    min-height: 0;
    padding: 28px;
    border-radius: 8px;
    overflow: hidden;
  }

  .section,
  .card,
  .banner {
    border-radius: 8px;
  }

  .section {
    padding: 22px;
  }

  .card {
    padding: 18px 20px;
  }

  .banner {
    padding: 20px 24px;
  }

  .pill,
  .button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    white-space: nowrap;
    border-radius: 999px;
    font-weight: 750;
  }

  .pill {
    min-height: 36px;
    padding: 0 16px;
    color: #fff;
    background: ${palette.red};
    font-size: 18px;
  }

  .pill.orange {
    background: ${palette.orange};
  }

  .pill.gray {
    color: ${palette.ink};
    background: #e8edf3;
  }

  .pill.green {
    background: ${palette.green};
  }

  .button {
    min-height: 42px;
    padding: 0 18px;
    border: 1.5px solid ${palette.line};
    background: #fff;
    color: ${palette.ink};
    font-size: 16px;
  }

  .button.primary {
    border-color: ${palette.ink};
    background: ${palette.ink};
    color: #fff;
  }

  .button.light {
    background: #fff;
  }

  .divider {
    height: 1px;
    background: ${palette.line};
    margin: 20px 0;
  }

  .metric-grid {
    gap: 16px;
  }

  .metric-grid .card {
    flex: 1;
  }

  .metric-label {
    color: ${palette.muted};
    font-size: 16px;
    font-weight: 650;
  }

  .metric-value {
    margin-top: 8px;
    font-size: 38px;
    line-height: 1;
    font-weight: 850;
  }

  .metric-trend {
    margin-top: 10px;
    color: ${palette.orange};
    font-size: 15px;
    font-weight: 700;
  }

  .settings-grid {
    display: grid;
    grid-template-columns: 280px 1fr;
    gap: 20px;
    min-height: 0;
    flex: 1;
  }

  .nav-list,
  .settings-list,
  .feature-list,
  .recent-list,
  .offender-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .nav-item {
    padding: 12px 14px;
    border-radius: 8px;
    color: ${palette.muted};
    font-weight: 700;
  }

  .nav-item.active {
    background: ${palette.faint};
    color: ${palette.ink};
  }

  .settings-section {
    padding: 18px 20px;
    border: 1.5px solid ${palette.line};
    border-radius: 8px;
  }

  .settings-section h3 {
    margin-bottom: 12px;
  }

  .setting-row {
    justify-content: space-between;
    min-height: 34px;
    gap: 18px;
    font-size: 15px;
    border-top: 1px solid ${palette.faint};
    padding-top: 8px;
    margin-top: 8px;
  }

  .setting-row:first-of-type {
    border-top: 0;
    padding-top: 0;
    margin-top: 0;
  }

  .setting-value {
    color: ${palette.ink};
    font-weight: 800;
  }

  .evidence-layout {
    display: grid;
    grid-template-columns: 330px 1fr;
    gap: 26px;
  }

  .score {
    font-size: 72px;
    line-height: 1;
    font-weight: 900;
  }

  .feature {
    display: grid;
    gap: 7px;
  }

  .feature-head {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    font-size: 16px;
    font-weight: 750;
  }

  .bar {
    position: relative;
    height: 10px;
    overflow: hidden;
    border-radius: 999px;
    background: ${palette.faint};
  }

  .bar > span {
    display: block;
    height: 100%;
    width: var(--w);
    border-radius: inherit;
    background: ${palette.red};
  }

  .feature-note {
    color: ${palette.muted};
    font-size: 13px;
    font-weight: 600;
  }

  .quote-list {
    display: grid;
    gap: 10px;
  }

  .quote {
    border-left: 4px solid ${palette.orange};
    background: #fff7ed;
    padding: 12px 14px;
    border-radius: 8px;
    font-size: 15px;
  }

  .actions {
    flex-wrap: wrap;
    gap: 10px;
  }

  .dashboard-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px;
  }

  .dashboard-main {
    display: grid;
    grid-template-columns: 1.5fr 0.9fr;
    gap: 16px;
  }

  .dashboard-wide {
    grid-column: 1 / -1;
  }

  .chart-header {
    justify-content: space-between;
    margin-bottom: 18px;
  }

  .chart {
    position: relative;
    height: 190px;
    display: grid;
    grid-template-columns: repeat(30, 1fr);
    align-items: end;
    gap: 7px;
    padding-top: 18px;
  }

  .threshold {
    position: absolute;
    top: 70px;
    right: 0;
    left: 0;
    border-top: 1.5px dashed #8992a1;
    color: ${palette.muted};
  }

  .threshold span {
    position: relative;
    top: -14px;
    padding-right: 8px;
    background: #fff;
  }

  .bar-stack {
    display: flex;
    flex-direction: column-reverse;
    min-height: 26px;
    overflow: hidden;
    border-radius: 6px 6px 0 0;
    background: #e4e7ed;
  }

  .bar-red {
    background: ${palette.red};
  }

  .bar-orange {
    background: ${palette.orange};
  }

  .legend {
    display: flex;
    gap: 18px;
    align-items: center;
    color: ${palette.muted};
    font-weight: 700;
  }

  .dot {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    display: inline-block;
    margin-right: 7px;
  }

  .offender-row,
  .recent-row {
    justify-content: space-between;
    gap: 14px;
    padding: 12px 0;
    border-top: 1px solid ${palette.line};
    min-width: 0;
  }

  .recent-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 700;
  }

  .recent-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }

  .health-grid {
    justify-content: space-between;
    gap: 20px;
    color: ${palette.muted};
    font-weight: 650;
  }

  .mobile-shot .panel {
    padding: 16px;
    border-radius: 8px;
  }

  .mobile-shot h1 {
    font-size: 26px;
  }

  .mobile-shot h2 {
    font-size: 24px;
  }

  .mobile-shot .score {
    font-size: 64px;
  }

  .mobile-shot .metric-grid,
  .mobile-shot .dashboard-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .mobile-shot .metric-value {
    font-size: 32px;
  }

  .mobile-shot .card,
  .mobile-shot .section,
  .mobile-shot .banner {
    padding: 14px;
  }

  .mobile-shot .button {
    min-height: 40px;
    padding: 0 14px;
    font-size: 14px;
  }

  .mobile-shot .pill {
    min-height: 32px;
    font-size: 15px;
    padding: 0 12px;
  }

  .mobile-shot .chart {
    height: 150px;
    gap: 3px;
  }

  .mobile-shot .threshold {
    top: 58px;
  }
`;

const featureRows = [
  ['Lack of personal markers', 1, 1.42, 1.419],
  ['Paragraph parallelism', 0.75, 1.33, 0.996],
  ['List formatting ratio', 0.74, 1.21, 0.895],
  ['Vocabulary banality', 0.68, 0.95, 0.646],
  ['Em dash density', 0.52, 0.66, 0.343],
  ['Sentence length variance', 0.49, 0.88, 0.431],
  ['Hedging adverbs', 0.42, 0.51, 0.214],
  ['Closing summary cadence', 0.37, 0.47, 0.174],
];

const days = [
  ...Array.from({ length: 19 }, () => ({ confirmed: 0, pending: 0 })),
  { confirmed: 1, pending: 2 },
  { confirmed: 1, pending: 2 },
  { confirmed: 2, pending: 2 },
  { confirmed: 4, pending: 3 },
  { confirmed: 4, pending: 3 },
  { confirmed: 5, pending: 3 },
  { confirmed: 6, pending: 4 },
  { confirmed: 7, pending: 5 },
  { confirmed: 3, pending: 4 },
  { confirmed: 0, pending: 0 },
  { confirmed: 0, pending: 0 },
];

function page(title: string, content: string, mobile = false): string {
  return String.raw`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title}</title>
        <style>${css}</style>
      </head>
      <body>
        <main class="shot ${mobile ? 'mobile-shot' : ''}">${content}</main>
      </body>
    </html>`;
}

function chart(): string {
  return String.raw`
    <div class="chart">
      <div class="threshold"><span>threshold</span></div>
      ${days
        .map((day) => {
          const confirmedHeight = Math.max(0, day.confirmed * 12);
          const pendingHeight = Math.max(0, day.pending * 10);
          return String.raw`<div class="bar-stack">
            <span class="bar-red" style="height: ${confirmedHeight}px"></span>
            <span class="bar-orange" style="height: ${pendingHeight}px"></span>
          </div>`;
        })
        .join('')}
    </div>`;
}

function featureBars(limit = featureRows.length): string {
  return String.raw`
    <div class="feature-list">
      ${featureRows
        .slice(0, limit)
        .map(
          ([label, score, weight, contribution]) => String.raw`
            <div class="feature">
              <div class="feature-head"><span>${label}</span><span>${Number(score).toFixed(2)}</span></div>
              <div class="bar" style="--w: ${Number(score) * 100}%"><span></span></div>
              <div class="feature-note">weight ${Number(weight).toFixed(2)} | contribution ${Number(contribution).toFixed(3)}</div>
            </div>`,
        )
        .join('')}
    </div>`;
}

function settingsShot(): string {
  return page(
    'Lighthouse settings',
    String.raw`
      <div class="shell">
        <div class="topbar">
          <div class="brand">
            <div class="logo">L</div>
            <div>
              <div class="eyebrow">r/LighthouseLab</div>
              <h1>Lighthouse settings</h1>
            </div>
          </div>
          <span class="pill green">Stage 2 active</span>
        </div>

        <div class="settings-grid">
          <aside class="panel">
            <div class="nav-list">
              <div class="nav-item active">Detection</div>
              <div class="nav-item">Stage 2 provider</div>
              <div class="nav-item">Cost controls</div>
              <div class="nav-item">Privacy</div>
              <div class="nav-item">Moderator workflow</div>
              <div class="nav-item">Digest</div>
            </div>
          </aside>

          <section class="panel settings-list" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start">
            ${settingSection('Detection thresholds', [
              ['Flag threshold', '0.95'],
              ['Gray-zone lower bound', '0.35'],
              ['Gray-zone upper bound', '0.75'],
              ['Minimum body length', '80 characters'],
              ['Ignore moderators', 'On'],
            ])}
            ${settingSection('Stage 2 provider', [
              ['Provider', 'Gemini Flash'],
              ['Model', 'gemini-2.5-flash'],
              ['API key', 'Connected'],
              ['Alternate provider', 'OpenAI'],
              ['Prompt version', 'stage2_v1'],
            ])}
            ${settingSection('Cost controls and privacy', [
              ['Daily Stage 2 budget', '$1.00'],
              ['Result cache TTL', '30 days'],
              ['PII redaction', 'On'],
              ['Provider circuit breaker', 'On'],
            ])}
            ${settingSection('Moderator workflow', [
              ['Auto-create mod notes above', '0.95'],
              ['Removal reason templates', 'Installed'],
              ['Weekly digest', 'On'],
              ['Threshold recommendations', 'On'],
            ])}
          </section>
        </div>
      </div>`,
  );
}

function settingSection(title: string, rows: [string, string][]): string {
  return String.raw`
    <div class="settings-section">
      <h3>${title}</h3>
      ${rows
        .map(
          ([label, value]) => String.raw`
            <div class="setting-row">
              <span class="muted">${label}</span>
              <span class="setting-value">${value}</span>
            </div>`,
        )
        .join('')}
    </div>`;
}

function evidenceDesktopShot(): string {
  return page(
    'Evidence desktop',
    String.raw`
      <div class="shell">
        <div class="topbar">
          <div class="brand">
            <div class="logo">L</div>
            <div>
              <div class="eyebrow">Post inspection</div>
              <h1>Evidence Panel</h1>
            </div>
          </div>
          <div class="toolbar">
            <span class="pill">AI 92%</span>
            <span class="button">Open original</span>
          </div>
        </div>

        <section class="panel">
          <div class="evidence-layout">
            <aside>
              <p class="eyebrow">u/lighthouse-mod | submitted 2m ago</p>
              <div class="divider"></div>
              <p class="muted">p(AI)</p>
              <div class="score">92%</div>
              <p class="muted" style="margin-top: 14px">Stage 1 routed this item to the LLM reviewer.</p>
              <div class="divider"></div>
              <div class="actions">
                <span class="button primary">Yes</span>
                <span class="button">No</span>
                <span class="button">Unsure</span>
                <span class="button">Apply removal reason</span>
                <span class="button">Add mod note</span>
              </div>
            </aside>

            <div>
              <h2>Stage 1 features</h2>
              <div style="height: 12px"></div>
              ${featureBars(6)}
              <div class="divider"></div>
              <h2>Stage 2 evidence</h2>
              <div style="height: 12px"></div>
              <div class="quote-list">
                <div class="quote">"layered policy with proportionality and transparency"</div>
                <div class="quote">"repeatable framework without overcorrecting"</div>
                <div class="quote">"highly regular structure across paragraphs"</div>
              </div>
              <p class="muted" style="margin-top: 14px">Gemini Flash | prompt stage2_v1 | cost 0.041 cents | cache miss</p>
            </div>
          </div>
        </section>
      </div>`,
  );
}

function evidenceMobileShot(): string {
  return page(
    'Evidence mobile',
    String.raw`
      <div class="shell">
        <div class="brand">
          <div class="logo" style="width: 40px; height: 40px; font-size: 22px">L</div>
          <div>
            <div class="eyebrow">r/LighthouseLab</div>
            <h1>Evidence Panel</h1>
          </div>
        </div>

        <section class="panel">
          <div class="row" style="justify-content: space-between; margin-bottom: 14px">
            <span class="pill">AI 92%</span>
            <span class="button">Open</span>
          </div>
          <p class="eyebrow">Post inspection</p>
          <h2 style="margin-top: 6px">High-confidence flag</h2>
          <p class="muted" style="margin-top: 6px">u/lighthouse-mod | now</p>
          <div class="divider"></div>
          <p class="muted">p(AI)</p>
          <div class="score">92%</div>
          <p class="muted" style="margin-top: 10px">Stage 1 and Stage 2 agree this looks highly generated.</p>
          <div class="actions" style="margin-top: 16px">
            <span class="button primary">Yes</span>
            <span class="button">No</span>
            <span class="button">Unsure</span>
          </div>
          <div class="divider"></div>
          <h3>Stage 2 evidence</h3>
          <div style="height: 10px"></div>
          <div class="quote-list">
            <div class="quote">"repeatable framework without overcorrecting"</div>
            <div class="quote">"highly regular paragraph structure"</div>
          </div>
        </section>
      </div>`,
    true,
  );
}

function dashboardDesktopShot(): string {
  return page(
    'Dashboard desktop',
    String.raw`
      <div class="shell">
        <div class="topbar">
          <div class="brand">
            <div class="logo">L</div>
            <div>
              <div class="eyebrow">Moderator workspace</div>
              <h1>Lighthouse Dashboard</h1>
            </div>
          </div>
          <span class="button">Mod tools</span>
        </div>

        <section class="panel" style="display: grid; gap: 16px">
          <div class="banner">
            <h2>Lighthouse recommends raising your flag threshold to 0.95.</h2>
            <p class="muted" style="margin-top: 8px">Based on 197 mod confirmations, this threshold has 81% precision with a 95% credible interval of 60%-96%.</p>
            <div class="actions" style="margin-top: 16px">
              <span class="button primary">Apply</span>
              <span class="button">Not now</span>
            </div>
          </div>

          <div class="dashboard-grid">
            ${metricCard('Items scored 30d', '92', '+ new vs last week')}
            ${metricCard('Items flagged 30d', '71', '+ new vs last week')}
            ${metricCard('Mods confirmed AI', '61', '+ new vs last week')}
            ${metricCard('Budget spent today', '$0.00', '- no change')}
          </div>

          <div class="dashboard-main">
            <section class="section">
              <div class="chart-header">
                <div>
                  <h2>Daily flags</h2>
                  <p class="muted">Last 30 days</p>
                </div>
                <p class="muted">Current threshold 0.95</p>
              </div>
              ${chart()}
              <div class="legend">
                <span><span class="dot" style="background:${palette.red}"></span>confirmed AI</span>
                <span><span class="dot" style="background:${palette.orange}"></span>awaiting feedback</span>
              </div>
            </section>

            <section class="section">
              <h2>Top offenders</h2>
              <p class="muted">High-confidence flags, 30d</p>
              <div class="offender-list" style="margin-top: 16px">
                ${offenderRow('u/lighthouse-seed-6', '9 in 30d', '7d ago')}
                ${offenderRow('u/lighthouse-seed-3', '9 in 30d', '6d ago')}
                ${offenderRow('u/lighthouse-seed-2', '9 in 30d', '6d ago')}
              </div>
            </section>

            <section class="section dashboard-wide">
              <h2>Recent detections</h2>
              <p class="muted">Latest 20 flagged items</p>
              <div class="recent-list" style="margin-top: 14px">
                ${recentRow('A structured proposal for managing online information literacy...', 'AI 90%', '3h ago')}
                ${recentRow('Highly regular structure and generic moderation advice...', 'AI 93%', '5h ago')}
                ${recentRow('Why digital literacy should be taught every year...', 'AI 89%', '7h ago')}
              </div>
            </section>
          </div>
        </section>
      </div>`,
  );
}

function dashboardMobileShot(): string {
  return page(
    'Dashboard mobile',
    String.raw`
      <div class="shell">
        <div class="brand">
          <div class="logo" style="width: 40px; height: 40px; font-size: 22px">L</div>
          <div>
            <div class="eyebrow">r/LighthouseLab</div>
            <h1>Lighthouse Dashboard</h1>
          </div>
        </div>

        <section class="panel" style="display: grid; gap: 12px">
          <div class="banner">
            <h2>Raise flag threshold to 0.95?</h2>
            <p class="muted" style="margin-top: 6px">197 confirmations, 81% precision.</p>
            <div class="actions" style="margin-top: 12px">
              <span class="button primary">Apply</span>
              <span class="button">Later</span>
            </div>
          </div>

          <div class="dashboard-grid">
            ${metricCard('Items scored 30d', '92', '+ new')}
            ${metricCard('Items flagged 30d', '71', '+ new')}
            ${metricCard('Mods confirmed AI', '61', '+ new')}
            ${metricCard('Budget today', '$0.00', 'no change')}
          </div>

          <section class="section">
            <div class="chart-header">
              <div>
                <h2>Daily flags</h2>
                <p class="muted">Last 30 days</p>
              </div>
            </div>
            <p class="muted" style="font-weight: 750">Current threshold 0.95</p>
            ${chart()}
            <div class="legend">
              <span><span class="dot" style="background:${palette.red}"></span>confirmed AI</span>
              <span><span class="dot" style="background:${palette.orange}"></span>awaiting feedback</span>
            </div>
          </section>
        </section>
      </div>`,
    true,
  );
}

function metricCard(label: string, value: string, trend: string): string {
  return String.raw`
    <div class="card">
      <div class="metric-label">${label}</div>
      <div class="metric-value">${value}</div>
      <div class="metric-trend">${trend}</div>
    </div>`;
}

function offenderRow(user: string, count: string, when: string): string {
  return String.raw`
    <div class="offender-row">
      <span style="font-weight: 750; text-decoration: underline">${user}</span>
      <span>${count}</span>
      <span class="muted">${when}</span>
    </div>`;
}

function recentRow(title: string, score: string, when: string): string {
  return String.raw`
    <div class="recent-row">
      <span class="recent-title">${title}</span>
      <div class="recent-meta">
        <span class="pill">${score}</span>
        <span>post</span>
        <span>${when}</span>
        <span class="muted" style="text-decoration: underline">Permalink</span>
      </div>
    </div>`;
}

const shots: Shot[] = [
  { file: '01-settings.png', width: 1280, height: 900, html: settingsShot() },
  { file: '02-evidence-desktop.png', width: 1280, height: 900, html: evidenceDesktopShot() },
  { file: '03-evidence-mobile.png', width: 390, height: 844, html: evidenceMobileShot() },
  {
    file: '04-dashboard-desktop.png',
    width: 1280,
    height: 1200,
    html: dashboardDesktopShot(),
  },
  { file: '05-dashboard-mobile.png', width: 390, height: 844, html: dashboardMobileShot() },
];

async function main(): Promise<void> {
  await mkdir(outDir, { recursive: true });
  await mkdir(tmpDir, { recursive: true });

  const browser = await chromium.launch();
  try {
    for (const shot of shots) {
      const htmlPath = join(tmpDir, shot.file.replace('.png', '.html'));
      await writeFile(htmlPath, shot.html, 'utf8');

      const page = await browser.newPage({
        viewport: { width: shot.width, height: shot.height },
        deviceScaleFactor: 1,
        colorScheme: 'light',
      });
      await page.goto(pathToFileURL(htmlPath).toString(), { waitUntil: 'networkidle' });
      await page.screenshot({
        path: join(outDir, shot.file),
        fullPage: shot.fullPage ?? false,
        type: 'png',
      });
      await page.close();
      console.log(`Wrote ${join(outDir, shot.file)}`);
    }
  } finally {
    await browser.close();
  }
}

await main();
