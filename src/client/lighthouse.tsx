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
import { BadgeReferenceStrip } from './components/Badge';
import { EvidencePanel } from './components/EvidencePanel';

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
    <Shell title="Lighthouse Dashboard" eyebrow="Moderator workspace">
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
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['Flagged today', '0'],
          ['Feedback received', '0'],
          ['Flag threshold', formatThreshold(data?.activeThreshold ?? 0.75)],
        ].map(([label, value]) => (
          <div
            key={label}
            style={{
              border: `1px solid ${colors.line}`,
              borderRadius: radii.md,
              padding: spacing.lg,
              background: colors.surface,
            }}
          >
            <p style={{ ...typography.compact, color: colors.muted }}>{label}</p>
            <p style={{ ...typography.heading, color: colors.ink }}>{value}</p>
          </div>
        ))}
      </div>
      <div
        style={{
          border: `1px solid ${colors.line}`,
          borderRadius: radii.md,
          padding: spacing.lg,
          marginTop: spacing.lg,
          background: colors.surface,
        }}
      >
        <p style={{ ...typography.compact, color: colors.muted, marginBottom: spacing.sm }}>
          Recent detections
        </p>
        <BadgeReferenceStrip />
      </div>
      <div
        style={{
          border: `1px solid ${colors.line}`,
          borderRadius: radii.md,
          padding: spacing.lg,
          marginTop: spacing.lg,
          background: colors.surfaceSubtle,
        }}
      >
        <p style={{ ...typography.heading, color: colors.ink }}>Dashboard arriving in v1.0.</p>
        <p style={{ ...typography.standard, color: colors.muted, marginTop: spacing.sm }}>
          This post is pinned-ready now; metrics and calibration controls land in the next pass.
        </p>
      </div>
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
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <main
      className="lh-shell min-h-screen"
      style={{
        background: colors.surface,
        color: colors.ink,
      }}
    >
      <div className="mx-auto w-full max-w-4xl">
        <header
          className="flex flex-wrap items-center justify-between"
          style={{ gap: spacing.md, marginBottom: spacing.xl }}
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

function formatThreshold(value: number): string {
  return value.toFixed(2);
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
