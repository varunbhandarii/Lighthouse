import { navigateTo } from '@devvit/web/client';
import type { LighthouseRoute, VerdictView } from '../../shared/api';
import { Badge } from './Badge';
import { bandForBadge, badgeLabel } from './badgeLogic';
import { FeatureBars } from './FeatureBars';
import { colors, confidenceColors, radii, spacing, typography } from '../theme';
import { useVerdict } from '../hooks/useVerdict';

export function EvidencePanel({ route }: { route: Extract<LighthouseRoute, { kind: 'panel' }> }) {
  const { loading, verdict, error, retry } = useVerdict(route.targetId);

  if (loading) {
    return <EvidenceSkeleton />;
  }

  if (error) {
    return (
      <PanelState
        title="Could not score this item"
        body={error}
        actionLabel="Try again"
        onAction={retry}
      />
    );
  }

  if (!verdict) {
    return (
      <PanelState
        title="No verdict visible"
        body="This content either predates Lighthouse or the current user is not authorized to view moderator verdict data."
        actionLabel="Score now"
        onAction={retry}
      />
    );
  }

  return <EvidencePanelBody route={route} verdict={verdict} />;
}

function EvidencePanelBody({
  route,
  verdict,
}: {
  route: Extract<LighthouseRoute, { kind: 'panel' }>;
  verdict: VerdictView;
}) {
  const band = bandForBadge({ pAi: verdict.pAi, stage: verdict.stage, forceVisible: true });
  const accent = accentForBand(band);
  const originalUrl = verdict.permalink ? `https://www.reddit.com${verdict.permalink}` : undefined;

  return (
    <div
      className="mx-auto flex w-full max-w-5xl flex-col overflow-hidden"
      style={{
        gap: spacing.lg,
        minWidth: 0,
        padding: `clamp(${spacing.lg}px, 3vw, ${spacing.xl * 2}px)`,
        paddingBottom: 88,
      }}
    >
      <section
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]"
        style={{
          borderBottom: `1px solid ${colors.line}`,
          paddingBottom: spacing.lg,
        }}
      >
        <div className="flex min-w-0 flex-col" style={{ gap: spacing.xs }}>
          <Badge
            pAi={verdict.pAi}
            stage={verdict.stage}
            version={verdict.weightsVersion}
            forceVisible
          />
          <h2 style={{ ...typography.heading, color: colors.ink }}>{badgeLabel(verdict.pAi)}</h2>
          <p style={{ ...typography.standard, color: colors.muted, overflowWrap: 'anywhere' }}>
            {verdict.authorName ? `u/${verdict.authorName}` : verdict.authorId}
            {verdict.createdAt ? ` | submitted ${relativeTime(verdict.createdAt)}` : ''}
          </p>
        </div>
        <div
          className="flex min-w-0 flex-wrap items-start justify-start sm:justify-end"
          style={{ gap: spacing.sm }}
        >
          {originalUrl ? (
            <button
              type="button"
              onClick={() => navigateTo(originalUrl)}
              style={secondaryButtonStyle}
            >
              Open original
            </button>
          ) : null}
          <span
            style={{
              ...typography.compact,
              color: colors.muted,
              maxWidth: 220,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {route.targetKind === 'comment' ? 'Comment' : 'Post'} {route.targetId}
          </span>
        </div>
      </section>

      <section>
        <p style={{ ...typography.compact, color: colors.muted }}>p(AI)</p>
        <div className="grid gap-3 md:grid-cols-[160px_minmax(0,1fr)] md:items-end">
          <p style={{ color: colors.ink, fontSize: 44, fontWeight: 800, lineHeight: '48px' }}>
            {Math.round(verdict.pAi * 100)}%
          </p>
          <p style={{ ...typography.standard, color: colors.muted, maxWidth: 620 }}>
            {summaryForVerdict(verdict)}
          </p>
        </div>
      </section>

      <section className="grid min-w-0 gap-6">
        <div className="flex flex-col" style={{ gap: spacing.md }}>
          <SectionTitle title="Stage 1 features" />
          <FeatureBars features={verdict.features} color={accent} />
        </div>
        <div className="flex flex-col" style={{ gap: spacing.md }}>
          <SectionTitle title="Stage 2 evidence" />
          <Stage2Evidence verdict={verdict} color={accent} />
        </div>
      </section>

      <footer style={{ ...typography.compact, color: colors.muted }}>
        {provenanceText(verdict)}
      </footer>

      <ActionRow />
    </div>
  );
}

function Stage2Evidence({ verdict, color }: { verdict: VerdictView; color: string }) {
  if (!verdict.stage.includes('STAGE_1_2')) {
    return (
      <p style={{ ...typography.standard, color: colors.muted }}>
        Stage 2 not run: {stageReason(verdict.stage)}.
      </p>
    );
  }

  if (verdict.evidence.length === 0) {
    return (
      <p style={{ ...typography.standard, color: colors.muted }}>
        Stage 2 returned no evidence phrases.
      </p>
    );
  }

  return (
    <div className="flex flex-col" style={{ gap: spacing.sm }}>
      {verdict.evidence.slice(0, 5).map((phrase) => (
        <blockquote
          key={phrase}
          style={{
            ...typography.standard,
            borderLeft: `3px solid ${color}`,
            color: colors.ink,
            fontStyle: 'italic',
            margin: 0,
            padding: `${spacing.xs}px 0 ${spacing.xs}px ${spacing.md}px`,
          }}
        >
          "{phrase}"
        </blockquote>
      ))}
    </div>
  );
}

function ActionRow() {
  return (
    <div
      className="sticky bottom-0 flex flex-wrap items-center"
      style={{
        background: colors.surface,
        borderTop: `1px solid ${colors.line}`,
        gap: spacing.sm,
        marginTop: spacing.sm,
        padding: `${spacing.md}px 0`,
      }}
    >
      {['Yes', 'No', 'Unsure'].map((label) => (
        <button key={label} type="button" style={secondaryButtonStyle}>
          {label}
        </button>
      ))}
      <button type="button" style={primaryButtonStyle}>
        Apply removal reason
      </button>
      <button type="button" style={secondaryButtonStyle}>
        Add mod note
      </button>
      <button type="button" style={linkButtonStyle}>
        Dismiss
      </button>
    </div>
  );
}

function EvidenceSkeleton() {
  return (
    <div className="flex flex-col" style={{ gap: spacing.lg }}>
      <SkeletonLine width="110px" />
      <SkeletonLine width="45%" height={32} />
      <SkeletonLine width="100%" />
      <div className="grid gap-4 md:grid-cols-2">
        <SkeletonBlock />
        <SkeletonBlock />
      </div>
      <SkeletonLine width="60%" />
    </div>
  );
}

function PanelState({
  title,
  body,
  actionLabel,
  onAction,
}: {
  title: string;
  body: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="flex flex-col" style={{ gap: spacing.md }}>
      <h2 style={{ ...typography.heading, color: colors.ink }}>{title}</h2>
      <p style={{ ...typography.standard, color: colors.muted }}>{body}</p>
      <button type="button" onClick={onAction} style={primaryButtonStyle}>
        {actionLabel}
      </button>
    </div>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <h3 style={{ ...typography.heading, color: colors.ink }}>{title}</h3>;
}

function SkeletonLine({ width, height = 20 }: { width: string; height?: number }) {
  return (
    <div
      style={{
        background: colors.surfaceSubtle,
        borderRadius: radii.pill,
        height,
        width,
      }}
    />
  );
}

function SkeletonBlock() {
  return (
    <div
      style={{
        background: colors.surfaceSubtle,
        border: `1px solid ${colors.line}`,
        borderRadius: radii.md,
        height: 180,
      }}
    />
  );
}

function accentForBand(band: string): string {
  if (band === 'red') {
    return confidenceColors.red_85_plus;
  }
  if (band === 'orange') {
    return confidenceColors.orange_65_85;
  }
  if (band === 'gray') {
    return confidenceColors.gray_uncertain;
  }

  return confidenceColors.green_below_20;
}

function summaryForVerdict(verdict: VerdictView): string {
  if (verdict.stage === 'STAGE_1_2' || verdict.stage === 'STAGE_1_2_CACHED') {
    return 'Stage 2 reviewed the borderline signal and was fused with Stage 1.';
  }
  if (verdict.stage === 'BUDGET_EXHAUSTED') {
    return 'Stage 1 scored this item; Stage 2 was skipped because the daily budget is exhausted.';
  }
  if (verdict.stage === 'STAGE_2_DEGRADED') {
    return 'Stage 1 scored this item; Stage 2 was unavailable and the result fell back safely.';
  }
  if (verdict.stage.startsWith('SKIPPED')) {
    return 'This item was skipped by the scoring gate.';
  }

  return 'Stage 1 scored this item without an LLM call.';
}

function stageReason(stage: string): string {
  if (stage === 'BUDGET_EXHAUSTED') {
    return 'budget exhausted';
  }
  if (stage === 'STAGE_2_DEGRADED') {
    return 'provider unavailable';
  }
  if (stage === 'SKIPPED_TOO_SHORT') {
    return 'content shorter than the minimum length';
  }
  if (stage === 'SKIPPED_MOD_AUTHOR') {
    return 'moderator or app-authored content';
  }

  return 'not needed for this score';
}

function provenanceText(verdict: VerdictView): string {
  const model = verdict.model ?? 'stage1-only';
  const prompt = verdict.promptVersion ?? 'none';
  const costCents = ((verdict.costUsd ?? 0) * 100).toFixed(3);
  return `Model: ${model} | Prompt: ${prompt} | Weights: ${verdict.weightsVersion} | Cost: ${costCents} cents | Verdict ${relativeTime(verdict.ts)}`;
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

const secondaryButtonStyle = {
  ...typography.compact,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.pill,
  color: colors.ink,
  minHeight: 36,
  padding: `${spacing.sm}px ${spacing.lg}px`,
  whiteSpace: 'nowrap',
};

const primaryButtonStyle = {
  ...secondaryButtonStyle,
  background: colors.ink,
  border: `1px solid ${colors.ink}`,
  color: colors.surface,
};

const linkButtonStyle = {
  ...typography.compact,
  color: colors.muted,
  minHeight: 36,
  padding: `${spacing.sm}px`,
  textDecoration: 'underline',
};
