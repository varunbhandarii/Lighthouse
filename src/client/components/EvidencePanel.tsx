import { navigateTo } from '@devvit/web/client';
import { useState } from 'react';
import type {
  LighthouseRoute,
  ModeratorFeedback,
  PanelActionResponse,
  RemovalReasonView,
  RemovalReasonsResponse,
  VerdictView,
} from '../../shared/api';
import { Badge } from './Badge';
import { bandForBadge, badgeLabel } from './badgeLogic';
import { FeatureBars } from './FeatureBars';
import { colors, confidenceColors, radii, spacing, typography } from '../theme';
import { useVerdict } from '../hooks/useVerdict';

export function EvidencePanel({ route }: { route: Extract<LighthouseRoute, { kind: 'panel' }> }) {
  const { loading, verdict, error, retry } = useVerdict(route.targetId);

  if (loading) {
    return (
      <div className="lh-panel mx-auto flex w-full max-w-5xl flex-col" style={panelChromeStyle}>
        <EvidenceSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <PanelState
        title="Could not score this item"
        body={friendlyPanelError(error)}
        actionLabel="Try again"
        onAction={retry}
      />
    );
  }

  if (!verdict) {
    return (
      <PanelState
        title="No score yet"
        body="Score this item now, or open the original if it was already removed."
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
  const [showFullEvidence, setShowFullEvidence] = useState(false);
  const band = bandForBadge({ pAi: verdict.pAi, stage: verdict.stage, forceVisible: true });
  const accent = accentForBand(band);
  const originalUrl = verdict.permalink ? `https://www.reddit.com${verdict.permalink}` : undefined;

  return (
    <div
      className="lh-panel mx-auto flex w-full max-w-5xl flex-col"
      style={{
        background: colors.surface,
        color: colors.ink,
        minWidth: 0,
      }}
    >
      <section
        className="lh-panel-header grid gap-4"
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
              aria-label="Open the original Reddit item"
              onClick={() => navigateTo(originalUrl)}
              style={secondaryButtonStyle}
            >
              Open original
            </button>
          ) : null}
          <span
            className="lh-target-chip"
            style={{
              ...typography.compact,
              color: colors.muted,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {route.targetKind === 'comment' ? 'Comment' : 'Post'} {route.targetId}
          </span>
        </div>
      </section>

      <section className="lh-score-section">
        <p style={{ ...typography.compact, color: colors.muted }}>AI likelihood</p>
        <div className="lh-score-grid grid gap-3 md:grid-cols-[160px_minmax(0,1fr)] md:items-end">
          <p className="lh-score-value" style={{ color: colors.ink }}>
            {Math.round(verdict.pAi * 100)}%
          </p>
          <p style={{ ...typography.standard, color: colors.muted, maxWidth: 620 }}>
            {summaryForScore(verdict)}
          </p>
        </div>
      </section>

      <ActionRow verdict={verdict} originalUrl={originalUrl} targetKind={route.targetKind} />

      <section className="lh-mobile-summary" style={{ borderTop: `1px solid ${colors.line}` }}>
        <p style={{ ...typography.compact, color: colors.muted }}>Evidence summary</p>
        <p style={{ ...typography.standard, color: colors.ink }}>
          {mobileEvidenceSummary(verdict)}
        </p>
        <button
          type="button"
          aria-expanded={showFullEvidence}
          aria-controls="lh-full-evidence"
          className="lh-evidence-expander"
          onClick={() => setShowFullEvidence((value) => !value)}
          style={secondaryButtonStyle}
        >
          {showFullEvidence ? 'Hide full evidence' : 'Show full evidence'}
        </button>
      </section>

      <section
        id="lh-full-evidence"
        className={`lh-detail-sections grid min-w-0 gap-6${showFullEvidence ? ' is-expanded' : ''}`}
      >
        <div className="flex flex-col" style={{ gap: spacing.md }}>
          <SectionTitle title="Local signals" />
          <FeatureBars features={verdict.features} color={accent} />
        </div>
        <div className="flex flex-col" style={{ gap: spacing.md }}>
          <SectionTitle title="LLM review" />
          <Stage2Evidence verdict={verdict} color={accent} />
        </div>
      </section>

      <footer className="lh-provenance" style={{ ...typography.compact, color: colors.muted }}>
        {provenanceParts(verdict).map((part) => (
          <span key={part.label}>
            {part.label}: {part.value}
          </span>
        ))}
      </footer>
    </div>
  );
}

function Stage2Evidence({ verdict, color }: { verdict: VerdictView; color: string }) {
  if (!verdict.stage.includes('STAGE_1_2')) {
    return (
      <p style={{ ...typography.standard, color: colors.muted }}>
        LLM review skipped: {reviewReason(verdict)}.
      </p>
    );
  }

  if (verdict.evidence.length === 0) {
    return (
      <p style={{ ...typography.standard, color: colors.muted }}>
        The LLM review did not return short evidence phrases.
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

function ActionRow({
  verdict,
  originalUrl,
  targetKind,
}: {
  verdict: VerdictView;
  originalUrl: string | undefined;
  targetKind: 'post' | 'comment';
}) {
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [status, setStatus] = useState<ActionStatus | null>(null);
  const [feedbackRecorded, setFeedbackRecorded] = useState<
    Partial<Record<ModeratorFeedback, boolean>>
  >({});
  const [removalDialog, setRemovalDialog] = useState<RemovalDialogState | null>(null);

  async function recordFeedback(feedback: ModeratorFeedback) {
    if (feedbackRecorded[feedback] || pendingAction) {
      return;
    }

    setPendingAction(feedback);
    const response = await postPanelAction('/api/lighthouse/actions/feedback', {
      contentId: verdict.contentId,
      feedback,
    });
    setPendingAction(null);

    if (response.status === 'ok') {
      setFeedbackRecorded((current) => ({ ...current, [feedback]: true }));
      setStatus({
        tone: 'success',
        message: response.duplicate ? 'Already recorded.' : response.message,
      });
    } else {
      setStatus({ tone: 'error', message: response.message });
    }
  }

  async function openRemovalDialog() {
    if (pendingAction) {
      return;
    }

    setPendingAction('remove');
    const response = await fetch('/api/lighthouse/actions/removal-reasons');
    const body = (await response.json()) as RemovalReasonsResponse;
    setPendingAction(null);

    if (body.status === 'error') {
      setStatus({ tone: 'error', message: body.message });
      return;
    }

    setRemovalDialog({
      reasons: body.reasons,
      selectedReasonId: body.defaultReasonId,
      manageUrl: body.manageUrl,
      subredditName: body.subredditName,
    });
  }

  async function confirmRemoval() {
    if (!removalDialog || pendingAction) {
      return;
    }

    setPendingAction('confirm-remove');
    const response = await postPanelAction('/api/lighthouse/actions/remove', {
      contentId: verdict.contentId,
      reasonId: removalDialog.selectedReasonId,
    });
    setPendingAction(null);
    setRemovalDialog(null);

    if (response.status === 'ok') {
      setStatus({ tone: 'success', message: response.message, undoable: true });
    } else {
      setStatus({ tone: 'error', message: response.message });
    }
  }

  async function undoRemoval() {
    if (pendingAction) {
      return;
    }

    setPendingAction('undo');
    const response = await postPanelAction('/api/lighthouse/actions/approve', {
      contentId: verdict.contentId,
    });
    setPendingAction(null);

    if (response.status === 'ok') {
      setStatus({ tone: 'success', message: response.message });
    } else {
      setStatus({ tone: 'error', message: response.message });
    }
  }

  async function addModNote() {
    if (pendingAction) {
      return;
    }

    setPendingAction('mod-note');
    const response = await postPanelAction('/api/lighthouse/actions/mod-note', {
      contentId: verdict.contentId,
    });
    setPendingAction(null);

    if (response.status === 'ok') {
      setStatus({ tone: 'success', message: response.message });
    } else {
      setStatus({ tone: 'error', message: response.message });
    }
  }

  return (
    <>
      {removalDialog ? (
        <RemovalDialog
          state={removalDialog}
          targetKind={targetKind}
          pending={pendingAction === 'confirm-remove'}
          onSelectReason={(selectedReasonId) =>
            setRemovalDialog((current) => (current ? { ...current, selectedReasonId } : current))
          }
          onCancel={() => setRemovalDialog(null)}
          onConfirm={confirmRemoval}
        />
      ) : null}

      <div
        className="lh-action-row"
        style={{
          background: colors.surface,
          borderTop: `1px solid ${colors.line}`,
          gap: spacing.sm,
          marginTop: spacing.sm,
        }}
      >
        <div className="lh-action-group" aria-label="Verdict feedback">
          {(['YES', 'NO', 'UNSURE'] as const).map((feedback) => (
            <button
              key={feedback}
              type="button"
              aria-label={`${feedbackLabel(feedback)}: mark this score as ${feedbackDescription(feedback)}`}
              aria-pressed={feedbackRecorded[feedback] === true}
              disabled={pendingAction !== null || feedbackRecorded[feedback] === true}
              onClick={() => void recordFeedback(feedback)}
              style={feedbackRecorded[feedback] ? selectedButtonStyle : secondaryButtonStyle}
            >
              {feedbackRecorded[feedback] ? 'Thanks' : feedbackLabel(feedback)}
            </button>
          ))}
        </div>
        <div className="lh-action-group" aria-label="Moderator actions">
          <button
            className="lh-action-secondary"
            type="button"
            aria-label="Apply a Reddit removal reason to this item"
            disabled={pendingAction !== null}
            onClick={() => void openRemovalDialog()}
            style={primaryButtonStyle}
          >
            {pendingAction === 'remove' ? 'Loading reasons...' : 'Apply removal reason'}
          </button>
          <button
            className="lh-action-secondary"
            type="button"
            aria-label="Add a Reddit mod note for this item"
            disabled={pendingAction !== null}
            onClick={() => void addModNote()}
            style={secondaryButtonStyle}
          >
            {pendingAction === 'mod-note' ? 'Adding note...' : 'Add mod note'}
          </button>
          <button
            className="lh-action-dismiss"
            type="button"
            aria-label="Dismiss this review and return to the original item"
            onClick={() => (originalUrl ? navigateTo(originalUrl) : history.back())}
            style={linkButtonStyle}
          >
            Dismiss
          </button>
        </div>
        {status ? (
          <div
            aria-live="polite"
            className="basis-full"
            role={status.tone === 'error' ? 'alert' : 'status'}
            style={{ ...typography.compact, color: statusColor(status) }}
          >
            {status.message}
            {status.undoable ? (
              <button
                type="button"
                aria-label="Undo the removal action"
                disabled={pendingAction !== null}
                onClick={() => void undoRemoval()}
                style={{ ...linkButtonStyle, color: colors.ink, marginLeft: spacing.sm }}
              >
                Undo
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

function RemovalDialog({
  state,
  targetKind,
  pending,
  onSelectReason,
  onCancel,
  onConfirm,
}: {
  state: RemovalDialogState;
  targetKind: 'post' | 'comment';
  pending: boolean;
  onSelectReason: (reasonId: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-describedby="removal-description"
      aria-labelledby="removal-title"
      className="fixed inset-0 z-10 flex items-end justify-center p-4 sm:items-center"
      style={{ background: 'rgba(17, 24, 39, 0.42)' }}
    >
      <div
        className="w-full max-w-lg"
        style={{
          background: colors.surface,
          border: `1px solid ${colors.line}`,
          borderRadius: radii.md,
          boxShadow: '0 20px 60px rgba(17, 24, 39, 0.25)',
          padding: spacing.lg,
        }}
      >
        <h3 id="removal-title" style={{ ...typography.heading, color: colors.ink }}>
          Remove this {targetKind}?
        </h3>
        <p
          id="removal-description"
          style={{ ...typography.standard, color: colors.muted, marginTop: spacing.sm }}
        >
          Choose an existing removal reason, then confirm. Cancel is the safe default.
        </p>

        <div className="flex flex-col" style={{ gap: spacing.sm, marginTop: spacing.lg }}>
          {state.reasons.length > 0 ? (
            state.reasons.map((reason) => (
              <label
                key={reason.id}
                className="flex items-start"
                style={{
                  border: `1px solid ${colors.line}`,
                  borderRadius: radii.md,
                  gap: spacing.sm,
                  padding: spacing.md,
                }}
              >
                <input
                  type="radio"
                  name="removal-reason"
                  checked={state.selectedReasonId === reason.id}
                  onChange={() => onSelectReason(reason.id)}
                />
                <span>
                  <span style={{ ...typography.compact, color: colors.ink }}>
                    {reason.title}
                    {reason.aiRelated ? ' - AI related' : ''}
                  </span>
                  <span
                    className="line-clamp-2"
                    style={{ ...typography.compact, color: colors.muted, display: 'block' }}
                  >
                    {reason.message.replaceAll('{kind}', targetKind)}
                  </span>
                </span>
              </label>
            ))
          ) : (
            <div
              style={{
                border: `1px solid ${colors.line}`,
                borderRadius: radii.md,
                padding: spacing.md,
              }}
            >
              <p style={{ ...typography.standard, color: colors.muted }}>
                No removal reasons are configured yet for r/{state.subredditName}.
              </p>
              <button
                type="button"
                onClick={() => navigateTo(state.manageUrl)}
                style={{ ...linkButtonStyle, color: colors.ink, paddingLeft: 0 }}
              >
                Create one now
              </button>
            </div>
          )}
        </div>

        <div
          className="flex flex-wrap justify-end"
          style={{ gap: spacing.sm, marginTop: spacing.lg }}
        >
          <button type="button" autoFocus onClick={onCancel} style={secondaryButtonStyle}>
            Cancel
          </button>
          <button type="button" disabled={pending} onClick={onConfirm} style={dangerButtonStyle}>
            {pending ? 'Removing...' : 'Remove'}
          </button>
        </div>
      </div>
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
    <div className="lh-panel mx-auto flex w-full max-w-5xl flex-col" style={panelChromeStyle}>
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

function summaryForScore(verdict: VerdictView): string {
  if (verdict.stage === 'STAGE_1_2' || verdict.stage === 'STAGE_1_2_CACHED') {
    return 'A second review checked the borderline local score.';
  }
  if (verdict.stage === 'BUDGET_EXHAUSTED') {
    return 'The local score is shown because the daily LLM budget is exhausted.';
  }
  if (verdict.stage === 'STAGE_2_DEGRADED') {
    if (verdict.routingReason === 'LLM_KEY_MISSING') {
      return 'The local score is shown because no LLM API key is configured.';
    }

    return 'The local score is shown because the LLM provider was unavailable.';
  }
  if (verdict.stage.startsWith('SKIPPED')) {
    return 'This item was skipped by the scoring rules.';
  }

  if (verdict.routingReason === 'STAGE2_DISABLED') {
    return 'The local detector scored this item because LLM review is disabled.';
  }

  return 'The local detector scored this item without an LLM call.';
}

function mobileEvidenceSummary(verdict: VerdictView): string {
  if (verdict.stage.includes('STAGE_1_2') && verdict.evidence.length > 0) {
    return `LLM evidence: ${verdict.evidence.slice(0, 2).join(' | ')}`;
  }

  const topFeature = verdict.features?.[0];
  if (topFeature) {
    return `Top local signal: ${topFeature.label} (${topFeature.score.toFixed(2)}).`;
  }

  return 'Detailed signal values are not available for this cached score.';
}

function reviewReason(verdict: VerdictView): string {
  if (verdict.routingReason === 'STAGE2_DISABLED') {
    return 'LLM review is disabled in app settings';
  }
  if (verdict.routingReason === 'LLM_KEY_MISSING') {
    return 'no LLM API key is configured';
  }
  if (verdict.routingReason === 'PROVIDER_UNAVAILABLE') {
    return 'the LLM provider was unavailable';
  }
  if (verdict.routingReason === 'BUDGET_EXHAUSTED' || verdict.stage === 'BUDGET_EXHAUSTED') {
    return 'daily LLM budget exhausted';
  }
  if (verdict.routingReason === 'CONFIDENT_HUMAN') {
    return 'local score was below the borderline range';
  }
  if (verdict.routingReason === 'CONFIDENT_AI') {
    return 'local score was above the borderline range';
  }
  if (verdict.routingReason === 'TOO_SHORT' || verdict.stage === 'SKIPPED_TOO_SHORT') {
    return 'content shorter than the minimum length';
  }
  if (verdict.stage === 'SKIPPED_MOD_AUTHOR') {
    return 'moderator or app-authored content';
  }

  return 'not needed for this score';
}

function provenanceParts(verdict: VerdictView): Array<{ label: string; value: string }> {
  return [
    { label: 'Model', value: verdict.model ?? 'local detector' },
    { label: 'Prompt', value: verdict.promptVersion ?? 'not used' },
    { label: 'Version', value: verdict.weightsVersion },
    { label: 'Cost', value: `${((verdict.costUsd ?? 0) * 100).toFixed(3)} cents` },
    { label: 'Scored', value: relativeTime(verdict.ts) },
  ];
}

function friendlyPanelError(error: string): string {
  return error.toLowerCase().includes('removed')
    ? 'This item may already have been removed. Open the original to confirm.'
    : error;
}

async function postPanelAction(path: string, body: unknown): Promise<PanelActionResponse> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  return (await response.json()) as PanelActionResponse;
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

function feedbackDescription(feedback: ModeratorFeedback): string {
  if (feedback === 'YES') {
    return 'AI-generated';
  }
  if (feedback === 'NO') {
    return 'not AI-generated';
  }
  return 'uncertain';
}

function statusColor(status: ActionStatus): string {
  return status.tone === 'success' ? colors.successText : confidenceColors.red_85_plus;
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

const selectedButtonStyle = {
  ...secondaryButtonStyle,
  background: colors.surfaceSubtle,
  color: colors.muted,
};

const dangerButtonStyle = {
  ...secondaryButtonStyle,
  background: confidenceColors.red_85_plus,
  border: `1px solid ${confidenceColors.red_85_plus}`,
  color: colors.surface,
};

const linkButtonStyle = {
  ...typography.compact,
  color: colors.muted,
  minHeight: 44,
  padding: `${spacing.sm}px`,
  textDecoration: 'underline',
};

const panelChromeStyle = {
  background: colors.surface,
  color: colors.ink,
  gap: spacing.md,
  minWidth: 0,
};

type ActionStatus = {
  tone: 'success' | 'error';
  message: string;
  undoable?: boolean;
};

type RemovalDialogState = {
  reasons: RemovalReasonView[];
  selectedReasonId: string;
  manageUrl: string;
  subredditName: string;
};
