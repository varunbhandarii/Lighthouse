import { anthropic } from './anthropic';
import { gemini } from './gemini';
import { groq } from './groq';
import { openai } from './openai';
import type { LLMProvider } from './types';

export const providers = {
  gemini,
  groq,
  openai,
  anthropic,
} as const satisfies Record<string, LLMProvider>;

export type ProviderId = keyof typeof providers;

export function select(
  primary: ProviderId,
  fallback: ProviderId = 'groq',
): { primary: LLMProvider; fallback: LLMProvider } {
  return {
    primary: providers[primary],
    fallback: providers[fallback],
  };
}
