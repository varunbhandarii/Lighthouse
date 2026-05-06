/* eslint-disable react-refresh/only-export-components */
import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { LighthouseInitResponse, LighthouseRoute } from '../shared/api';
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
