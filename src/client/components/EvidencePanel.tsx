import { navigateTo } from '@devvit/web/client';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type {
  LighthouseRoute,
  ModeratorFeedback,
  PanelActionResponse,
  RemovalReasonView,
  RemovalReasonsResponse,
  VerdictView,
} from '../../shared/api';
import { BeamGauge, LhMark, SignalBar, VerdictChip } from './DesignPrimitives';
import { labelForScore } from './verdictTheme';
import { useVerdict } from '../hooks/useVerdict';
import { useCompactViewport } from '../hooks/useCompactViewport';

export function EvidencePanel({ route }: { route: Extract<LighthouseRoute, { kind: 'panel' }> }) {
  const { loading, verdict, error, retry } = useVerdict(route.targetId);

  if (loading) {
    return (
      <ReviewShell title="Loading review">
        <section className="card review-card skeleton-review" aria-busy="true">
          <span className="skeleton title" />
          <span className="skeleton large-line" />
          <span className="skeleton block" />
        </section>
      </ReviewShell>
    );
  }

  if (error) {
    return (
      <ReviewShell title="Review unavailable">
        <PanelState title="Could not score this item" body={friendlyPanelError(error)}>
          <button className="btn btn-primary" type="button" onClick={retry}>
            Try again
          </button>
        </PanelState>
      </ReviewShell>
    );
  }

  if (!verdict) {
    return (
      <ReviewShell title="Review unavailable">
        <PanelState title="No score yet" body="Score this item now, or open the original item.">
          <button className="btn btn-primary" type="button" onClick={retry}>
            Score now
          </button>
        </PanelState>
      </ReviewShell>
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
  const [showAllSignals, setShowAllSignals] = useState(false);
  const compact = useCompactViewport();
  const originalUrl = verdict.permalink ? `https://www.reddit.com${verdict.permalink}` : undefined;
  const featureRows = showAllSignals ? verdict.features ?? [] : (verdict.features ?? []).slice(0, 3);

  if (compact) {
    return <MobileEvidencePanelBody route={route} verdict={verdict} />;
  }

  return (
    <ReviewShell title={`Review ${route.targetId}`}>
      <article className="card review-card">
        <header className="review-hero">
          <div className="review-copy">
            <VerdictChip value={verdict.pAi} label={labelForScore(verdict.pAi)} />
            <h1>{labelForScore(verdict.pAi)}</h1>
            <p>
              {verdict.authorName ? `u/${verdict.authorName}` : verdict.authorId}
              {verdict.createdAt ? ` | submitted ${relativeTime(verdict.createdAt)}` : ''}
            </p>
            <div className="review-target">
              {originalUrl ? (
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => navigateTo(originalUrl)}
                >
                  Open original
                </button>
              ) : null}
              <span>
                {route.targetKind === 'comment' ? 'Comment' : 'Post'} {route.targetId}
              </span>
            </div>
          </div>
          <BeamGauge value={verdict.pAi} />
        </header>

        <section className="content-quote" aria-label="Content excerpt">
          <p>{verdict.excerpt ?? fallbackExcerpt(verdict)}</p>
        </section>

        <section className="review-summary">
          <p>{summaryForScore(verdict)}</p>
        </section>

        <ActionRow verdict={verdict} originalUrl={originalUrl} targetKind={route.targetKind} />

        <section className="signals">
          <div className="section-title">
            <div>
              <h2>Local signals</h2>
              <p>{verdict.features?.length ? 'Highest contribution features' : 'Cached score'}</p>
            </div>
            {verdict.features && verdict.features.length > 3 ? (
              <button
                className="link-btn"
                type="button"
                aria-expanded={showAllSignals}
                onClick={() => setShowAllSignals((value) => !value)}
              >
                {showAllSignals ? 'Show fewer' : `Show all ${verdict.features.length}`}
              </button>
            ) : null}
          </div>
          {featureRows.length > 0 ? (
            <div className="signal-list">
              {featureRows.map((feature) => (
                <SignalBar
                  key={feature.id}
                  contribution={feature.contribution}
                  label={feature.label}
                  score={feature.score}
                  weight={feature.weight}
                />
              ))}
            </div>
          ) : (
            <p className="empty-copy">Feature details are not available for this cached score.</p>
          )}
        </section>

        <Stage2Evidence verdict={verdict} />

        <footer className="review-provenance">
          {provenanceParts(verdict).map((part) => (
            <span key={part.label}>
              {part.label}: {part.value}
            </span>
          ))}
        </footer>
      </article>
    </ReviewShell>
  );
}

function MobileEvidencePanelBody({
  route,
  verdict,
}: {
  route: Extract<LighthouseRoute, { kind: 'panel' }>;
  verdict: VerdictView;
}) {
  const [tab, setTab] = useState<'summary' | 'signals' | 'llm'>('summary');
  const originalUrl = verdict.permalink ? `https://www.reddit.com${verdict.permalink}` : undefined;
  const title = labelForScore(verdict.pAi);

  return (
    <ReviewShell title={`Review ${route.targetId}`}>
      <article className="mobile-shell mobile-review" aria-label="Lighthouse mobile review">
        <header className="mobile-brand-row">
          <LhMark size={34} />
          <div>
            <p>Lighthouse</p>
            <span>Review {route.targetId}</span>
          </div>
        </header>

        <section className="mobile-review-hero">
          <div className="mobile-review-copy">
            <VerdictChip value={verdict.pAi} label={labelForScore(verdict.pAi)} compact />
            <h1>{title}</h1>
            <p>
              {verdict.authorName ? `u/${verdict.authorName}` : verdict.authorId}
              {verdict.createdAt ? ` | ${relativeTime(verdict.createdAt)}` : ''}
            </p>
            <div className="mobile-target-row">
              {originalUrl ? (
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => navigateTo(originalUrl)}
                >
                  Open original
                </button>
              ) : null}
              <span>
                {route.targetKind === 'comment' ? 'Comment' : 'Post'} {route.targetId}
              </span>
            </div>
          </div>
          <BeamGauge value={verdict.pAi} size={68} />
        </section>

        <ActionRow
          compact
          verdict={verdict}
          originalUrl={originalUrl}
          targetKind={route.targetKind}
        />

        <nav className="mobile-section-tabs mobile-review-tabs" aria-label="Review sections">
          {(['summary', 'signals', 'llm'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-current={tab === item ? 'page' : undefined}
              onClick={() => setTab(item)}
            >
              {reviewTabLabel(item)}
            </button>
          ))}
        </nav>

        <section className="mobile-review-pane">
          {tab === 'summary' ? (
            <MobileReviewSummary verdict={verdict} />
          ) : tab === 'signals' ? (
            <MobileSignalPane features={verdict.features ?? []} />
          ) : (
            <MobileLlmPane verdict={verdict} />
          )}
        </section>
      </article>
    </ReviewShell>
  );
}

function MobileReviewSummary({ verdict }: { verdict: VerdictView }) {
  const summaryEvidence = mobileSummaryEvidence(verdict);

  return (
    <div className="mobile-review-summary">
      <p className="mobile-summary-copy">{mobileSummaryCopy(verdict)}</p>
      <div className="mobile-summary-evidence">
        {summaryEvidence.map((item) => (
          <blockquote key={item}>{item}</blockquote>
        ))}
      </div>
      <div className="mobile-provenance">
        {provenanceParts(verdict).map((part) => (
          <span key={part.label}>
            {part.label}: {part.value}
          </span>
        ))}
      </div>
    </div>
  );
}

function MobileSignalPane({ features }: { features: NonNullable<VerdictView['features']> }) {
  const [page, setPage] = useState(0);
  const pageSize = 3;
  const pageCount = Math.max(1, Math.ceil(features.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const visible = features.slice(safePage * pageSize, safePage * pageSize + pageSize);

  if (features.length === 0) {
    return <p className="empty-copy">Signal details are unavailable for this older cached score.</p>;
  }

  return (
    <>
      <div className="mobile-signal-list">
        {visible.map((feature) => (
          <div key={feature.id} className="mobile-signal-row">
            <div>
              <span>{feature.label}</span>
              <small>
                w {feature.weight.toFixed(2)} | c {feature.contribution.toFixed(3)}
              </small>
            </div>
            <strong>{feature.score.toFixed(2)}</strong>
            <i style={{ width: `${Math.round(Math.max(0, Math.min(1, feature.score)) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mobile-pager">
        <button
          className="btn btn-secondary"
          type="button"
          disabled={safePage === 0}
          onClick={() => setPage((value) => Math.max(0, value - 1))}
        >
          Prev
        </button>
        <span>
          {safePage + 1}/{pageCount}
        </span>
        <button
          className="btn btn-primary"
          type="button"
          disabled={safePage >= pageCount - 1}
          onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
        >
          Next
        </button>
      </div>
    </>
  );
}

function MobileLlmPane({ verdict }: { verdict: VerdictView }) {
  if (!verdict.stage.includes('STAGE_1_2')) {
    return (
      <div className="mobile-llm-pane">
        <h2>LLM review</h2>
        <p>Skipped: {reviewReason(verdict)}.</p>
        <div className="mobile-provenance">
          {provenanceParts(verdict).map((part) => (
            <span key={part.label}>
              {part.label}: {part.value}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mobile-llm-pane">
      <h2>LLM review</h2>
      <p>{verdict.model ?? 'configured provider'}</p>
      <div className="mobile-quote-list">
        {verdict.evidence.length > 0 ? (
          verdict.evidence.slice(0, 3).map((phrase) => <blockquote key={phrase}>{phrase}</blockquote>)
        ) : (
          <p>The model did not return short evidence phrases.</p>
        )}
      </div>
    </div>
  );
}

function ActionRow({
  compact = false,
  verdict,
  originalUrl,
  targetKind,
}: {
  compact?: boolean;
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
    setStatus({ tone: response.status === 'ok' ? 'success' : 'error', message: response.message });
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
    setStatus({ tone: response.status === 'ok' ? 'success' : 'error', message: response.message });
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

      <section
        className={`action-tray${compact ? ' is-compact' : ''}`}
        aria-label="Moderator actions"
      >
        <div className="verdict-actions">
          {(['YES', 'NO', 'UNSURE'] as const).map((feedback) => (
            <button
              key={feedback}
              type="button"
              aria-pressed={feedbackRecorded[feedback] === true}
              className={`verdict-btn ${feedbackRecorded[feedback] ? 'is-selected' : ''}`}
              disabled={pendingAction !== null || feedbackRecorded[feedback] === true}
              onClick={() => void recordFeedback(feedback)}
            >
              {feedbackRecorded[feedback] ? 'Done' : feedbackLabel(feedback, compact)}
            </button>
          ))}
        </div>
        <div className="button-row">
          <button
            className="btn btn-primary"
            type="button"
            disabled={pendingAction !== null}
            onClick={() => void openRemovalDialog()}
          >
            {pendingAction === 'remove' ? 'Loading' : compact ? 'Remove' : 'Apply removal reason'}
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={pendingAction !== null}
            onClick={() => void addModNote()}
          >
            {pendingAction === 'mod-note' ? 'Adding' : compact ? 'Note' : 'Add mod note'}
          </button>
          <button
            className="link-btn"
            type="button"
            onClick={() => (originalUrl ? navigateTo(originalUrl) : history.back())}
          >
            {compact ? 'Skip' : 'Dismiss'}
          </button>
        </div>
        {status ? (
          <p
            className={`inline-notice ${status.tone}`}
            role={status.tone === 'error' ? 'alert' : 'status'}
          >
            {status.message}
            {status.undoable ? (
              <button
                className="link-btn"
                type="button"
                disabled={pendingAction !== null}
                onClick={() => void undoRemoval()}
              >
                Undo
              </button>
            ) : null}
          </p>
        ) : null}
      </section>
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
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="removal-title">
      <section className="card modal-card">
        <h2 id="removal-title">Remove this {targetKind}?</h2>
        <p>Choose an existing removal reason, then confirm.</p>
        <div className="reason-list">
          {state.reasons.length > 0 ? (
            state.reasons.map((reason) => (
              <label key={reason.id} className="reason-option">
                <input
                  checked={state.selectedReasonId === reason.id}
                  name="removal-reason"
                  type="radio"
                  onChange={() => onSelectReason(reason.id)}
                />
                <span>
                  <strong>{reason.title}</strong>
                  <small>{reason.message.replaceAll('{kind}', targetKind)}</small>
                </span>
              </label>
            ))
          ) : (
            <div className="reason-option">
              <p>No removal reasons are configured yet for r/{state.subredditName}.</p>
              <button className="link-btn" type="button" onClick={() => navigateTo(state.manageUrl)}>
                Open removal reasons
              </button>
            </div>
          )}
        </div>
        <div className="button-row modal-actions">
          <button className="btn btn-secondary" type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-danger" type="button" disabled={pending} onClick={onConfirm}>
            {pending ? 'Removing' : 'Remove'}
          </button>
        </div>
      </section>
    </div>
  );
}

function Stage2Evidence({ verdict }: { verdict: VerdictView }) {
  if (!verdict.stage.includes('STAGE_1_2')) {
    return (
      <section className="llm-review">
        <div className="section-title">
          <div>
            <h2>LLM review</h2>
            <p>Skipped</p>
          </div>
        </div>
        <p>LLM review skipped: {reviewReason(verdict)}.</p>
      </section>
    );
  }

  return (
    <section className="llm-review">
      <div className="section-title">
        <div>
          <h2>LLM review</h2>
          <p>{verdict.model ?? 'configured provider'}</p>
        </div>
      </div>
      {verdict.evidence.length > 0 ? (
        <div className="quote-grid">
          {verdict.evidence.slice(0, 5).map((phrase) => (
            <blockquote key={phrase}>{phrase}</blockquote>
          ))}
        </div>
      ) : (
        <p>The model did not return short evidence phrases.</p>
      )}
    </section>
  );
}

function ReviewShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="console review-console">
      <header className="console-topbar">
        <div className="brand">
          <LhMark />
          <div>
            <p>Lighthouse</p>
            <span>{title}</span>
          </div>
        </div>
      </header>
      <section className="console-main review-main">{children}</section>
    </main>
  );
}

function PanelState({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <section className="card state-card">
      <h1>{title}</h1>
      <p>{body}</p>
      <div className="button-row">{children}</div>
    </section>
  );
}

function reviewTabLabel(tab: string): string {
  if (tab === 'summary') {
    return 'Summary';
  }
  if (tab === 'signals') {
    return 'Signals';
  }
  if (tab === 'llm') {
    return 'LLM';
  }
  return 'Actions';
}

function mobileSummaryCopy(verdict: VerdictView): string {
  if ((verdict.stage === 'STAGE_1_2' || verdict.stage === 'STAGE_1_2_CACHED') && verdict.evidence.length > 0) {
    return 'Second review found these phrases most useful for the call.';
  }

  return summaryForScore(verdict);
}

function mobileSummaryEvidence(verdict: VerdictView): string[] {
  if ((verdict.stage === 'STAGE_1_2' || verdict.stage === 'STAGE_1_2_CACHED') && verdict.evidence.length > 0) {
    return verdict.evidence.slice(0, 2);
  }

  const features = verdict.features ?? [];
  if (features.length > 0) {
    return features.slice(0, 2).map((feature) => `${feature.label}: ${Math.round(feature.score * 100)}% signal strength`);
  }

  return [reviewReason(verdict)];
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
  if (verdict.routingReason === 'LLM_KEY_MISSING') {
    return 'The local detector scored this item because no LLM API key is configured.';
  }

  return 'The local detector scored this item without an LLM call.';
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

function fallbackExcerpt(verdict: VerdictView): string {
  return verdict.evidence.find((item) => item.trim().length > 0) ?? 'No excerpt is available.';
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

function feedbackLabel(feedback: ModeratorFeedback, compact = false): string {
  if (feedback === 'YES') {
    return compact ? 'AI' : 'Yes';
  }
  if (feedback === 'NO') {
    return compact ? 'Human' : 'No';
  }
  return 'Unsure';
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
