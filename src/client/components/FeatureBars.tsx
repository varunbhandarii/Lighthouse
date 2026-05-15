import { useState } from 'react';
import type { FeatureScoreView } from '../../shared/api';
import { colors, radii, spacing, typography } from '../theme';

export interface FeatureBarsProps {
  features: FeatureScoreView[] | undefined;
  color: string;
}

export function FeatureBars({ features, color }: FeatureBarsProps) {
  const [expanded, setExpanded] = useState(false);

  if (!features || features.length === 0) {
    return (
      <p style={{ ...typography.standard, color: colors.muted }}>
        Signal details are unavailable for this older cached score.
      </p>
    );
  }

  const visible = expanded ? features : features.slice(0, 3);

  return (
    <div className="flex min-w-0 flex-col" style={{ gap: spacing.sm }}>
      {visible.map((feature) => (
        <FeatureBar key={feature.id} feature={feature} color={color} />
      ))}
      {features.length > 3 ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          style={{
            ...typography.compact,
            alignSelf: 'flex-start',
            color: colors.muted,
            minHeight: 32,
            textDecoration: 'underline',
          }}
        >
          {expanded ? 'Show top 3' : `Show all ${features.length}`}
        </button>
      ) : null}
    </div>
  );
}

function FeatureBar({ feature, color }: { feature: FeatureScoreView; color: string }) {
  const width = `${Math.max(2, Math.min(100, feature.score * 100))}%`;

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-baseline justify-between" style={{ gap: spacing.md }}>
        <span style={{ ...typography.standard, color: colors.ink, minWidth: 0 }}>
          <span className="lh-feature-label-full">{feature.label}</span>
          <span className="lh-feature-label-short">{shortFeatureLabel(feature.id)}</span>
        </span>
        <span style={{ ...typography.compact, color: colors.muted }}>
          {feature.score.toFixed(2)}
        </span>
      </div>
      <div
        aria-label={`${feature.label}: score ${feature.score.toFixed(2)}, weight ${feature.weight.toFixed(2)}, contribution ${feature.contribution.toFixed(3)}`}
        aria-valuemax={1}
        aria-valuemin={0}
        aria-valuenow={Number(feature.score.toFixed(2))}
        role="meter"
        style={{
          background: colors.surfaceSubtle,
          borderRadius: radii.pill,
          height: 8,
          marginTop: spacing.xs,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            background: color,
            borderRadius: radii.pill,
            height: '100%',
            width,
          }}
        />
      </div>
      <p style={{ ...typography.compact, color: colors.muted, marginTop: spacing.xs }}>
        weight {feature.weight.toFixed(2)} | contribution {feature.contribution.toFixed(3)}
      </p>
    </div>
  );
}

function shortFeatureLabel(id: string): string {
  const labels: Record<string, string> = {
    banal_phrase_density: 'Banal phrases',
    conclusion_marker_presence: 'Conclusion cues',
    em_dash_density: 'Em dashes',
    hedging_adverbs: 'Hedging',
    lack_of_personal_markers: 'Personal markers',
    list_formatting_ratio: 'List ratio',
    paragraph_parallelism: 'Parallelism',
    sentence_length_variance: 'Sentence variance',
    smart_quote_ratio: 'Smart quotes',
    spelling_error_rate: 'Spelling rate',
    vocabulary_banality: 'Plain vocab',
  };

  return labels[id] ?? id.replaceAll('_', ' ');
}
