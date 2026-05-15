import { useState } from 'react';
import type { SystemHealthView } from '../../shared/api';
import { colors, confidenceColors, radii, spacing, typography } from '../theme';

export function SystemHealth({ health }: { health: SystemHealthView }) {
  const [showBreaker, setShowBreaker] = useState(false);
  const [showAudit, setShowAudit] = useState(false);
  const [now] = useState(() => Date.now());
  const auditEntries = showAudit ? health.auditTail : health.auditTail.slice(0, 5);

  return (
    <section className="lh-health-section" style={sectionStyle} aria-labelledby="lh-health-title">
      <div className="lh-health-grid">
        <h2 id="lh-health-title" style={{ ...typography.heading, color: colors.ink }}>
          System health
        </h2>
        <p className="lh-health-primary">
          <button
            type="button"
            aria-expanded={showBreaker}
            onClick={() => setShowBreaker((value) => !value)}
            style={linkStyle}
          >
            Provider
          </button>
          : <code>{health.provider}</code> | Status:{' '}
          <span style={{ color: statusColor(health.providerStatus) }}>{health.providerStatus}</span>
          {showBreaker ? (
            <span className="lh-health-tooltip"> Breaker {health.breakerState}</span>
          ) : null}
        </p>
        <div className="lh-health-secondary">
          <span>
            Last call:{' '}
            {health.lastCallAgeMs === undefined
              ? 'not recorded'
              : relativeAge(health.lastCallAgeMs)}
          </span>
          <span>
            P95 latency 24h:{' '}
            {health.p95LatencyMs === undefined
              ? 'not enough samples'
              : `${(health.p95LatencyMs / 1000).toFixed(1)}s`}
          </span>
          <span>
            Calibration: {health.calibrationVersion} ({health.calibrationEvents} events
            {health.recommendedThreshold
              ? `, recommended ${health.recommendedThreshold.toFixed(2)}`
              : ''}
            ).
          </span>
          <span>
            Last nightly:{' '}
            {health.lastNightlyAt
              ? `${utcTime(health.lastNightlyAt)}, ${relativeAge(now - health.lastNightlyAt)}`
              : 'not run yet'}
          </span>
          <span>
            Next:{' '}
            {health.nextNightlyAt
              ? `in ${relativeAge(health.nextNightlyAt - now, true)}`
              : 'scheduled'}
          </span>
          <span>App: {health.appVersion}</span>
        </div>
        <div style={activityStyle}>
          <button
            type="button"
            aria-expanded={showAudit}
            onClick={() => setShowAudit((value) => !value)}
            style={linkStyle}
          >
            Recent activity
          </button>
          {auditEntries.length === 0 ? (
            <p style={{ marginTop: 4 }}>No audit entries yet.</p>
          ) : (
            <ul style={activityListStyle}>
              {auditEntries.map((entry, index) => (
                <li key={`${entry.ts}:${entry.type}:${entry.contentId ?? index}`}>
                  {utcDateTime(entry.ts)} {entry.actor ?? 'system'} {humanAuditType(entry.type)}
                  {entry.contentId ? ` ${entry.contentId}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function statusColor(status: SystemHealthView['providerStatus']): string {
  if (status === 'Breaker open') {
    return confidenceColors.red_85_plus;
  }
  if (status === 'Half-open') {
    return confidenceColors.orange_65_85;
  }
  return colors.successText;
}

function relativeAge(ms: number, future = false): string {
  const minutes = Math.max(0, Math.round(Math.abs(ms) / 60_000));
  if (minutes < 60) {
    return `${minutes}m${future ? '' : ' ago'}`;
  }
  const hours = Math.round(minutes / 60);
  return hours < 48
    ? `${hours}h${future ? '' : ' ago'}`
    : `${Math.round(hours / 24)}d${future ? '' : ' ago'}`;
}

function utcTime(ts: number): string {
  return new Date(ts).toISOString().slice(11, 16) + ' UTC';
}

function utcDateTime(ts: number): string {
  return new Date(ts).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

function humanAuditType(type: string): string {
  return type
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

const sectionStyle = {
  background: colors.surface,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.md,
  padding: `${spacing.md}px ${spacing.lg}px`,
};

const linkStyle = {
  ...typography.compact,
  color: colors.ink,
  minHeight: 44,
  textDecoration: 'underline',
};

const activityStyle = {
  gridColumn: '1 / -1',
};

const activityListStyle = {
  ...typography.compact,
  color: colors.muted,
  margin: '6px 0 0',
  paddingLeft: 18,
};
