import { useId } from 'react';
import type { DailyFlagCountView } from '../../shared/api';
import { bandFor, labelForScore } from './verdictTheme';

export function LhMark({ size = 30 }: { size?: number }) {
  const id = useId();
  return (
    <svg
      aria-hidden="true"
      className="lh-mark"
      focusable="false"
      height={size}
      viewBox="0 0 42 42"
      width={size}
    >
      <defs>
        <linearGradient id={`${id}-beam`} x1="7" x2="35" y1="32" y2="9">
          <stop offset="0" stopColor="var(--beam)" />
          <stop offset="1" stopColor="var(--sev-mid)" />
        </linearGradient>
      </defs>
      <rect height="42" rx="12" width="42" />
      <path d="M13 32V10h7v22h-7Zm12 0V10h5v22h-5Z" fill={`url(#${id}-beam)`} />
      <path d="M8 33h26" />
      <path d="M30 11l5-3" />
    </svg>
  );
}

export function VerdictChip({
  value,
  label,
  compact = false,
}: {
  value: number;
  label?: string;
  compact?: boolean;
}) {
  const percent = Math.round(value * 100);
  const band = bandFor(value);
  return (
    <span className={`verdict-chip verdict-${band}${compact ? ' is-compact' : ''}`}>
      <span className="chip-icon" aria-hidden="true">
        L
      </span>
      <span>{label ?? labelForScore(value)}</span>
      <strong>{percent}%</strong>
    </span>
  );
}

export function BeamGauge({ value, size = 152 }: { value: number; size?: number }) {
  const id = useId();
  const safeValue = clamp(value, 0, 1);
  const radius = 56;
  const circumference = Math.PI * radius;
  const dash = circumference * safeValue;
  const percent = Math.round(safeValue * 100);

  return (
    <div className="beam-gauge" style={{ width: size }}>
      <svg aria-labelledby={`${id}-title`} height={size * 0.66} viewBox="0 0 160 106" width={size}>
        <title id={`${id}-title`}>AI likelihood {percent}%</title>
        <path className="beam-track" d="M24 86a56 56 0 0 1 112 0" pathLength={circumference} />
        <path
          className={`beam-fill verdict-stroke-${bandFor(value)}`}
          d="M24 86a56 56 0 0 1 112 0"
          pathLength={circumference}
          strokeDasharray={`${dash} ${circumference}`}
        />
      </svg>
      <div className="beam-value">
        <strong>{percent}%</strong>
        <span>AI likelihood</span>
      </div>
    </div>
  );
}

export function SignalBar({
  label,
  score,
  weight,
  contribution,
}: {
  label: string;
  score: number;
  weight: number;
  contribution: number;
}) {
  const safeScore = clamp(score, 0, 1);
  return (
    <div className="signal-bar">
      <div className="signal-top">
        <span>{label}</span>
        <strong>{safeScore.toFixed(2)}</strong>
      </div>
      <div
        className="signal-track"
        role="meter"
        aria-label={`${label}: score ${safeScore.toFixed(2)}, weight ${weight.toFixed(
          2,
        )}, contribution ${contribution.toFixed(3)}`}
        aria-valuemax={1}
        aria-valuemin={0}
        aria-valuenow={Number(safeScore.toFixed(2))}
      >
        <span style={{ width: `${Math.round(safeScore * 100)}%` }} />
      </div>
      <p>
        weight {weight.toFixed(2)} | contribution {contribution.toFixed(3)}
      </p>
    </div>
  );
}

export function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <span className="sparkline" aria-hidden="true">
      {values.slice(-8).map((value, index) => (
        <i key={`${index}-${value}`} style={{ height: `${Math.max(12, (value / max) * 100)}%` }} />
      ))}
    </span>
  );
}

export function FlagsChart({
  rows,
  threshold,
}: {
  rows: DailyFlagCountView[];
  threshold: number;
}) {
  const id = useId();
  const max = Math.max(1, ...rows.map((row) => row.confirmedAi + row.awaitingFeedback));
  const totalFlags = rows.reduce((sum, row) => sum + row.confirmedAi + row.awaitingFeedback, 0);
  const confirmedFlags = rows.reduce((sum, row) => sum + row.confirmedAi, 0);
  const awaitingFlags = rows.reduce((sum, row) => sum + row.awaitingFeedback, 0);
  return (
    <div
      className="flags-chart"
      role="img"
      tabIndex={0}
      aria-describedby={`${id}-description`}
      aria-label={`Daily flags at threshold ${threshold}`}
    >
      <p id={`${id}-description`} className="lh-sr-only">
        Daily flag counts: {totalFlags} total, {confirmedFlags} confirmed AI, {awaitingFlags}{' '}
        awaiting feedback.
      </p>
      <div className="chart-threshold" style={{ bottom: `${clamp(threshold, 0, 1) * 100}%` }}>
        <span>threshold</span>
      </div>
      <div className="chart-bars">
        {rows.map((row) => {
          const total = row.confirmedAi + row.awaitingFeedback;
          const confirmedHeight = total ? (row.confirmedAi / max) * 100 : 0;
          const waitingHeight = total ? (row.awaitingFeedback / max) * 100 : 0;
          return (
            <span key={row.date} className="chart-column" title={row.date}>
              <i
                className="bar-confirmed"
                style={{ height: `${Math.max(0, confirmedHeight)}%` }}
              />
              <i className="bar-waiting" style={{ height: `${Math.max(0, waitingHeight)}%` }} />
            </span>
          );
        })}
      </div>
      <div className="chart-axis" aria-hidden="true">
        {rows.map((row, index) => (
          <span key={row.date} className={isAxisLabel(index, rows.length) ? 'is-major' : ''}>
            {isAxisLabel(index, rows.length) ? dayLabel(row.date) : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

function isAxisLabel(index: number, count: number): boolean {
  if (count <= 10) {
    return true;
  }
  return index === 0 || index === count - 1 || index % Math.ceil(count / 6) === 0;
}

function dayLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? date.slice(5) : String(parsed.getUTCDate());
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
