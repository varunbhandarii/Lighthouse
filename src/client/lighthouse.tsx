/* eslint-disable react-refresh/only-export-components */
import './index.css';

import { navigateTo } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { LighthouseInitResponse, LighthouseRoute, VerdictView } from '../shared/api';
import { colors, radii, spacing, typography } from './theme';
import { Badge, BadgeReferenceStrip } from './components/Badge';
import { useVerdict } from './hooks/useVerdict';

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

function EvidencePanel({ route }: { route: Extract<LighthouseRoute, { kind: 'panel' }> }) {
  const { loading, verdict, error } = useVerdict(route.targetId);

  return (
    <Shell
      title="Evidence Panel"
      eyebrow={`${route.targetKind === 'comment' ? 'Comment' : 'Post'} inspection`}
    >
      <section className="flex flex-col" style={{ gap: spacing.lg }}>
        <div className="flex flex-wrap items-center justify-between" style={{ gap: spacing.md }}>
          <div>
            <p style={{ ...typography.compact, color: colors.muted }}>Target</p>
            <p
              className="break-all font-mono"
              style={{ ...typography.standard, color: colors.ink }}
            >
              {route.targetId}
            </p>
          </div>
          {verdict ? (
            <Badge pAi={verdict.pAi} stage={verdict.stage} version={verdict.weightsVersion} />
          ) : null}
        </div>

        {loading ? <LoadingVerdict /> : null}
        {error ? <EmptyState title="Verdict unavailable" body={error} /> : null}
        {!loading && !error && !verdict ? (
          <EmptyState
            title="No moderator verdict visible"
            body="Lighthouse verdict data is only returned to moderators."
          />
        ) : null}
        {verdict ? <VerdictDetails verdict={verdict} /> : null}
      </section>
    </Shell>
  );
}

function DashboardPlaceholder() {
  return (
    <Shell title="Lighthouse Dashboard" eyebrow="Moderator workspace">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['Flagged today', '0'],
          ['Feedback received', '0'],
          ['Stage 2 spend', '$0.00'],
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

function VerdictDetails({ verdict }: { verdict: VerdictView }) {
  return (
    <>
      <div
        className="grid gap-3 sm:grid-cols-3"
        style={{
          borderTop: `1px solid ${colors.line}`,
          paddingTop: spacing.lg,
        }}
      >
        <Metric label="Final score" value={`${Math.round(verdict.pAi * 100)}%`} />
        <Metric label="Stage" value={verdict.stage.replaceAll('_', ' ')} />
        <Metric label="Source" value={verdict.source === 'scored' ? 'Scored now' : 'Cached'} />
      </div>
      <div>
        <h2 style={{ ...typography.heading, color: colors.ink }}>Evidence</h2>
        {verdict.evidence.length > 0 ? (
          <ul className="mt-2 flex flex-col" style={{ gap: spacing.sm }}>
            {verdict.evidence.slice(0, 6).map((item) => (
              <li
                key={item}
                style={{
                  ...typography.standard,
                  border: `1px solid ${colors.line}`,
                  borderRadius: radii.sm,
                  color: colors.ink,
                  padding: spacing.md,
                }}
              >
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ ...typography.standard, color: colors.muted }}>
            No evidence phrases recorded.
          </p>
        )}
      </div>
      <div style={{ ...typography.compact, color: colors.muted }}>
        Weights {verdict.weightsVersion}
        {verdict.promptVersion ? ` | Prompt ${verdict.promptVersion}` : ''}
        {verdict.model ? ` | ${verdict.model}` : ''}
        {typeof verdict.costUsd === 'number' ? ` | $${verdict.costUsd.toFixed(6)}` : ''}
      </div>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p style={{ ...typography.compact, color: colors.muted }}>{label}</p>
      <p className="break-words" style={{ ...typography.heading, color: colors.ink }}>
        {value}
      </p>
    </div>
  );
}

function LoadingVerdict() {
  return (
    <div
      style={{
        ...typography.standard,
        border: `1px solid ${colors.line}`,
        borderRadius: radii.md,
        color: colors.muted,
        padding: spacing.lg,
      }}
    >
      Loading verdict...
    </div>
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
      className="min-h-screen"
      style={{
        background: colors.surface,
        color: colors.ink,
        padding: spacing.xl,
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
          <button
            type="button"
            onClick={() => navigateTo('https://www.reddit.com/mod/LighthouseLab')}
            style={{
              ...typography.compact,
              border: `1px solid ${colors.line}`,
              borderRadius: radii.pill,
              color: colors.ink,
              minHeight: 44,
              padding: `${spacing.sm}px ${spacing.lg}px`,
            }}
          >
            Mod tools
          </button>
        </header>
        {children}
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LighthouseApp />
  </StrictMode>,
);
