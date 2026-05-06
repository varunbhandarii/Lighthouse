import { keys } from './keys';

export type VerdictStage = 'STAGE_1' | 'STAGE_1_2' | 'SKIPPED_TOO_SHORT' | 'SKIPPED_MOD_AUTHOR';

export interface VerdictRecord {
  contentId: string;
  authorId: string;
  pAi: number;
  stage: VerdictStage;
  scoreStage1: number;
  scoreStage2?: number;
  evidence: string[];
  weightsVersion: string;
  promptVersion?: string;
  ts: number;
}

interface RedisVerdictStore {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export const VERDICT_TTL_SECONDS = 90 * 24 * 60 * 60;

export async function getVerdict(
  redis: Pick<RedisVerdictStore, 'get'>,
  contentId: string,
): Promise<VerdictRecord | null> {
  const raw = await redis.get(keys.verdict(contentId));
  return raw ? (JSON.parse(raw) as VerdictRecord) : null;
}

export async function putVerdict(
  redis: Pick<RedisVerdictStore, 'set' | 'expire'>,
  verdict: VerdictRecord,
): Promise<void> {
  const key = keys.verdict(verdict.contentId);
  await redis.set(key, JSON.stringify(verdict));
  await redis.expire(key, VERDICT_TTL_SECONDS);
}
