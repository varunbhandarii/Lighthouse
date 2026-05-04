import weightsJson from './weights.json';
import { keys } from '../../storage/keys';
import type { Stage1Weights } from './combiner';

interface RedisSet {
  set(key: string, value: string): Promise<unknown>;
}

export const DEFAULT_STAGE1_WEIGHTS = weightsJson as Stage1Weights;

export async function bootstrapStage1Weights(
  redis: RedisSet,
  subredditName: string,
  weights: Stage1Weights = DEFAULT_STAGE1_WEIGHTS,
): Promise<void> {
  await redis.set(keys.cfgWeights(subredditName), JSON.stringify(weights));
}
