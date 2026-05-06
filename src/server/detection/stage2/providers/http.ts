import { LLMProviderError } from './errors';

export type FetchLike = typeof fetch;

export async function postJson(
  providerId: string,
  url: string,
  init: Omit<RequestInit, 'body' | 'method' | 'signal'> & { body: unknown },
  timeoutMs: number,
  fetchImpl: FetchLike = fetch,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      ...init,
      method: 'POST',
      body: JSON.stringify(init.body),
      signal: controller.signal,
    });
    const bodyText = await response.text();

    if (!response.ok) {
      throw new LLMProviderError(providerId, `Provider returned HTTP ${response.status}`, {
        status: response.status,
        bodyExcerpt: bodyText.slice(0, 500),
      });
    }

    return bodyText.length > 0 ? (JSON.parse(bodyText) as unknown) : {};
  } catch (error) {
    if (error instanceof LLMProviderError) {
      throw error;
    }

    throw new LLMProviderError(providerId, 'Provider request failed', {
      cause: error,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export function readNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
