import { navigateTo } from '@devvit/web/client';
import { useState } from 'react';
import type {
  DashboardActionResponse,
  ModeratorFeedback,
  PanelActionResponse,
  RecentDetectionView,
} from '../../shared/api';
import { Badge } from './Badge';
import { colors, radii, spacing, typography } from '../theme';

export function RecentFeed({
  rows,
  onFeedback,
}: {
  rows: RecentDetectionView[];
  onFeedback: () => void;
}) {
  return (
    <section className="lh-feed-section" style={sectionStyle} aria-labelledby="lh-feed-title">
      <div className="lh-section-heading">
        <div>
          <h2 id="lh-feed-title" style={{ ...typography.heading, color: colors.ink }}>
            Recent detections
          </h2>
          <p style={{ ...typography.compact, color: colors.muted }}>Latest 20 flagged items</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p style={{ ...typography.standard, color: colors.muted }}>
          Lighthouse has not seen anything to flag yet.
        </p>
      ) : (
        <div className="lh-feed-list">
          {rows.map((row) => (
            <RecentRow key={row.contentId} row={row} onFeedback={onFeedback} />
          ))}
        </div>
      )}
    </section>
  );
}

function RecentRow({ row, onFeedback }: { row: RecentDetectionView; onFeedback: () => void }) {
  const [voted, setVoted] = useState(row.voted);
  const [pending, setPending] = useState<string | null>(null);

  async function openPanel() {
    const response = await fetch('/api/lighthouse/dashboard/open-panel', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contentId: row.contentId }),
    });
    const body = (await response.json()) as DashboardActionResponse & { navigateTo?: string };
    if (body.status === 'ok' && body.navigateTo) {
      navigateTo(body.navigateTo);
    }
  }

  async function sendFeedback(feedback: ModeratorFeedback) {
    setPending(feedback);
    const response = await fetch('/api/lighthouse/actions/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contentId: row.contentId, feedback }),
    });
    const body = (await response.json()) as PanelActionResponse;
    setPending(null);
    if (body.status === 'ok') {
      setVoted(true);
      onFeedback();
    }
  }

  return (
    <article className="lh-feed-row">
      <button
        type="button"
        aria-label={`Open Lighthouse review for ${row.kind}: ${row.excerpt}`}
        onClick={() => void openPanel()}
        style={excerptButtonStyle}
      >
        <span className="lh-feed-excerpt">{row.excerpt}</span>
      </button>
      <div className="lh-feed-meta">
        <Badge pAi={row.pAi} stage="STAGE_1" forceVisible />
        <span>{row.kind}</span>
        <span>{relativeAge(row.ageMs)}</span>
        {row.permalink ? (
          <button
            type="button"
            aria-label={`Open Reddit permalink for ${row.kind}: ${row.excerpt}`}
            onClick={() => navigateTo(`https://www.reddit.com${row.permalink}`)}
            style={linkStyle}
          >
            Permalink
          </button>
        ) : null}
      </div>
      {!voted ? (
        <div className="lh-inline-feedback">
          {(['YES', 'NO', 'UNSURE'] as const).map((feedback) => (
            <button
              type="button"
              key={feedback}
              aria-label={`${feedbackLabel(feedback)}: mark ${row.contentId} as ${feedbackDescription(feedback)}`}
              disabled={pending !== null}
              onClick={() => void sendFeedback(feedback)}
              style={smallButtonStyle}
            >
              {pending === feedback ? 'Saving...' : feedbackLabel(feedback)}
            </button>
          ))}
        </div>
      ) : (
        <p role="status" style={{ ...typography.compact, color: colors.muted }}>
          Feedback recorded
        </p>
      )}
    </article>
  );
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

function relativeAge(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

const sectionStyle = {
  background: colors.surface,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.md,
  padding: `${spacing.md}px ${spacing.lg}px`,
};

const excerptButtonStyle = {
  ...typography.standard,
  color: colors.ink,
  minWidth: 0,
  textAlign: 'left' as const,
  width: '100%',
};

const smallButtonStyle = {
  ...typography.compact,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.pill,
  color: colors.ink,
  minHeight: 44,
  minWidth: 72,
  padding: `${spacing.sm}px ${spacing.md}px`,
};

const linkStyle = {
  ...typography.compact,
  color: colors.muted,
  minHeight: 44,
  padding: `${spacing.sm}px ${spacing.xs}px`,
  textDecoration: 'underline',
};
