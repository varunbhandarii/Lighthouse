export class LLMProviderError extends Error {
  readonly providerId: string;
  readonly status?: number;
  readonly bodyExcerpt?: string;

  constructor(
    providerId: string,
    message: string,
    options: {
      status?: number;
      bodyExcerpt?: string;
      cause?: unknown;
    } = {},
  ) {
    super(message);
    this.name = 'LLMProviderError';
    this.providerId = providerId;
    this.status = options.status;
    this.bodyExcerpt = options.bodyExcerpt;
    this.cause = options.cause;
  }
}
