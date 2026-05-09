import { callWithBackoff, isRateLimitError } from './backoff';
import { callWithBreaker } from './breaker';
import type { BackoffOptions } from './backoff';
import type { BreakerOptions } from './breaker';
import type { LLMProvider, LLMRequest, LLMResponse } from './providers';

interface FailoverRedis {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export interface ProviderCredential {
  provider: LLMProvider;
  apiKey: string;
}

export interface FailoverResult {
  response?: LLMResponse;
  providerId?: string;
  degraded: boolean;
  errors: Array<{ providerId: string; message: string }>;
}

export interface FailoverOptions extends BreakerOptions {
  backoff?: BackoffOptions;
}

export async function callWithFailover(
  redis: FailoverRedis,
  primary: ProviderCredential,
  fallback: ProviderCredential | undefined,
  req: LLMRequest,
  options: FailoverOptions = {},
): Promise<FailoverResult> {
  const errors: Array<{ providerId: string; message: string }> = [];
  const primaryResponse = await tryProvider(redis, primary, req, options, errors);
  if (primaryResponse) {
    return {
      response: primaryResponse,
      providerId: primary.provider.id,
      degraded: false,
      errors,
    };
  }

  if (fallback) {
    const fallbackResponse = await tryProvider(redis, fallback, req, options, errors);
    if (fallbackResponse) {
      return {
        response: fallbackResponse,
        providerId: fallback.provider.id,
        degraded: false,
        errors,
      };
    }
  }

  return {
    degraded: true,
    errors,
  };
}

async function tryProvider(
  redis: FailoverRedis,
  credential: ProviderCredential,
  req: LLMRequest,
  options: FailoverOptions,
  errors: Array<{ providerId: string; message: string }>,
): Promise<LLMResponse | undefined> {
  try {
    return await callWithBreaker(
      redis,
      credential.provider.id,
      () =>
        callWithBackoff(
          () => credential.provider.call(req, credential.apiKey),
          isRateLimitError,
          options.backoff,
        ),
      options,
    );
  } catch (error) {
    errors.push({
      providerId: credential.provider.id,
      message: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}
