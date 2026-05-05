import weightsJson from './weights.json';
import { keys } from '../../storage/keys';
import type { Stage1Weights } from './combiner';

interface RedisSet {
  set(key: string, value: string): Promise<unknown>;
}

interface RedisGet {
  get(key: string): Promise<string | null | undefined>;
}

export const DEFAULT_STAGE1_WEIGHTS = weightsJson as Stage1Weights;

export async function bootstrapStage1Weights(
  redis: RedisSet,
  subredditName: string,
  weights: Stage1Weights = DEFAULT_STAGE1_WEIGHTS,
): Promise<void> {
  await redis.set(keys.cfgWeights(subredditName), JSON.stringify(weights));
}

export async function loadStage1Weights(
  redis?: RedisGet,
  subredditName?: string,
): Promise<Stage1Weights> {
  if (!redis || !subredditName) {
    return DEFAULT_STAGE1_WEIGHTS;
  }

  const raw = await redis.get(keys.cfgWeights(subredditName));
  if (!raw) {
    return DEFAULT_STAGE1_WEIGHTS;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    return isStage1Weights(parsed) ? parsed : DEFAULT_STAGE1_WEIGHTS;
  } catch {
    return DEFAULT_STAGE1_WEIGHTS;
  }
}

function isStage1Weights(value: unknown): value is Stage1Weights {
  return (
    isRecord(value) &&
    typeof value.version === 'string' &&
    typeof value.trainedAt === 'string' &&
    typeof value.bias === 'number' &&
    value.weights !== null &&
    typeof value.weights === 'object' &&
    Array.isArray(value.featureOrder)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
