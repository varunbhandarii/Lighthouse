import { keys } from './keys';

export type AuditEntryType =
  | 'SETTINGS_CHANGED'
  | 'LLM_CONNECTION_TESTED'
  | 'FEEDBACK'
  | 'AUTO_MOD_NOTE'
  | 'MOD_NOTE_CREATED'
  | 'REMOVAL_APPLIED'
  | 'REMOVAL_UNDONE'
  | 'REASON_INSTALLED'
  | 'WEEKLY_DIGEST_SENT'
  | 'WEEKLY_DIGEST_SKIPPED'
  | 'RECOMMENDATION_DISMISSED'
  | 'CALIBRATION_APPLIED'
  | 'CALIBRATION_AUTO_APPLIED'
  | 'CALIBRATION_UNDONE'
  | 'BUDGET_RAISED'
  | 'CIRCUIT_OPEN'
  | 'CIRCUIT_CLOSED';

export interface AuditEntry {
  type: AuditEntryType;
  ts: number;
  actor?: string;
  contentId?: string;
  meta?: Record<string, unknown>;
}

const AUDIT_MAX = 10_000;

interface AuditRedis {
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zCard(key: string): Promise<number>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options?: { by: 'rank' | 'score'; reverse?: boolean },
  ): Promise<Array<{ member: string; score: number }>>;
}

export async function appendAudit(
  redis: Pick<AuditRedis, 'zAdd' | 'zCard' | 'zRemRangeByRank'>,
  sub: string,
  entry: AuditEntry,
): Promise<void> {
  const key = keys.audit(sub);
  const normalized = normalizeAuditEntry(entry);
  await redis.zAdd(key, {
    score: normalized.ts,
    member: JSON.stringify({
      ...normalized,
      nonce: `${normalized.ts}:${Math.random().toString(36).slice(2)}`,
    }),
  });

  const count = await redis.zCard(key);
  if (count > AUDIT_MAX) {
    await redis.zRemRangeByRank(key, 0, count - AUDIT_MAX - 1);
  }
}

export async function tailAudit(
  redis: Pick<AuditRedis, 'zRange'>,
  sub: string,
  n: number,
): Promise<AuditEntry[]> {
  const limit = Math.max(0, Math.min(AUDIT_MAX, Math.floor(n)));
  if (limit === 0) {
    return [];
  }

  const raw = await redis.zRange(keys.audit(sub), 0, limit - 1, {
    by: 'rank',
    reverse: true,
  });
  return raw
    .map((row) => parseAuditEntry(row.member))
    .filter((entry): entry is AuditEntry => entry !== null);
}

function normalizeAuditEntry(entry: AuditEntry): AuditEntry {
  return {
    ...entry,
    ts: Number.isFinite(entry.ts) ? entry.ts : Date.now(),
  };
}

function parseAuditEntry(input: string): AuditEntry | null {
  try {
    const parsed = JSON.parse(input) as Partial<AuditEntry>;
    if (typeof parsed.type !== 'string' || typeof parsed.ts !== 'number') {
      return null;
    }

    return {
      type: parsed.type as AuditEntryType,
      ts: parsed.ts,
      actor: typeof parsed.actor === 'string' ? parsed.actor : undefined,
      contentId: typeof parsed.contentId === 'string' ? parsed.contentId : undefined,
      meta: isRecord(parsed.meta) ? parsed.meta : undefined,
    };
  } catch {
    return null;
  }
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}
