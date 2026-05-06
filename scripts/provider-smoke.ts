import {
  LLMProviderError,
  providers,
  select,
  type ProviderId,
} from '../src/server/detection/stage2/providers';

const providerId = process.argv[2] ?? 'gemini';

const apiKeyEnvByProvider: Record<string, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  gemini: 'GEMINI_API_KEY',
  groq: 'GROQ_API_KEY',
  openai: 'OPENAI_API_KEY',
};

if (!isProviderId(providerId)) {
  console.error(
    `Unknown provider "${providerId}". Use one of: ${Object.keys(providers).join(', ')}.`,
  );
  process.exit(1);
}

const { primary: provider } = select(providerId);
const apiKeyEnv = apiKeyEnvByProvider[provider.id];
const apiKey = apiKeyEnv ? process.env[apiKeyEnv] : undefined;

if (!apiKey) {
  console.error(`Missing ${apiKeyEnv ?? 'provider API key'} for provider "${provider.id}".`);
  console.error(
    `Example: $env:${apiKeyEnv} = "..." ; npm.cmd run providers:smoke -- ${provider.id}`,
  );
  process.exit(1);
}

try {
  const response = await provider.call(
    {
      prompt:
        'Return a compact JSON object only, with keys verdict and confidence. Use verdict "ok" and confidence 0.5.',
      maxTokens: 80,
      temperature: 0,
      timeoutMs: 10_000,
    },
    apiKey,
  );

  console.log(
    JSON.stringify(
      {
        provider: provider.id,
        model: response.model,
        promptTokens: response.promptTokens,
        completionTokens: response.completionTokens,
        costUsd: response.costUsd,
        latencyMs: response.latencyMs,
        text: response.text,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (error instanceof LLMProviderError) {
    console.error(
      JSON.stringify(
        {
          provider: error.providerId,
          status: error.status,
          message: error.message,
          bodyExcerpt: error.bodyExcerpt,
        },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  throw error;
}

function isProviderId(value: string): value is ProviderId {
  return Object.hasOwn(providers, value);
}
