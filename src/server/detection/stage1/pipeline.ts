import { scoreText } from './combiner';
import type { FeatureContext } from './features';
import { loadStage1Weights } from './weights';
import type { Stage1Verdict } from './combiner';

const MAX_SCORE_CHARS = 8_000;

interface PipelineRedis {
  get(key: string): Promise<string | null | undefined>;
}

export interface Stage1PipelineContext extends FeatureContext {
  redis?: PipelineRedis;
  subredditName?: string;
}

export async function score(text: string, ctx: Stage1PipelineContext = {}): Promise<Stage1Verdict> {
  const weights = await loadStage1Weights(ctx.redis, ctx.subredditName);
  return scoreText(text.slice(0, MAX_SCORE_CHARS), weights, ctx);
}

export function extractEvidence(verdict: Stage1Verdict, limit = 8): string[] {
  const directEvidence = Object.entries(verdict.features).flatMap(([id, output]) =>
    (output.evidence ?? []).map((evidence) => `${id}: ${evidence}`),
  );

  if (directEvidence.length > 0) {
    return directEvidence.slice(0, limit);
  }

  return Object.entries(verdict.features)
    .sort(([, left], [, right]) => right.score - left.score)
    .slice(0, Math.min(limit, 4))
    .map(([id, output]) => `${id}: score=${output.score.toFixed(3)} raw=${output.raw.toFixed(3)}`);
}
