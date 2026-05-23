import type { DailyFlagCountView } from '../../shared/api';
import { colors, confidenceColors, radii, spacing, typography } from '../theme';

export function TimeSeriesChart({
  rows,
  threshold,
  rangeDays,
}: {
  rows: DailyFlagCountView[];
  threshold: number;
  rangeDays?: number;
}) {
  const max = Math.max(1, ...rows.map((row) => row.confirmedAi + row.awaitingFeedback));
  const lineY = Math.max(8, Math.min(92, 100 - threshold * 100));
  const totalFlags = rows.reduce((sum, row) => sum + row.confirmedAi + row.awaitingFeedback, 0);
  const confirmedFlags = rows.reduce((sum, row) => sum + row.confirmedAi, 0);
  const awaitingFlags = rows.reduce((sum, row) => sum + row.awaitingFeedback, 0);
  const windowDays = rangeDays ?? rows.length;
  const chartDescription = `Daily flag counts over the last ${windowDays} days: ${totalFlags} total, ${confirmedFlags} confirmed AI, ${awaitingFlags} awaiting feedback. Current threshold ${threshold.toFixed(2)}.`;

  return (
    <section className="lh-chart-section" style={sectionStyle} aria-labelledby="lh-chart-title">
      <div className="lh-section-heading">
        <div>
          <h2 id="lh-chart-title" style={{ ...typography.heading, color: colors.ink }}>
            Daily flags
          </h2>
          <p style={{ ...typography.compact, color: colors.muted }}>Last {windowDays} days</p>
        </div>
        <p style={{ ...typography.compact, color: colors.muted }}>
          Current threshold {threshold.toFixed(2)}
        </p>
      </div>
      <p id="lh-chart-description" className="lh-sr-only">
        {chartDescription}
      </p>
      <div
        aria-describedby="lh-chart-description"
        aria-label={`Daily flag counts over the last ${windowDays} days`}
        className="lh-chart"
        role="img"
        tabIndex={0}
      >
        <div
          className="lh-chart-threshold"
          style={{
            top: `${lineY}%`,
          }}
        >
          <span>threshold</span>
        </div>
        {rows.map((row) => {
          const total = row.confirmedAi + row.awaitingFeedback;
          const confirmedHeight = (row.confirmedAi / max) * 100;
          const awaitingHeight = (row.awaitingFeedback / max) * 100;
          return (
            <div className="lh-chart-column" key={row.date} title={`${row.date}: ${total} flags`}>
              <div className="lh-chart-bar">
                <span
                  style={{
                    height: `${awaitingHeight}%`,
                    background: confidenceColors.orange_65_85,
                  }}
                />
                <span
                  style={{
                    height: `${confirmedHeight}%`,
                    background: confidenceColors.red_85_plus,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="lh-chart-axis" aria-hidden="true">
        {rows.map((row, index) => (
          <span
            key={row.date}
            className={index % 5 === 0 || index === rows.length - 1 ? 'is-major' : undefined}
          >
            {formatDay(row.date)}
          </span>
        ))}
      </div>
      <div className="lh-chart-legend" style={{ ...typography.compact, color: colors.muted }}>
        <span>
          <i style={{ background: confidenceColors.red_85_plus }} /> confirmed AI
        </span>
        <span>
          <i style={{ background: confidenceColors.orange_65_85 }} /> awaiting feedback
        </span>
      </div>
    </section>
  );
}

function formatDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  return String(parsed.getUTCDate());
}

const sectionStyle = {
  background: colors.surface,
  border: `1px solid ${colors.line}`,
  borderRadius: radii.md,
  padding: `${spacing.md}px ${spacing.lg}px`,
};
