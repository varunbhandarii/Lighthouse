import { STAGE1_FEATURES } from './features';
import type { FeatureContext, FeatureOutput } from './features/types';

export interface Stage1Verdict {
  pAi: number;
  features: Record<string, FeatureOutput>;
  weightsVersion: string;
}

export interface Stage1Weights {
  version: string;
  trainedAt: string;
  bias: number;
  weights: Record<string, number>;
  featureOrder: string[];
  metrics?: {
    trainAccuracy: number;
    trainLogLoss: number;
  };
}

export function combine(
  outputs: Record<string, FeatureOutput>,
  weights: Record<string, number>,
  bias: number,
  weightsVersion: string,
): Stage1Verdict {
  let z = bias;

  for (const [id, weight] of Object.entries(weights)) {
    const output = outputs[id];
    if (!output) {
      continue;
    }

    z += weight * output.score;
  }

  return {
    pAi: sigmoid(z),
    features: outputs,
    weightsVersion,
  };
}

export function extractFeatures(text: string, ctx?: FeatureContext): Record<string, FeatureOutput> {
  return Object.fromEntries(
    STAGE1_FEATURES.map((feature) => [feature.id, feature.extract(text, ctx)]),
  );
}

export function scoreText(
  text: string,
  weights: Stage1Weights,
  ctx?: FeatureContext,
): Stage1Verdict {
  return combine(extractFeatures(text, ctx), weights.weights, weights.bias, weights.version);
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}
