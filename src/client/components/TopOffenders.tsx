import { navigateTo } from '@devvit/web/client';
import { useEffect, useState } from 'react';
import type { DashboardActionResponse, OffenderView } from '../../shared/api';
import { colors, radii, spacing, typography } from '../theme';

export function TopOffenders({ offenders }: { offenders: OffenderView[] }) {
  const [compact, setCompact] = useState(() => window.innerWidth <= 480);
  const [expanded, setExpanded] = useState(() => window.innerWidth > 480);
  const [mobileIndex, setMobileIndex] = useState(0);
  const topOffenders = offenders.slice(0, 10);
  const mobileSafeIndex = Math.min(mobileIndex, Math.max(0, topOffenders.length - 1));
  const visible = compact
    ? topOffenders.slice(mobileSafeIndex, mobileSafeIndex + 1)
    : expanded
      ? topOffenders
      : topOffenders.slice(0, 3);

  useEffect(() => {
    const sync = () => {
      const isCompact = window.innerWidth <= 480;
      setCompact(isCompact);
      if (!isCompact) {
        setExpanded(true);
        setMobileIndex(0);
      }
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  return (
    <section
      className="lh-top-offenders-section"
      style={sectionStyle}
      aria-labelledby="lh-offenders-title"
    >
      <div className="lh-section-heading">
        <div>
          <h2 id="lh-offenders-title" style={{ ...typography.heading, color: colors.ink }}>
            Top offenders
          </h2>
          <p style={{ ...typography.compact, color: colors.muted }}>
            High-confidence flags, {topOffenders[0]?.windowDays ?? 30}d
          </p>
        </div>
        {compact && topOffenders.length > 1 ? (
          <div className="lh-mobile-pager" aria-label="Top offenders pager">
            <span>
              {mobileSafeIndex + 1}/{topOffenders.length}
            </span>
            <button
              type="button"
              aria-label="Show previous top offender"
              disabled={mobileSafeIndex === 0}
              onClick={() => setMobileIndex((index) => Math.max(0, index - 1))}
              style={pagerButtonStyle}
            >
              Prev
            </button>
            <button
              type="button"
              aria-label="Show next top offender"
              disabled={mobileSafeIndex >= topOffenders.length - 1}
              onClick={() =>
                setMobileIndex((index) => Math.min(topOffenders.length - 1, index + 1))
              }
              style={pagerButtonStyle}
            >
              Next
            </button>
          </div>
        ) : offenders.length > 3 ? (
          <button
            type="button"
            className="lh-mobile-only"
            onClick={() => setExpanded((value) => !value)}
            style={linkButtonStyle}
          >
            {expanded ? 'Show fewer' : 'Show top 10'}
          </button>
        ) : null}
      </div>
      {offenders.length === 0 ? (
        <p style={{ ...typography.standard, color: colors.muted }}>
          No high-confidence repeat authors yet.
        </p>
      ) : (
        <div className="lh-offender-list">
          {visible.map((offender) => (
            <OffenderRow key={offender.authorId} offender={offender} />
          ))}
        </div>
      )}
    </section>
  );
}

function OffenderRow({ offender }: { offender: OffenderView }) {
  const [status, setStatus] = useState<string | null>(null);
  const shortName = truncateUsername(offender.username);

  async function addNote() {
    const response = await fetch('/api/lighthouse/dashboard/offenders/mod-note', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        authorName: offender.username,
        contentId: offender.lastContentId,
      }),
    });
    const body = (await response.json()) as DashboardActionResponse;
    setStatus(body.message);
  }

  return (
    <div className="lh-offender-row">
      <button
        type="button"
        aria-label={`Open profile for u/${offender.username}`}
        className="lh-offender-user"
        onClick={() => navigateTo(offender.profileUrl)}
        style={{ ...linkButtonStyle, color: colors.ink, paddingLeft: 0 }}
        title={`u/${offender.username}`}
      >
        <span className="lh-offender-user-full">u/{offender.username}</span>
        <span className="lh-offender-user-short">u/{shortName}</span>
      </button>
      <span className="lh-offender-count">
        {offender.count} in {offender.windowDays}d
      </span>
      <span className="lh-offender-age">{relativeTime(offender.lastFlagAt)}</span>
      <div className="lh-row-actions">
        <button
          type="button"
          aria-label={`View profile for u/${offender.username}`}
          onClick={() => navigateTo(offender.profileUrl)}
          style={smallButtonStyle}
        >
          View profile
        </button>
        <button
          type="button"
          aria-label={`Add mod note for u/${offender.username}`}
          onClick={() => void addNote()}
          style={smallButtonStyle}
        >
          Add mod note
        </button>
      </div>
      {status ? (
        <span className="lh-row-status" role="status">
          {status}
        </span>
      ) : null}
    </div>
  );
}

function truncateUsername(username: string): string {
  return username.length > 16 ? `${username.slice(0, 15)}...` : username;
}

function relativeTime(ts: number): string {
  if (!ts) {
    return 'unknown';
  }
  const minutes = Math.max(0, Math.round((Date.now() - ts) / 60_000));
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

const smallButtonStyle = {
  ...typography.compact,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.pill,
  color: colors.ink,
  minHeight: 44,
  minWidth: 104,
  padding: `${spacing.sm}px ${spacing.md}px`,
};

const pagerButtonStyle = {
  ...typography.compact,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.pill,
  color: colors.ink,
  minHeight: 44,
  minWidth: 56,
  padding: `${spacing.xs}px ${spacing.sm}px`,
};

const linkButtonStyle = {
  ...typography.compact,
  color: colors.muted,
  minHeight: 44,
  padding: `${spacing.sm}px 0`,
  textDecoration: 'underline',
};
