import type { HeadlineCardView } from '../../shared/api';
import { colors, confidenceColors, radii, spacing, typography } from '../theme';

export function HeadlineCards({ cards }: { cards: HeadlineCardView[] }) {
  return (
    <section className="lh-headline-grid" aria-label="Dashboard summary">
      {cards.map((card) => (
        <article
          key={card.id}
          className="lh-headline-card"
          style={{
            background: colors.surface,
            border: `1px solid ${colors.line}`,
            borderRadius: radii.md,
            minWidth: 0,
            padding: `${spacing.md}px ${spacing.lg}px`,
          }}
        >
          <p className="lh-headline-label" style={{ ...typography.compact, color: colors.muted }}>
            {card.label}
          </p>
          <p className="lh-headline-value">{formatValue(card)}</p>
          <Delta
            current={card.value}
            previous={card.prevValue}
            comparisonLabel={card.comparisonLabel}
          />
        </article>
      ))}
    </section>
  );
}

function Delta({
  current,
  previous,
  comparisonLabel = 'previous window',
}: {
  current: number;
  previous: number;
  comparisonLabel?: string | undefined;
}) {
  if (previous === 0 && current === 0) {
    return null;
  }

  const delta = previous === 0 ? (current > 0 ? 1 : 0) : (current - previous) / previous;
  const tone =
    delta > 0 ? confidenceColors.orange_65_85 : delta < 0 ? colors.successText : colors.muted;
  const arrow = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const label =
    previous === 0
      ? current > 0
        ? `new vs ${comparisonLabel}`
        : 'no change'
      : `${delta > 0 ? '+' : ''}${Math.round(delta * 100)}% vs ${comparisonLabel}`;

  return (
    <p
      aria-label={label}
      className="lh-headline-delta"
      style={{
        ...typography.compact,
        color: tone,
        marginTop: 2,
      }}
    >
      <span aria-hidden="true">{arrow === 'up' ? '+' : arrow === 'down' ? '-' : '-'}</span> {label}
    </p>
  );
}

function formatValue(card: HeadlineCardView): string {
  if (card.format === 'currency') {
    return `$${card.value.toFixed(2)}`;
  }

  return Math.round(card.value).toLocaleString();
}
