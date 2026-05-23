/* eslint-disable react-refresh/only-export-components */
import './index.css';

import { navigateTo } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  AuditEntryView,
  DashboardActionResponse,
  DashboardRangeDays,
  DashboardRecommendationView,
  DashboardResponse,
  HeadlineCardView,
  LighthouseInitResponse,
  LighthouseRoute,
  LighthouseSettingsEditableView,
  LighthouseSettingsResponse,
  LighthouseSettingsTestResponse,
  LighthouseSettingsUpdateResponse,
  ModeratorFeedback,
  OffenderView,
  RecentDetectionView,
  RemovalReasonPromptView,
  SystemHealthView,
} from '../shared/api';
import { FlagsChart, LhMark, Sparkline, VerdictChip } from './components/DesignPrimitives';
import { EvidencePanel } from './components/EvidencePanel';
import { bandFor } from './components/verdictTheme';
import { useCompactViewport } from './hooks/useCompactViewport';

type InitState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; route: LighthouseRoute };

type ConsoleView = 'overview' | 'queue' | 'settings';
type RangeDays = DashboardRangeDays;

function LighthouseApp() {
  const [state, setState] = useState<InitState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    fetch('/api/lighthouse/init')
      .then(async (response) => {
        const body = (await response.json()) as LighthouseInitResponse;
        if (!response.ok || body.status !== 'ok') {
          throw new Error(body.status === 'error' ? body.message : 'Could not load Lighthouse.');
        }
        if (!cancelled) {
          setState({ status: 'ready', route: body.route });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'loading') {
    return (
      <BasicShell title="Opening Lighthouse">
        <LoadingCard title="Preparing the console" body="Reading the current app context." />
      </BasicShell>
    );
  }

  if (state.status === 'error') {
    return (
      <BasicShell title="Lighthouse">
        <StateCard title="Could not open Lighthouse" body={state.message} />
      </BasicShell>
    );
  }

  return state.route.kind === 'panel' ? <EvidencePanel route={state.route} /> : <ConsoleApp />;
}

function ConsoleApp() {
  const [view, setView] = useState<ConsoleView>('overview');
  const [rangeDays, setRangeDays] = useState<RangeDays>(30);
  const { data, status, error, refresh } = useDashboardData(rangeDays);
  const compact = useCompactViewport();

  return (
    <main className={`console${compact ? ' mobile-embed-console' : ''}`}>
      {!compact ? (
        <header className="console-topbar">
          <div className="brand">
            <LhMark />
            <div>
              <p>Lighthouse</p>
              <span>{data?.subredditName ? `r/${data.subredditName}` : 'Moderator console'}</span>
            </div>
          </div>
          <nav className="nav-tabs" aria-label="Lighthouse views">
            {(['overview', 'queue', 'settings'] as const).map((item) => (
              <button
                key={item}
                type="button"
                aria-current={view === item ? 'page' : undefined}
                className={view === item ? 'is-active' : ''}
                onClick={() => setView(item)}
              >
                {viewLabel(item)}
              </button>
            ))}
          </nav>
        </header>
      ) : null}

      <section className="console-main">
        {status === 'loading' ? (
          <DashboardSkeleton />
        ) : status === 'error' ? (
          <StateCard title="Dashboard unavailable" body={error ?? 'Try again in a moment.'}>
            <button className="btn btn-primary" type="button" onClick={refresh}>
              Retry
            </button>
          </StateCard>
        ) : data ? (
          compact ? (
            <MobileConsoleView
              data={data}
              rangeDays={rangeDays}
              refresh={refresh}
              setRangeDays={setRangeDays}
              setView={setView}
              view={view}
            />
          ) : (
            <>
              {view === 'overview' ? (
                <OverviewView
                  data={data}
                  rangeDays={rangeDays}
                  refresh={refresh}
                  setRangeDays={setRangeDays}
                  setView={setView}
                />
              ) : null}
              {view === 'queue' ? <QueueView data={data} refresh={refresh} /> : null}
              {view === 'settings' ? <SettingsView refreshDashboard={refresh} /> : null}
            </>
          )
        ) : null}
      </section>
    </main>
  );
}

function MobileConsoleView({
  data,
  rangeDays,
  refresh,
  setRangeDays,
  setView,
  view,
}: {
  data: DashboardOk;
  rangeDays: RangeDays;
  refresh: () => void;
  setRangeDays: (value: RangeDays) => void;
  setView: (view: ConsoleView) => void;
  view: ConsoleView;
}) {
  return (
    <section className="mobile-shell mobile-dashboard" aria-label="Lighthouse mobile console">
      <MobileBrand subtitle={`r/${data.subredditName}`} />
      <MobileNavTabs setView={setView} view={view} />
      {view === 'overview' ? (
        <MobileOverviewView
          data={data}
          rangeDays={rangeDays}
          refresh={refresh}
          setRangeDays={setRangeDays}
          setView={setView}
        />
      ) : null}
      {view === 'queue' ? <MobileQueueView rows={data.recent} refresh={refresh} /> : null}
      {view === 'settings' ? <MobileSettingsView refreshDashboard={refresh} /> : null}
    </section>
  );
}

function MobileBrand({ subtitle }: { subtitle: string }) {
  return (
    <header className="mobile-brand-row">
      <LhMark size={34} />
      <div>
        <p>Lighthouse</p>
        <span>{subtitle}</span>
      </div>
    </header>
  );
}

function MobileNavTabs({
  setView,
  view,
}: {
  setView: (view: ConsoleView) => void;
  view: ConsoleView;
}) {
  return (
    <nav className="mobile-tabs" aria-label="Lighthouse views">
      {(['overview', 'queue', 'settings'] as const).map((item) => (
        <button
          key={item}
          type="button"
          aria-current={view === item ? 'page' : undefined}
          onClick={() => setView(item)}
        >
          {viewLabel(item)}
        </button>
      ))}
    </nav>
  );
}

function MobileOverviewView({
  data,
  rangeDays,
  refresh,
  setRangeDays,
  setView,
}: {
  data: DashboardOk;
  rangeDays: RangeDays;
  refresh: () => void;
  setRangeDays: (value: RangeDays) => void;
  setView: (view: ConsoleView) => void;
}) {
  const pending = data.recent.find((item) => !item.voted);
  const pendingCount = data.recent.filter((item) => !item.voted).length;
  const topScore = pending?.pAi ?? Math.max(0, ...data.recent.map((item) => item.pAi));
  const flagged = data.cards.find((card) => card.id === 'flagged30d') ?? data.cards[1];
  const confirmed = data.cards.find((card) => card.id === 'confirmedAi') ?? data.cards[2];
  const spend = data.cards.find((card) => card.format === 'currency') ?? data.cards[3];
  const showRecommendation = Boolean(data.recommendation && !data.recommendation.dismissed);

  return (
    <div className={`mobile-pane mobile-overview-pane${showRecommendation ? ' has-recommendation' : ''}`}>
      <section className="mobile-title-block">
        <p className="eyebrow">Moderator workspace</p>
        <h1>Lighthouse Dashboard</h1>
        <p>{pendingCount} flagged items are waiting for moderator feedback.</p>
      </section>

      {showRecommendation && data.recommendation ? (
        <MobileRecommendationStrip recommendation={data.recommendation} refresh={refresh} />
      ) : null}

      <section className="mobile-next-card">
        <div>
          <p className="eyebrow">Review queue</p>
          <h2>{pending ? 'Next item needs a call' : 'Queue is clear'}</h2>
          <p>{pending?.excerpt ?? 'New flags will appear here as soon as the detector records them.'}</p>
        </div>
        <div className="mobile-range-switch" aria-label="Chart range">
          {([7, 30, 90] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-current={rangeDays === value ? 'page' : undefined}
              onClick={() => setRangeDays(value)}
            >
              {value}d
            </button>
          ))}
        </div>
        <div className="mobile-queue-strip" aria-label="Queue summary">
          <span>
            <strong>{flagged ? formatCardValue(flagged) : '0'}</strong>
            <small>flagged</small>
          </span>
          <span>
            <strong>{confirmed ? formatCardValue(confirmed) : '0'}</strong>
            <small>confirmed</small>
          </span>
          <span>
            <strong>{spend ? formatCardValue(spend) : '$0.00'}</strong>
            <small>spent</small>
          </span>
        </div>
        <div className="mobile-next-actions">
          <VerdictChip value={topScore} compact />
          <button className="btn btn-primary" type="button" onClick={() => setView('queue')}>
            Open queue
          </button>
        </div>
      </section>
    </div>
  );
}

function MobileRecommendationStrip({
  recommendation,
  refresh,
}: {
  recommendation: DashboardRecommendationView;
  refresh: () => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);

  async function post(path: string) {
    setPending(path);
    const result = await postDashboardAction(path);
    setPending(null);
    setNotice({ tone: result.status === 'ok' ? 'success' : 'error', message: result.message });
    if (result.status === 'ok') {
      refresh();
    }
  }

  return (
    <section className="mobile-recommendation">
      <div>
        <strong>Threshold {recommendation.recommended.toFixed(2)}</strong>
        <span>{Math.round(recommendation.precision * 100)}% precision</span>
      </div>
      <button
        className="btn btn-secondary"
        type="button"
        disabled={pending !== null}
        onClick={() => void post('/api/lighthouse/dashboard/recommendation/apply')}
      >
        Apply
      </button>
      <button
        className="link-btn"
        type="button"
        disabled={pending !== null}
        onClick={() => void post('/api/lighthouse/dashboard/recommendation/dismiss')}
      >
        Later
      </button>
      <InlineNotice notice={notice} />
    </section>
  );
}

function MobileQueueView({
  refresh,
  rows,
}: {
  refresh: () => void;
  rows: RecentDetectionView[];
}) {
  const [page, setPage] = useState(0);
  const pageSize = 2;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);

  return (
    <div className="mobile-pane mobile-queue-pane">
      <div className="mobile-pane-heading">
        <div>
          <p className="eyebrow">Review queue</p>
          <h1>Flagged content</h1>
        </div>
        <span>
          {safePage + 1}/{pageCount}
        </span>
      </div>

      {visibleRows.length === 0 ? (
        <p className="empty-copy">No flags recorded yet.</p>
      ) : (
        <div className="mobile-feed-list">
          {visibleRows.map((row) => (
            <MobileRecentRow key={row.contentId} row={row} refresh={refresh} />
          ))}
        </div>
      )}

      <div className="mobile-pager">
        <button
          className="btn btn-secondary"
          type="button"
          disabled={safePage === 0}
          onClick={() => setPage((value) => Math.max(0, value - 1))}
        >
          Prev
        </button>
        <button
          className="btn btn-primary"
          type="button"
          disabled={safePage >= pageCount - 1}
          onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function MobileRecentRow({
  refresh,
  row,
}: {
  refresh: () => void;
  row: RecentDetectionView;
}) {
  const [notice, setNotice] = useState<ActionNotice | null>(
    row.voted ? { tone: 'success', message: 'Recorded' } : null,
  );
  const [pending, setPending] = useState<ModeratorFeedback | null>(null);

  async function feedback(value: ModeratorFeedback) {
    setPending(value);
    const result = await postPanelAction('/api/lighthouse/actions/feedback', {
      contentId: row.contentId,
      feedback: value,
    });
    setPending(null);
    setNotice({ tone: result.status === 'ok' ? 'success' : 'error', message: result.message });
    if (result.status === 'ok') {
      refresh();
    }
  }

  return (
    <article className="mobile-feed-row">
      <button className="mobile-feed-title" type="button" onClick={() => void openPanel(row.contentId)}>
        {row.excerpt}
      </button>
      <div className="mobile-feed-meta">
        <VerdictChip value={row.pAi} compact />
        <span>{row.kind}</span>
        <span>{relativeAge(row.ageMs)}</span>
        {row.permalink ? (
          <button
            className="link-btn"
            type="button"
            onClick={() => navigateTo(`https://www.reddit.com${row.permalink}`)}
          >
            Link
          </button>
        ) : null}
      </div>
      {notice ? (
        <span className={`row-notice ${notice.tone}`}>{notice.message}</span>
      ) : (
        <div className="mobile-feedback" aria-label={`Feedback for ${row.contentId}`}>
          {(['YES', 'NO', 'UNSURE'] as const).map((value) => (
            <button
              key={value}
              className="btn btn-secondary"
              type="button"
              disabled={pending !== null}
              onClick={() => void feedback(value)}
            >
              {pending === value ? 'Saving' : feedbackLabel(value)}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function MobileSettingsView({ refreshDashboard }: { refreshDashboard: () => void }) {
  const { data, status, error, refresh } = useSettingsData();

  if (status === 'loading') {
    return (
      <div className="mobile-pane">
        <LoadingCard title="Loading settings" body="Reading detector controls." />
      </div>
    );
  }

  if (status === 'error' || !data) {
    return (
      <div className="mobile-pane">
        <StateCard title="Could not load settings" body={error ?? 'Try again in a moment.'}>
          <button className="btn btn-primary" type="button" onClick={refresh}>
            Retry
          </button>
        </StateCard>
      </div>
    );
  }

  return (
    <MobileSettingsForm
      data={data}
      refresh={() => {
        refresh();
        refreshDashboard();
      }}
    />
  );
}

function MobileSettingsForm({ data, refresh }: { data: SettingsOk; refresh: () => void }) {
  const [values, setValues] = useState<LighthouseSettingsEditableView>(data.values);
  const [section, setSection] = useState<'llm' | 'thresholds' | 'scope' | 'automation'>('llm');
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [pending, setPending] = useState<'save' | 'test' | null>(null);

  async function save() {
    setPending('save');
    const response = await fetch('/api/lighthouse/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ values }),
    });
    const body = (await response.json()) as LighthouseSettingsUpdateResponse;
    setPending(null);
    if (body.status === 'ok') {
      setValues(body.values);
      setNotice({ tone: 'success', message: body.message });
      refresh();
      return;
    }

    setNotice({ tone: 'error', message: body.errors?.join(' ') ?? body.message });
  }

  async function testConnection() {
    setPending('test');
    const response = await fetch('/api/lighthouse/settings/test-connection', { method: 'POST' });
    const body = (await response.json()) as LighthouseSettingsTestResponse;
    setPending(null);
    if (body.status === 'ok') {
      setNotice({
        tone: 'success',
        message: `${body.model} replied in ${Math.round(body.latencyMs)}ms.`,
      });
      return;
    }
    setNotice({ tone: 'error', message: body.message });
  }

  return (
    <div className="mobile-pane mobile-settings-pane">
      <div className="mobile-pane-heading">
        <div>
          <p className="eyebrow">Controls</p>
          <h1>Settings</h1>
        </div>
        <span className={data.hasLlmApiKey ? 'status-pill ok' : 'status-pill warn'}>
          Key {data.hasLlmApiKey ? 'set' : 'missing'}
        </span>
      </div>

      <div className="mobile-section-tabs" aria-label="Settings sections">
        {(['llm', 'thresholds', 'scope', 'automation'] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-current={section === item ? 'page' : undefined}
            onClick={() => setSection(item)}
          >
            {settingsSectionLabel(item)}
          </button>
        ))}
      </div>

      <section className={`mobile-settings-card mobile-settings-card-${section}`}>
        {section === 'llm' ? (
          <>
            <label className="field compact-field">
              <span>Provider</span>
              <select
                value={values.llmProvider}
                onChange={(event) => setValues({ ...values, llmProvider: event.target.value })}
              >
                {data.providerOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <ToggleField
              checked={values.enableStage2}
              label="Enable LLM review"
              onChange={(enableStage2) => setValues({ ...values, enableStage2 })}
            />
            <NumberField
              label="Daily budget"
              max={50}
              min={0}
              step={0.25}
              suffix="USD"
              value={values.dailyBudgetUSD}
              onChange={(dailyBudgetUSD) => setValues({ ...values, dailyBudgetUSD })}
            />
          </>
        ) : null}

        {section === 'thresholds' ? (
          <>
            <NumberField
              label="Lower gray-zone"
              max={1}
              min={0}
              step={0.01}
              value={values.thresholdLow}
              onChange={(thresholdLow) => setValues({ ...values, thresholdLow })}
            />
            <NumberField
              label="Flag threshold"
              max={1}
              min={0}
              step={0.01}
              value={values.flagThreshold}
              onChange={(flagThreshold) => setValues({ ...values, flagThreshold })}
            />
            <NumberField
              label="Upper gray-zone"
              max={1}
              min={0}
              step={0.01}
              value={values.thresholdHigh}
              onChange={(thresholdHigh) => setValues({ ...values, thresholdHigh })}
            />
            <NumberField
              label="Auto mod-note"
              max={1}
              min={0}
              step={0.01}
              value={values.autoModNoteAt}
              onChange={(autoModNoteAt) => setValues({ ...values, autoModNoteAt })}
            />
          </>
        ) : null}

        {section === 'scope' ? (
          <>
            <NumberField
              label="Minimum length"
              max={1000}
              min={20}
              step={10}
              suffix="chars"
              value={values.minBodyLength}
              onChange={(minBodyLength) => setValues({ ...values, minBodyLength })}
            />
            <ToggleField
              checked={values.scopePosts}
              label="Score posts"
              onChange={(scopePosts) => setValues({ ...values, scopePosts })}
            />
            <ToggleField
              checked={values.scopeComments}
              label="Score comments"
              onChange={(scopeComments) => setValues({ ...values, scopeComments })}
            />
            <ToggleField
              checked={values.ignoreModerators}
              label="Ignore moderators"
              onChange={(ignoreModerators) => setValues({ ...values, ignoreModerators })}
            />
            <ToggleField
              checked={values.ignoreContributors}
              label="Ignore approved"
              onChange={(ignoreContributors) => setValues({ ...values, ignoreContributors })}
            />
          </>
        ) : null}

        {section === 'automation' ? (
          <>
            <ToggleField
              checked={values.calibrationAuto}
              label="Auto-calibration"
              onChange={(calibrationAuto) => setValues({ ...values, calibrationAuto })}
            />
            <ToggleField
              checked={values.weeklyDigestEnabled}
              label="Weekly digest"
              onChange={(weeklyDigestEnabled) => setValues({ ...values, weeklyDigestEnabled })}
            />
          </>
        ) : null}
      </section>

      <div className="mobile-settings-actions">
        <button className="btn btn-secondary" type="button" onClick={() => navigateTo(data.settingsUrl)}>
          App settings
        </button>
        <button
          className="btn btn-secondary"
          type="button"
          disabled={pending !== null}
          onClick={() => void testConnection()}
        >
          {pending === 'test' ? 'Testing' : 'Test'}
        </button>
        <button
          className="btn btn-primary"
          type="button"
          disabled={pending !== null}
          onClick={() => void save()}
        >
          {pending === 'save' ? 'Saving' : 'Save'}
        </button>
      </div>
      <InlineNotice notice={notice} />
    </div>
  );
}

function OverviewView({
  data,
  rangeDays,
  refresh,
  setRangeDays,
  setView,
}: {
  data: DashboardOk;
  rangeDays: RangeDays;
  refresh: () => void;
  setRangeDays: (value: RangeDays) => void;
  setView: (view: ConsoleView) => void;
}) {
  return (
    <div className="dash">
      <section className="dash-head">
        <div>
          <p className="eyebrow">Moderator workspace</p>
          <h1>Lighthouse Dashboard</h1>
          <p className="dash-sub">
            {data.recent.filter((item) => !item.voted).length} flagged items are waiting for
            moderator feedback.
          </p>
        </div>
        <div className="range-switch" aria-label="Chart range">
          {([7, 30, 90] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={rangeDays === value ? 'is-active' : ''}
              onClick={() => setRangeDays(value)}
            >
              {value}d
            </button>
          ))}
        </div>
      </section>

      <div className="dash-hero">
        <QueueHero data={data} setView={setView} />
        <CalibrationCard recommendation={data.recommendation} refresh={refresh} />
      </div>

      <RemovalReasonCard
        manageUrl={data.removalReasonManageUrl}
        prompt={data.removalReasonPrompt}
        refresh={refresh}
        subredditName={data.subredditName}
      />

      <KpiStrip cards={data.cards} chart={data.chart} />

      <div className="dash-grid">
        <ChartCard data={data} rangeDays={rangeDays} />
        <TopOffendersCard offenders={data.offenders} rangeDays={rangeDays} />
      </div>

      <RecentDetectionsCard rows={data.recent} refresh={refresh} />
      <SystemHealthCard health={data.health} />
    </div>
  );
}

function QueueHero({ data, setView }: { data: DashboardOk; setView: (view: ConsoleView) => void }) {
  const pending = data.recent.find((item) => !item.voted);
  const topScore = Math.max(0, ...data.recent.map((item) => item.pAi));

  return (
    <section className="card queue-card">
      <div>
        <p className="eyebrow">Review queue</p>
        <h2>{pending ? 'Next item needs a call' : 'Queue is clear'}</h2>
        <p>
          {pending
            ? pending.excerpt
            : 'New flags will appear here as soon as the detector records them.'}
        </p>
      </div>
      <div className="queue-score">
        <VerdictChip value={topScore} />
        <button className="btn btn-primary" type="button" onClick={() => setView('queue')}>
          Open queue
        </button>
      </div>
    </section>
  );
}

function CalibrationCard({
  recommendation,
  refresh,
}: {
  recommendation: DashboardRecommendationView | null;
  refresh: () => void;
}) {
  const [status, setStatus] = useState<ActionNotice | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  if (!recommendation || recommendation.dismissed) {
    return (
      <section className="card calib-card">
        <p className="eyebrow">Calibration</p>
        <h2>No threshold change pending</h2>
        <p>Recommendations appear here after enough moderator feedback lands.</p>
      </section>
    );
  }

  async function post(path: string) {
    setPending(path);
    const result = await postDashboardAction(path);
    setPending(null);
    setStatus({ tone: result.status === 'ok' ? 'success' : 'error', message: result.message });
    if (result.status === 'ok') {
      refresh();
    }
  }

  return (
    <section className="card calib-card">
      <p className="eyebrow">Calibration</p>
      <h2>Recommended threshold {recommendation.recommended.toFixed(2)}</h2>
      <p>
        Precision is {Math.round(recommendation.precision * 100)}% from{' '}
        {recommendation.evidenceCount} mod confirmations.
      </p>
      <div className="button-row">
        <button
          className="btn btn-primary"
          type="button"
          disabled={pending !== null}
          onClick={() => void post('/api/lighthouse/dashboard/recommendation/apply')}
        >
          {pending?.includes('apply') ? 'Applying' : 'Apply'}
        </button>
        <button
          className="btn btn-secondary"
          type="button"
          disabled={pending !== null}
          onClick={() => void post('/api/lighthouse/dashboard/recommendation/dismiss')}
        >
          Not now
        </button>
      </div>
      <InlineNotice notice={status} />
    </section>
  );
}

function RemovalReasonCard({
  manageUrl,
  prompt,
  refresh,
  subredditName,
}: {
  manageUrl: string;
  prompt: RemovalReasonPromptView | null;
  refresh: () => void;
  subredditName: string;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionNotice | null>(null);

  async function post(path: string) {
    setPending(path);
    const result = await postDashboardAction(path);
    setPending(null);
    setNotice({ tone: result.status === 'ok' ? 'success' : 'error', message: result.message });
    if (result.status === 'ok') {
      refresh();
    }
  }

  return (
    <section className="card setup-card">
      <div>
        <p className="eyebrow">Removal reasons</p>
        <h2>{prompt ? 'Install suggested templates' : 'Templates ready to manage'}</h2>
        <p>
          {prompt
            ? `Add ${prompt.templates.length} Lighthouse templates to r/${subredditName}.`
            : 'Open Reddit mod tools anytime to edit the configured templates.'}
        </p>
        <InlineNotice notice={notice} />
      </div>
      <div className="button-row">
        <button
          className="btn btn-primary"
          type="button"
          disabled={pending !== null}
          onClick={() => void post('/api/lighthouse/dashboard/removal-reasons/install')}
        >
          {pending?.includes('install') ? 'Installing' : 'Install'}
        </button>
        {prompt ? (
          <button
            className="btn btn-secondary"
            type="button"
            disabled={pending !== null}
            onClick={() => void post('/api/lighthouse/dashboard/removal-reasons/dismiss')}
          >
            Skip
          </button>
        ) : null}
        <button className="btn btn-secondary" type="button" onClick={() => navigateTo(manageUrl)}>
          Manage
        </button>
      </div>
    </section>
  );
}

function KpiStrip({ cards, chart }: { cards: HeadlineCardView[]; chart: DashboardOk['chart'] }) {
  const spark = chart.map((row) => row.confirmedAi + row.awaitingFeedback);
  return (
    <section className="kpi-strip" aria-label="Headline metrics">
      {cards.map((card) => (
        <article key={card.id} className="kpi">
          <div>
            <p>{card.label}</p>
            <strong>{formatCardValue(card)}</strong>
            <span>{deltaLabel(card)}</span>
          </div>
          <Sparkline values={spark} />
        </article>
      ))}
    </section>
  );
}

function ChartCard({ data, rangeDays }: { data: DashboardOk; rangeDays: RangeDays }) {
  return (
    <section className="card chart-section">
      <div className="section-title">
        <div>
          <h2>Daily flags</h2>
          <p>Last {rangeDays} days</p>
        </div>
        <span>Current threshold {data.activeThreshold.toFixed(2)}</span>
      </div>
      <FlagsChart rows={data.chart} threshold={data.activeThreshold} />
      <div className="legend">
        <span>
          <i className="legend-confirmed" /> confirmed AI
        </span>
        <span>
          <i className="legend-waiting" /> awaiting feedback
        </span>
      </div>
    </section>
  );
}

function TopOffendersCard({
  offenders,
  rangeDays,
}: {
  offenders: OffenderView[];
  rangeDays: RangeDays;
}) {
  const [limit, setLimit] = useState(3);
  return (
    <section className="card offenders-card">
      <div className="section-title">
        <div>
          <h2>Top offenders</h2>
          <p>High-confidence flags, {rangeDays}d</p>
        </div>
        {offenders.length > 3 ? (
          <button className="link-btn" type="button" onClick={() => setLimit(limit === 3 ? 10 : 3)}>
            {limit === 3 ? 'Show top 10' : 'Show less'}
          </button>
        ) : null}
      </div>
      {offenders.length === 0 ? (
        <p className="empty-copy">No high-confidence repeat authors yet.</p>
      ) : (
        <div className="offender-list">
          {offenders.slice(0, limit).map((offender) => (
            <OffenderRow key={offender.authorId} offender={offender} />
          ))}
        </div>
      )}
    </section>
  );
}

function OffenderRow({ offender }: { offender: OffenderView }) {
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [pending, setPending] = useState(false);

  async function addNote() {
    setPending(true);
    const result = await postDashboardAction('/api/lighthouse/dashboard/offenders/mod-note', {
      authorName: offender.username,
      contentId: offender.lastContentId,
    });
    setPending(false);
    setNotice({ tone: result.status === 'ok' ? 'success' : 'error', message: result.message });
  }

  return (
    <div className="offender-row">
      <a href={offender.profileUrl} onClick={(event) => openViaNavigate(event, offender.profileUrl)}>
        u/{offender.username}
      </a>
      <strong>
        {offender.count} in {offender.windowDays}d
      </strong>
      <span>{relativeTime(offender.lastFlagAt)}</span>
      <div className="row-actions">
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => navigateTo(offender.profileUrl)}
        >
          View profile
        </button>
        <button className="btn btn-secondary" type="button" disabled={pending} onClick={addNote}>
          {pending ? 'Adding' : 'Add mod note'}
        </button>
      </div>
      <InlineNotice notice={notice} />
    </div>
  );
}

function RecentDetectionsCard({
  rows,
  refresh,
}: {
  rows: RecentDetectionView[];
  refresh: () => void;
}) {
  return (
    <section className="card recent-card">
      <div className="section-title">
        <div>
          <h2>Recent detections</h2>
          <p>Latest 20 flagged items</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="empty-copy">No flags recorded yet.</p>
      ) : (
        <div className="feed-list">
          {rows.map((row) => (
            <RecentRow key={row.contentId} row={row} refresh={refresh} />
          ))}
        </div>
      )}
    </section>
  );
}

function RecentRow({ row, refresh }: { row: RecentDetectionView; refresh: () => void }) {
  const [notice, setNotice] = useState<ActionNotice | null>(
    row.voted ? { tone: 'success', message: 'Feedback recorded' } : null,
  );
  const [pending, setPending] = useState<string | null>(null);

  async function feedback(value: ModeratorFeedback) {
    setPending(value);
    const result = await postPanelAction('/api/lighthouse/actions/feedback', {
      contentId: row.contentId,
      feedback: value,
    });
    setPending(null);
    setNotice({ tone: result.status === 'ok' ? 'success' : 'error', message: result.message });
    if (result.status === 'ok') {
      refresh();
    }
  }

  return (
    <article className="feed-row">
      <button className="feed-title" type="button" onClick={() => void openPanel(row.contentId)}>
        {row.excerpt}
      </button>
      <VerdictChip value={row.pAi} compact />
      <span>{row.kind}</span>
      <span>{relativeAge(row.ageMs)}</span>
      {row.permalink ? (
        <a
          href={`https://www.reddit.com${row.permalink}`}
          onClick={(event) => openViaNavigate(event, `https://www.reddit.com${row.permalink}`)}
        >
          Permalink
        </a>
      ) : null}
      {notice ? (
        <span className={`row-notice ${notice.tone}`}>{notice.message}</span>
      ) : (
        <div className="inline-feedback" aria-label={`Feedback for ${row.contentId}`}>
          {(['YES', 'NO', 'UNSURE'] as const).map((value) => (
            <button
              key={value}
              className="btn btn-secondary"
              type="button"
              disabled={pending !== null}
              onClick={() => void feedback(value)}
            >
              {pending === value ? 'Saving' : feedbackLabel(value)}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function QueueView({ data, refresh }: { data: DashboardOk; refresh: () => void }) {
  const [filter, setFilter] = useState<'all' | 'high' | 'mid' | 'pending' | 'recorded'>('all');
  const rows = useMemo(
    () =>
      data.recent.filter((row) => {
        if (filter === 'high') {
          return bandFor(row.pAi) === 'high';
        }
        if (filter === 'mid') {
          return bandFor(row.pAi) === 'mid';
        }
        if (filter === 'pending') {
          return !row.voted;
        }
        if (filter === 'recorded') {
          return row.voted;
        }
        return true;
      }),
    [data.recent, filter],
  );

  return (
    <div className="queue-view">
      <section className="dash-head">
        <div>
          <p className="eyebrow">Review queue</p>
          <h1>Flagged content</h1>
          <p className="dash-sub">Open evidence panels or record quick feedback from this list.</p>
        </div>
        <div className="filter-tabs" aria-label="Queue filters">
          {(['all', 'high', 'mid', 'pending', 'recorded'] as const).map((item) => (
            <button
              key={item}
              className={filter === item ? 'is-active' : ''}
              type="button"
              onClick={() => setFilter(item)}
            >
              {queueFilterLabel(item)}
            </button>
          ))}
        </div>
      </section>
      <RecentDetectionsCard rows={rows} refresh={refresh} />
    </div>
  );
}

function SettingsView({ refreshDashboard }: { refreshDashboard: () => void }) {
  const { data, status, error, refresh } = useSettingsData();

  if (status === 'loading') {
    return <LoadingCard title="Loading settings" body="Reading current detector controls." />;
  }

  if (status === 'error' || !data) {
    return (
      <StateCard title="Could not load settings" body={error ?? 'Try again in a moment.'}>
        <button className="btn btn-primary" type="button" onClick={refresh}>
          Retry
        </button>
      </StateCard>
    );
  }

  return (
    <SettingsForm
      data={data}
      refresh={() => {
        refresh();
        refreshDashboard();
      }}
    />
  );
}

function SettingsForm({ data, refresh }: { data: SettingsOk; refresh: () => void }) {
  const [values, setValues] = useState<LighthouseSettingsEditableView>(data.values);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [pending, setPending] = useState<'save' | 'test' | null>(null);

  async function save() {
    setPending('save');
    const response = await fetch('/api/lighthouse/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ values }),
    });
    const body = (await response.json()) as LighthouseSettingsUpdateResponse;
    setPending(null);
    if (body.status === 'ok') {
      setValues(body.values);
      setNotice({ tone: 'success', message: body.message });
      refresh();
      return;
    }

    setNotice({ tone: 'error', message: body.errors?.join(' ') ?? body.message });
  }

  async function testConnection() {
    setPending('test');
    const response = await fetch('/api/lighthouse/settings/test-connection', { method: 'POST' });
    const body = (await response.json()) as LighthouseSettingsTestResponse;
    setPending(null);
    if (body.status === 'ok') {
      setNotice({
        tone: 'success',
        message: `${body.message} ${body.model} replied in ${Math.round(body.latencyMs)}ms.`,
      });
      return;
    }
    setNotice({ tone: 'error', message: body.message });
  }

  return (
    <section className="settings-view">
      <div className="dash-head">
        <div>
          <p className="eyebrow">Controls</p>
          <h1>Settings</h1>
          <p className="dash-sub">
            These controls update the active subreddit configuration. API keys remain in secure app
            settings.
          </p>
        </div>
        <div className="button-row">
          <button className="btn btn-secondary" type="button" onClick={() => navigateTo(data.settingsUrl)}>
            Open app settings
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={pending !== null}
            onClick={() => void testConnection()}
          >
            {pending === 'test' ? 'Testing' : 'Test connection'}
          </button>
          <button
            className="btn btn-primary"
            type="button"
            disabled={pending !== null}
            onClick={() => void save()}
          >
            {pending === 'save' ? 'Saving' : 'Save'}
          </button>
        </div>
      </div>

      <div className="settings-alerts">
        <span className={data.hasLlmApiKey ? 'status-pill ok' : 'status-pill warn'}>
          API key {data.hasLlmApiKey ? 'configured' : 'missing'}
        </span>
        {data.notices.map((notice) => (
          <p key={notice}>{notice}</p>
        ))}
        {data.errors.map((settingError) => (
          <p key={settingError} className="error-copy">
            {settingError}
          </p>
        ))}
        <InlineNotice notice={notice} />
      </div>

      <div className="settings-grid">
        <section className="card settings-card">
          <h2>LLM review</h2>
          <label className="field">
            <span>Provider</span>
            <select
              value={values.llmProvider}
              onChange={(event) => setValues({ ...values, llmProvider: event.target.value })}
            >
              {data.providerOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({option.model})
                </option>
              ))}
            </select>
          </label>
          <ToggleField
            checked={values.enableStage2}
            description="Borderline items can receive a second model review when a key is present."
            label="Enable LLM review"
            onChange={(enableStage2) => setValues({ ...values, enableStage2 })}
          />
          <NumberField
            label="Daily budget"
            max={50}
            min={0}
            step={0.25}
            suffix="USD"
            value={values.dailyBudgetUSD}
            onChange={(dailyBudgetUSD) => setValues({ ...values, dailyBudgetUSD })}
          />
        </section>

        <section className="card settings-card">
          <h2>Thresholds</h2>
          <NumberField
            label="Lower gray-zone"
            max={1}
            min={0}
            step={0.01}
            value={values.thresholdLow}
            onChange={(thresholdLow) => setValues({ ...values, thresholdLow })}
          />
          <NumberField
            label="Flag threshold"
            max={1}
            min={0}
            step={0.01}
            value={values.flagThreshold}
            onChange={(flagThreshold) => setValues({ ...values, flagThreshold })}
          />
          <NumberField
            label="Upper gray-zone"
            max={1}
            min={0}
            step={0.01}
            value={values.thresholdHigh}
            onChange={(thresholdHigh) => setValues({ ...values, thresholdHigh })}
          />
          <NumberField
            label="Auto mod-note"
            max={1}
            min={0}
            step={0.01}
            value={values.autoModNoteAt}
            onChange={(autoModNoteAt) => setValues({ ...values, autoModNoteAt })}
          />
        </section>

        <section className="card settings-card">
          <h2>Scope</h2>
          <NumberField
            label="Minimum length"
            max={1000}
            min={20}
            step={10}
            suffix="chars"
            value={values.minBodyLength}
            onChange={(minBodyLength) => setValues({ ...values, minBodyLength })}
          />
          <ToggleField
            checked={values.scopePosts}
            label="Score posts"
            onChange={(scopePosts) => setValues({ ...values, scopePosts })}
          />
          <ToggleField
            checked={values.scopeComments}
            label="Score comments"
            onChange={(scopeComments) => setValues({ ...values, scopeComments })}
          />
          <ToggleField
            checked={values.ignoreModerators}
            label="Ignore moderators"
            onChange={(ignoreModerators) => setValues({ ...values, ignoreModerators })}
          />
          <ToggleField
            checked={values.ignoreContributors}
            label="Ignore approved contributors"
            onChange={(ignoreContributors) => setValues({ ...values, ignoreContributors })}
          />
        </section>

        <section className="card settings-card">
          <h2>Automation</h2>
          <ToggleField
            checked={values.calibrationAuto}
            description="Automatically apply high-confidence threshold recommendations."
            label="Auto-calibration"
            onChange={(calibrationAuto) => setValues({ ...values, calibrationAuto })}
          />
          <ToggleField
            checked={values.weeklyDigestEnabled}
            description="Send the weekly moderator summary when enough new signal exists."
            label="Weekly digest"
            onChange={(weeklyDigestEnabled) => setValues({ ...values, weeklyDigestEnabled })}
          />
        </section>
      </div>
    </section>
  );
}

function ToggleField({
  checked,
  description,
  label,
  onChange,
}: {
  checked: boolean;
  description?: string;
  label: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="toggle-field">
      <span>
        <strong>{label}</strong>
        {description ? <small>{description}</small> : null}
      </span>
      <input checked={checked} type="checkbox" onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function NumberField({
  label,
  max,
  min,
  step,
  suffix,
  value,
  onChange,
}: {
  label: string;
  max: number;
  min: number;
  step: number;
  suffix?: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="number-input">
        <input
          max={max}
          min={min}
          step={step}
          type="number"
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        {suffix ? <small>{suffix}</small> : null}
      </div>
    </label>
  );
}

function SystemHealthCard({ health }: { health: SystemHealthView }) {
  return (
    <section className="card health-card">
      <h2>System health</h2>
      <div className="health-grid">
        <p>
          Provider: <strong>{health.provider}</strong>
        </p>
        <p>
          Status:{' '}
          <strong className={health.providerStatus === 'Healthy' ? 'healthy' : 'warning'}>
            {health.providerStatus}
          </strong>
        </p>
        <p>Last call: {formatOptionalAge(health.lastCallAgeMs)}</p>
        <p>
          P95 latency 24h:{' '}
          {health.p95LatencyMs ? `${Math.round(health.p95LatencyMs)}ms` : 'not enough samples'}
        </p>
        <p>
          Calibration: {health.calibrationVersion} ({health.calibrationEvents} events)
          {health.recommendedThreshold ? `, recommended ${health.recommendedThreshold}` : ''}
        </p>
        <p>
          Last nightly: {health.lastNightlyAt ? formatDateTime(health.lastNightlyAt) : 'not run yet'}
        </p>
        <p>Next nightly: {formatOptionalFuture(health.nextNightlyAt)}</p>
        <p>App: {health.appVersion}</p>
      </div>
      {health.auditTail.length > 0 ? <AuditTail entries={health.auditTail} /> : null}
    </section>
  );
}

function AuditTail({ entries }: { entries: AuditEntryView[] }) {
  return (
    <details className="audit-tail">
      <summary>Recent activity</summary>
      <ul>
        {entries.slice(0, 5).map((entry) => (
          <li key={`${entry.ts}-${entry.type}-${entry.contentId ?? ''}`}>
            {formatDateTime(entry.ts)} {entry.actor ?? 'system'} {auditLabel(entry)}
          </li>
        ))}
      </ul>
    </details>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dash">
      <section className="dash-head">
        <div>
          <span className="skeleton small" />
          <span className="skeleton title" />
        </div>
      </section>
      <div className="kpi-strip">
        {Array.from({ length: 4 }).map((_, index) => (
          <span key={index} className="card skeleton-card" />
        ))}
      </div>
      <span className="card skeleton-large" />
    </div>
  );
}

function LoadingCard({ title, body }: { title: string; body: string }) {
  return <StateCard title={title} body={body} busy />;
}

function StateCard({
  title,
  body,
  busy = false,
  children,
}: {
  title: string;
  body: string;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="card state-card" aria-busy={busy} role={busy ? 'status' : 'alert'}>
      <h1>{title}</h1>
      <p>{body}</p>
      {children ? <div className="button-row">{children}</div> : null}
    </section>
  );
}

function BasicShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="console basic-shell">
      <header className="console-topbar">
        <div className="brand">
          <LhMark />
          <div>
            <p>Lighthouse</p>
            <span>{title}</span>
          </div>
        </div>
      </header>
      <section className="console-main">{children}</section>
    </main>
  );
}

function useDashboardData(rangeDays: RangeDays) {
  const [state, setState] = useState<{
    status: 'loading' | 'ready' | 'error';
    data: DashboardOk | null;
    error?: string;
  }>({ status: 'loading', data: null });

  const refresh = useCallback(() => {
    setState((current) => ({ ...current, status: current.data ? 'ready' : 'loading' }));
    fetch(`/api/lighthouse/dashboard?range=${rangeDays}`)
      .then(async (response) => {
        const body = (await response.json()) as DashboardResponse;
        if (!response.ok || body.status !== 'ok') {
          throw new Error(body.status === 'error' ? body.message : 'Could not load dashboard.');
        }
        setState({ status: 'ready', data: body });
      })
      .catch((fetchError: unknown) => {
        setState({
          status: 'error',
          data: null,
          error: fetchError instanceof Error ? fetchError.message : String(fetchError),
        });
      });
  }, [rangeDays]);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/lighthouse/dashboard?range=${rangeDays}`)
      .then(async (response) => {
        const body = (await response.json()) as DashboardResponse;
        if (!response.ok || body.status !== 'ok') {
          throw new Error(body.status === 'error' ? body.message : 'Could not load dashboard.');
        }
        if (!cancelled) {
          setState({ status: 'ready', data: body });
        }
      })
      .catch((fetchError: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            data: null,
            error: fetchError instanceof Error ? fetchError.message : String(fetchError),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [rangeDays]);

  return { ...state, refresh };
}

function useSettingsData() {
  const [state, setState] = useState<{
    status: 'loading' | 'ready' | 'error';
    data: SettingsOk | null;
    error?: string;
  }>({ status: 'loading', data: null });

  const refresh = useCallback(() => {
    setState((current) => ({ ...current, status: current.data ? 'ready' : 'loading' }));
    fetch('/api/lighthouse/settings')
      .then(async (response) => {
        const body = (await response.json()) as LighthouseSettingsResponse;
        if (!response.ok || body.status !== 'ok') {
          throw new Error(body.status === 'error' ? body.message : 'Could not load settings.');
        }
        setState({ status: 'ready', data: body });
      })
      .catch((fetchError: unknown) => {
        setState({
          status: 'error',
          data: null,
          error: fetchError instanceof Error ? fetchError.message : String(fetchError),
        });
      });
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/lighthouse/settings')
      .then(async (response) => {
        const body = (await response.json()) as LighthouseSettingsResponse;
        if (!response.ok || body.status !== 'ok') {
          throw new Error(body.status === 'error' ? body.message : 'Could not load settings.');
        }
        if (!cancelled) {
          setState({ status: 'ready', data: body });
        }
      })
      .catch((fetchError: unknown) => {
        if (!cancelled) {
          setState({
            status: 'error',
            data: null,
            error: fetchError instanceof Error ? fetchError.message : String(fetchError),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { ...state, refresh };
}

async function postDashboardAction(
  path: string,
  body?: unknown,
): Promise<DashboardActionResponse> {
  const init: RequestInit = { method: 'POST' };
  if (body !== undefined) {
    init.headers = { 'content-type': 'application/json' };
    init.body = JSON.stringify(body);
  }

  const response = await fetch(path, init);

  return (await response.json()) as DashboardActionResponse;
}

async function postPanelAction(path: string, body: unknown): Promise<DashboardActionResponse> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  return (await response.json()) as DashboardActionResponse;
}

async function openPanel(contentId: string): Promise<void> {
  const result = (await postDashboardAction('/api/lighthouse/dashboard/open-panel', {
    contentId,
  })) as DashboardActionResponse & { navigateTo?: string };
  if (result.status === 'ok' && result.navigateTo) {
    navigateTo(result.navigateTo);
  }
}

function InlineNotice({ notice }: { notice: ActionNotice | null }) {
  if (!notice) {
    return null;
  }

  return (
    <p className={`inline-notice ${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
      {notice.message}
    </p>
  );
}

function openViaNavigate(event: MouseEvent<HTMLAnchorElement>, url: string) {
  event.preventDefault();
  navigateTo(url);
}

function formatCardValue(card: HeadlineCardView): string {
  if (card.format === 'currency') {
    return `$${card.value.toFixed(2)}`;
  }

  return String(Math.round(card.value));
}

function deltaLabel(card: HeadlineCardView): string {
  const delta = card.value - card.prevValue;
  if (delta === 0) {
    return 'no change';
  }

  return `${delta > 0 ? '+' : ''}${formatNumber(delta)} vs ${
    card.comparisonLabel ?? 'previous window'
  }`;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function viewLabel(view: ConsoleView): string {
  if (view === 'overview') {
    return 'Overview';
  }
  if (view === 'queue') {
    return 'Queue';
  }
  return 'Settings';
}

function queueFilterLabel(filter: string): string {
  if (filter === 'high') {
    return 'High';
  }
  if (filter === 'mid') {
    return 'Likely';
  }
  if (filter === 'pending') {
    return 'Waiting';
  }
  if (filter === 'recorded') {
    return 'Recorded';
  }
  return 'All';
}

function settingsSectionLabel(section: string): string {
  if (section === 'llm') {
    return 'LLM';
  }
  if (section === 'thresholds') {
    return 'Thresholds';
  }
  if (section === 'scope') {
    return 'Scope';
  }
  return 'Automation';
}

function feedbackLabel(feedback: ModeratorFeedback): string {
  if (feedback === 'YES') {
    return 'Yes';
  }
  if (feedback === 'NO') {
    return 'No';
  }
  return 'Unsure';
}

function relativeAge(ageMs: number): string {
  return relativeTime(Date.now() - ageMs);
}

function relativeTime(ts: number): string {
  const deltaSeconds = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (deltaSeconds < 60) {
    return `${deltaSeconds}s ago`;
  }
  const deltaMinutes = Math.round(deltaSeconds / 60);
  if (deltaMinutes < 60) {
    return `${deltaMinutes}m ago`;
  }
  const deltaHours = Math.round(deltaMinutes / 60);
  if (deltaHours < 48) {
    return `${deltaHours}h ago`;
  }
  return `${Math.round(deltaHours / 24)}d ago`;
}

function formatOptionalAge(ageMs: number | undefined): string {
  return ageMs === undefined ? 'not yet' : relativeAge(ageMs);
}

function formatOptionalFuture(ts: number | undefined): string {
  if (!ts) {
    return 'not scheduled';
  }
  const minutes = Math.max(0, Math.round((ts - Date.now()) / 60_000));
  if (minutes < 60) {
    return `in ${minutes}m`;
  }
  return `in ${Math.round(minutes / 60)}h`;
}

function formatDateTime(ts: number): string {
  return new Date(ts).toISOString().slice(0, 16).replace('T', ' ');
}

function auditLabel(entry: AuditEntryView): string {
  return [entry.type.replaceAll('_', ' ').toLowerCase(), entry.contentId].filter(Boolean).join(' ');
}

type DashboardOk = Extract<DashboardResponse, { status: 'ok' }>;
type SettingsOk = Extract<LighthouseSettingsResponse, { status: 'ok' }>;

type ActionNotice = {
  tone: 'success' | 'error';
  message: string;
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LighthouseApp />
  </StrictMode>,
);
