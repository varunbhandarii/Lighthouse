import { LLMProviderError } from './providers';

export const RATE_LIMIT_BACKOFF_DELAYS_MS = [250, 500, 1_000] as const;

export interface BackoffOptions {
  delaysMs?: readonly number[];
  sleep?: (delayMs: number) => Promise<void>;
}

export async function callWithBackoff<T>(
  fn: () => Promise<T>,
  retryable: (error: unknown) => boolean,
  options: BackoffOptions = {},
): Promise<T> {
  const delaysMs = options.delaysMs ?? RATE_LIMIT_BACKOFF_DELAYS_MS;
  const sleep = options.sleep ?? sleepMs;

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      const delay = delaysMs[attempt];
      if (delay === undefined || !retryable(error)) {
        throw error;
      }

      await sleep(delay);
    }
  }
}

export function isRateLimitError(error: unknown): boolean {
  return error instanceof LLMProviderError && error.status === 429;
}

function sleepMs(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}
