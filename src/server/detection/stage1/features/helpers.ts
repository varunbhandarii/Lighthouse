import type { FeatureOutput } from './types';

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function output(raw: number, score: number, evidence?: string[]): FeatureOutput {
  return {
    raw,
    score: clamp01(score),
    ...(evidence && evidence.length > 0 ? { evidence } : {}),
  };
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function countMatches(text: string, pattern: RegExp): number {
  return Array.from(text.matchAll(pattern)).length;
}

export function uniqueFirst(values: string[], limit: number): string[] {
  return Array.from(new Set(values)).slice(0, limit);
}
