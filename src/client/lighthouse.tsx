/* eslint-disable react-refresh/only-export-components */
import './index.css';

import { navigateTo } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type {
  DashboardActionResponse,
  DashboardRecommendationView,
  DashboardResponse,
  LighthouseInitResponse,
  LighthouseRoute,
  RemovalReasonPromptView,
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
    return (
      <Shell title="Lighthouse">
        <LoadingState title="Opening Lighthouse" body="Preparing the moderator view." />
      </Shell>
    );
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
      {status === 'loading' ? <DashboardSkeleton /> : null}
      {status === 'error' ? (
        <EmptyState title="Could not load dashboard" body={error ?? 'Try again in a moment.'}>
          <button type="button" onClick={refresh} style={primaryButtonStyle}>
            Try again
          </button>
        </EmptyState>
      ) : null}
      {data?.recommendation && !data.recommendation.dismissed ? (
        <CalibrationBanner
          subredditName={data.subredditName}
          recommendation={data.recommendation}
          onChanged={refresh}
        />
      ) : null}
      {data?.removalReasonPrompt ? (
        <RemovalReasonConsent
          prompt={data.removalReasonPrompt}
          subredditName={data.subredditName}
          onChanged={refresh}
        />
      ) : null}
      {data ? (
        <div className="lh-dashboard-stack">
          {data.removalReasonPrompt ? (
            <RemovalReasonSetup
              manageUrl={data.removalReasonManageUrl}
              prompt={data.removalReasonPrompt}
              subredditName={data.subredditName}
              onChanged={refresh}
            />
          ) : null}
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

function RemovalReasonSetup({
  manageUrl,
  prompt,
  subredditName,
  onChanged,
}: {
  manageUrl: string;
  prompt: RemovalReasonPromptView | null;
  subredditName: string;
  onChanged: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function install() {
    setPending(true);
    const response = await fetch('/api/lighthouse/dashboard/removal-reasons/install', {
      method: 'POST',
    });
    const body = (await response.json()) as DashboardActionResponse;
    setPending(false);
    setMessage(body.message);
    if (body.status === 'ok') {
      onChanged();
    }
  }

  return (
    <section
      style={{
        background: colors.surface,
        border: `1px solid ${colors.line}`,
        borderRadius: radii.md,
        padding: `${spacing.xs}px ${spacing.sm}px`,
      }}
    >
      <div className="flex flex-wrap items-center justify-between" style={{ gap: spacing.sm }}>
        <div>
          <h2 style={{ ...typography.heading, color: colors.ink }}>Removal reasons</h2>
          <p style={{ ...typography.compact, color: colors.muted }}>
            {prompt
              ? `Install Lighthouse's two suggested templates for r/${subredditName}.`
              : 'Templates are installed or were skipped. You can retry anytime.'}
          </p>
          {message ? (
            <p role="status" style={{ ...typography.compact, color: colors.muted, marginTop: 4 }}>
              {message}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap" style={{ gap: spacing.sm }}>
          <button
            type="button"
            aria-label="Install the suggested Lighthouse removal reasons"
            disabled={pending}
            onClick={() => void install()}
            style={primaryButtonStyle}
          >
            {pending ? 'Installing...' : 'Install'}
          </button>
          <button
            type="button"
            aria-label={`Open removal reasons for r/${subredditName}`}
            onClick={() => navigateTo(manageUrl)}
            style={secondaryButtonStyle}
          >
            Manage
          </button>
        </div>
      </div>
    </section>
  );
}

function RemovalReasonConsent({
  prompt,
  subredditName,
  onChanged,
}: {
  prompt: RemovalReasonPromptView;
  subredditName: string;
  onChanged: () => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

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
    <div
      role="dialog"
      aria-modal="true"
      aria-describedby="lh-removal-consent-description"
      aria-labelledby="lh-removal-consent-title"
      className="fixed inset-0 z-20 flex items-end justify-center p-4 sm:items-center"
      style={{ background: 'rgba(17, 18, 23, 0.58)' }}
    >
      <section
        className="w-full max-w-xl"
        style={{
          background: colors.surface,
          border: `1px solid ${colors.line}`,
          borderRadius: radii.md,
          boxShadow: '0 20px 60px rgba(0, 0, 0, 0.35)',
          padding: spacing.lg,
        }}
      >
        <p style={{ ...typography.compact, color: colors.muted }}>r/{subredditName}</p>
        <h2 id="lh-removal-consent-title" style={{ ...typography.heading, color: colors.ink }}>
          Install suggested removal reasons?
        </h2>
        <p
          id="lh-removal-consent-description"
          style={{ ...typography.standard, color: colors.muted, marginTop: spacing.sm }}
        >
          Lighthouse can install two suggested removal reasons on this sub:
        </p>
        <ul style={{ ...typography.standard, color: colors.ink, margin: `${spacing.md}px 0 0` }}>
          {prompt.templates.map((template) => (
            <li key={template.title}>{template.title}</li>
          ))}
        </ul>
        <p style={{ ...typography.compact, color: colors.muted, marginTop: spacing.md }}>
          These will appear in your sub&apos;s removal reasons list and can be edited or removed at
          any time.
        </p>
        {message ? (
          <p role="status" style={{ ...typography.compact, color: colors.muted, marginTop: 8 }}>
            {message}
          </p>
        ) : null}
        <div
          className="flex flex-wrap justify-end"
          style={{ gap: spacing.sm, marginTop: spacing.lg }}
        >
          <button
            type="button"
            aria-label="Skip suggested removal reasons for now"
            disabled={pending !== null}
            onClick={() => void postAction('/api/lighthouse/dashboard/removal-reasons/dismiss')}
            style={secondaryButtonStyle}
          >
            {pending?.includes('dismiss') ? 'Saving...' : 'Not now'}
          </button>
          <button
            type="button"
            autoFocus
            aria-label="Install suggested Lighthouse removal reasons"
            disabled={pending !== null}
            onClick={() => void postAction('/api/lighthouse/dashboard/removal-reasons/install')}
            style={primaryButtonStyle}
          >
            {pending?.includes('install') ? 'Installing...' : 'Install'}
          </button>
        </div>
      </section>
    </div>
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
    const isApply = path.includes('/apply');
    setMessage(
      body.status === 'ok' && isApply
        ? "Threshold updated. Lighthouse will continue learning from your team's feedback."
        : body.message,
    );
    if (body.status === 'ok') {
      onChanged();
    }
  }

  return (
    <section aria-labelledby="lh-calibration-title" className="lh-calibration-banner" role="status">
      <div className="lh-calibration-icon" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="lh-calibration-copy">
        <p id="lh-calibration-title" className="lh-calibration-title" style={{ color: colors.ink }}>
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
            className="lh-calibration-toast"
            style={{ ...typography.compact, color: colors.ink }}
          >
            {message}
          </p>
        ) : null}
        {!recommendation.autoApplied && !recommendation.manuallyApplied ? (
          <div className="lh-calibration-actions">
            <button
              type="button"
              aria-label={`Apply recommended flag threshold ${recommendation.recommended.toFixed(2)}`}
              disabled={pending !== null}
              onClick={() => void postAction('/api/lighthouse/dashboard/recommendation/apply')}
              style={accentButtonStyle}
            >
              {pending?.includes('apply') ? 'Applying...' : 'Apply'}
            </button>
            <button
              type="button"
              aria-label="Dismiss the threshold recommendation"
              disabled={pending !== null}
              onClick={() => void postAction('/api/lighthouse/dashboard/recommendation/dismiss')}
              style={textButtonStyle}
            >
              Not now
            </button>
          </div>
        ) : null}
        {recommendation.autoApplied ? (
          <div className="lh-calibration-actions">
            <button
              type="button"
              aria-label="Undo the automatic threshold change"
              disabled={pending !== null}
              onClick={() => void postAction('/api/lighthouse/dashboard/recommendation/undo')}
              style={secondaryButtonStyle}
            >
              {pending?.includes('undo') ? 'Undoing...' : 'Undo'}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function DashboardSkeleton() {
  return (
    <div className="lh-dashboard-stack" aria-busy="true" aria-label="Loading dashboard">
      <div className="lh-headline-grid" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <SkeletonCard key={index} height={92} />
        ))}
      </div>
      <div className="lh-dashboard-pair" aria-hidden="true">
        <SkeletonCard height={180} />
        <SkeletonCard height={180} />
      </div>
      <SkeletonCard height={168} />
      <p style={{ ...typography.compact, color: colors.muted }}>Loading the latest mod signals.</p>
    </div>
  );
}

function LoadingState({ title, body }: { title: string; body: string }) {
  return (
    <div style={stateCardStyle} aria-busy="true" role="status">
      <SkeletonLine width="130px" height={16} />
      <p style={{ ...typography.heading, color: colors.ink, marginTop: spacing.sm }}>{title}</p>
      <p style={{ ...typography.standard, color: colors.muted, marginTop: spacing.xs }}>{body}</p>
    </div>
  );
}

function EmptyState({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <div style={stateCardStyle} role="status">
      <p style={{ ...typography.heading, color: colors.ink }}>{title}</p>
      <p style={{ ...typography.standard, color: colors.muted, marginTop: spacing.sm }}>{body}</p>
      {children ? (
        <div className="flex flex-wrap" style={{ gap: spacing.sm, marginTop: spacing.md }}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

function SkeletonCard({ height }: { height: number }) {
  return (
    <div
      style={{
        background: colors.surface,
        border: `1px solid ${colors.line}`,
        borderRadius: radii.md,
        height,
        minWidth: 0,
        padding: spacing.md,
      }}
    >
      <SkeletonLine width="58%" />
      <SkeletonLine width="35%" height={28} />
      <SkeletonLine width="42%" />
    </div>
  );
}

function SkeletonLine({ width, height = 14 }: { width: string; height?: number }) {
  return (
    <span
      style={{
        background: colors.surfaceSubtle,
        borderRadius: radii.pill,
        display: 'block',
        height,
        marginBottom: spacing.sm,
        width,
      }}
    />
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

const accentButtonStyle = {
  ...secondaryButtonStyle,
  background: colors.redditOrange,
  border: `1px solid ${colors.redditOrange}`,
  color: colors.badgeOnSolid,
};

const textButtonStyle = {
  ...typography.compact,
  color: colors.ink,
  minHeight: 44,
  padding: `${spacing.sm}px ${spacing.md}px`,
  textDecoration: 'underline',
};

const stateCardStyle = {
  background: colors.surfaceSubtle,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.md,
  padding: spacing.lg,
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LighthouseApp />
  </StrictMode>,
);
