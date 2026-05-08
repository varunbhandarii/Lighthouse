/* eslint-disable react-refresh/only-export-components */
import './index.css';

import { StrictMode, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  DashboardActionResponse,
  DashboardRecommendationView,
  DashboardResponse,
  LighthouseInitResponse,
  LighthouseRoute,
} from '../shared/api';
import { colors, radii, spacing, typography } from './theme';
import { EvidencePanel } from './components/EvidencePanel';
import { HeadlineCards } from './components/HeadlineCards';
import { RecentFeed } from './components/RecentFeed';
import { SystemHealth } from './components/SystemHealth';
import { TimeSeriesChart } from './components/TimeSeriesChart';
import { TopOffenders } from './components/TopOffenders';

type InitState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; route: LighthouseRoute };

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
          const message = error instanceof Error ? error.message : String(error);
          setState({ status: 'error', message });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'loading') {
    return <Shell title="Lighthouse">Loading custom post...</Shell>;
  }

  if (state.status === 'error') {
    return (
      <Shell title="Lighthouse">
        <EmptyState title="Could not open this surface" body={state.message} />
      </Shell>
    );
  }

  return state.route.kind === 'panel' ? (
    <EvidencePanel route={state.route} />
  ) : (
    <DashboardPlaceholder />
  );
}

function DashboardPlaceholder() {
  const { data, status, error, refresh } = useDashboardData();

  return (
    <Shell title="Lighthouse Dashboard" eyebrow="Moderator workspace" showHeader={false}>
      {status === 'loading' ? (
        <EmptyState title="Loading dashboard" body="Gathering the latest subreddit signals." />
      ) : null}
      {status === 'error' ? (
        <EmptyState
          title="Could not load dashboard data"
          body={error ?? 'Try again in a moment.'}
        />
      ) : null}
      {data?.recommendation && !data.recommendation.dismissed ? (
        <CalibrationBanner
          subredditName={data.subredditName}
          recommendation={data.recommendation}
          onChanged={refresh}
        />
      ) : null}
      {data ? (
        <div className="lh-dashboard-stack">
          <HeadlineCards cards={data.cards} />
          <div className="lh-dashboard-pair">
            <TimeSeriesChart rows={data.chart} threshold={data.activeThreshold} />
            <TopOffenders offenders={data.offenders} />
          </div>
          <RecentFeed rows={data.recent} onFeedback={refresh} />
          <SystemHealth health={data.health} />
        </div>
      ) : null}
    </Shell>
  );
}

function CalibrationBanner({
  subredditName,
  recommendation,
  onChanged,
}: {
  subredditName: string;
  recommendation: DashboardRecommendationView;
  onChanged: () => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const action = recommendation.reason === 'LOWER_THRESHOLD' ? 'lowering' : 'raising';

  async function postAction(path: string) {
    setPending(path);
    const response = await fetch(path, { method: 'POST' });
    const body = (await response.json()) as DashboardActionResponse;
    setPending(null);
    setMessage(body.message);
    if (body.status === 'ok') {
      onChanged();
    }
  }

  return (
    <section
      style={{
        background: colors.surfaceSubtle,
        border: `1px solid ${colors.line}`,
        borderRadius: radii.md,
        marginBottom: spacing.lg,
        padding: spacing.lg,
      }}
    >
      <p style={{ ...typography.heading, color: colors.ink }}>
        {recommendation.autoApplied
          ? `Threshold auto-tuned to ${recommendation.autoApplied.to.toFixed(2)}.`
          : `Lighthouse recommends ${action} your flag threshold to ${recommendation.recommended.toFixed(2)}.`}
      </p>
      <p style={{ ...typography.standard, color: colors.muted, marginTop: spacing.sm }}>
        Based on {recommendation.evidenceCount} mod confirmations on r/{subredditName}, this
        threshold has {Math.round(recommendation.precision * 100)}% precision (95% CI:{' '}
        {Math.round(recommendation.lowerBound95 * 100)}%-
        {Math.round(recommendation.upperBound95 * 100)}
        %).
      </p>
      {recommendation.manuallyApplied ? (
        <p style={{ ...typography.compact, color: colors.muted, marginTop: spacing.sm }}>
          Applied by u/{recommendation.manuallyApplied.moderator}.
        </p>
      ) : null}
      {message ? (
        <p
          role="status"
          style={{ ...typography.compact, color: colors.muted, marginTop: spacing.sm }}
        >
          {message}
        </p>
      ) : null}
      {!recommendation.autoApplied && !recommendation.manuallyApplied ? (
        <div className="flex flex-wrap" style={{ gap: spacing.sm, marginTop: spacing.md }}>
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => void postAction('/api/lighthouse/dashboard/recommendation/apply')}
            style={primaryButtonStyle}
          >
            {pending?.includes('apply') ? 'Applying...' : 'Apply'}
          </button>
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => void postAction('/api/lighthouse/dashboard/recommendation/dismiss')}
            style={secondaryButtonStyle}
          >
            Not now
          </button>
        </div>
      ) : null}
      {recommendation.autoApplied ? (
        <div className="flex flex-wrap" style={{ gap: spacing.sm, marginTop: spacing.md }}>
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => void postAction('/api/lighthouse/dashboard/recommendation/undo')}
            style={secondaryButtonStyle}
          >
            {pending?.includes('undo') ? 'Undoing...' : 'Undo'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div
      style={{
        border: `1px solid ${colors.line}`,
        borderRadius: radii.md,
        padding: spacing.lg,
        background: colors.surfaceSubtle,
      }}
    >
      <p style={{ ...typography.heading, color: colors.ink }}>{title}</p>
      <p style={{ ...typography.standard, color: colors.muted, marginTop: spacing.sm }}>{body}</p>
    </div>
  );
}

function Shell({
  title,
  eyebrow,
  children,
  showHeader = true,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  showHeader?: boolean;
}) {
  return (
    <main
      className="lh-shell"
      style={{
        background: 'var(--lh-shell)',
        color: colors.ink,
      }}
    >
      <div className="mx-auto w-full" style={{ maxWidth: 980 }}>
        {showHeader ? (
          <header
            className="flex flex-wrap items-center justify-between"
            style={{ gap: spacing.md, marginBottom: spacing.md }}
          >
            <div>
              {eyebrow ? (
                <p style={{ ...typography.compact, color: colors.muted, marginBottom: spacing.xs }}>
                  {eyebrow}
                </p>
              ) : null}
              <h1 style={{ ...typography.heading, color: colors.ink }}>{title}</h1>
            </div>
          </header>
        ) : null}
        {children}
      </div>
    </main>
  );
}

function useDashboardData() {
  const [state, setState] = useState<{
    status: 'loading' | 'ready' | 'error';
    data: Extract<DashboardResponse, { status: 'ok' }> | null;
    error?: string;
  }>({ status: 'loading', data: null });

  const refresh = useCallback(() => {
    fetch('/api/lighthouse/dashboard')
      .then(async (response) => {
        const body = (await response.json()) as DashboardResponse;
        if (!response.ok || body.status !== 'ok') {
          throw new Error(body.status === 'error' ? body.message : 'Could not load dashboard.');
        }
        setState({ status: 'ready', data: body });
      })
      .catch((error: unknown) => {
        setState({
          status: 'error',
          data: null,
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { ...state, refresh };
}

const secondaryButtonStyle = {
  ...typography.compact,
  alignItems: 'center',
  border: `1px solid ${colors.line}`,
  borderRadius: radii.pill,
  color: colors.ink,
  display: 'inline-flex',
  minHeight: 44,
  padding: `${spacing.sm}px ${spacing.lg}px`,
  whiteSpace: 'nowrap',
};

const primaryButtonStyle = {
  ...secondaryButtonStyle,
  background: colors.ink,
  border: `1px solid ${colors.ink}`,
  color: colors.surface,
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LighthouseApp />
  </StrictMode>,
);
