import { redis, settings } from '@devvit/web/server';
import { keys } from '../storage/keys';

const POST_COUNT_KEY = keys.smokePostCount();
const GEMINI_CANARY_MODEL = 'gemini-2.5-flash';
const GEMINI_CANARY_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_CANARY_MODEL}:generateContent`;

export async function handlePostSubmit(input: unknown): Promise<void> {
  const post = readRecord(input, 'post');
  const author = readRecord(input, 'author');

  console.log(
    '[Lighthouse] PostSubmit',
    JSON.stringify({
      id: readString(post, 'id'),
      author: readString(author, 'name'),
      title: readString(post, 'title')?.slice(0, 40),
    }),
  );

  await runPhase0PostSubmitSmoke();
}

async function runPhase0PostSubmitSmoke(): Promise<void> {
  try {
    const count = await redis.incrBy(POST_COUNT_KEY, 1);
    console.log('[Lighthouse] post count =', count);
  } catch (error) {
    console.error('[Lighthouse] Redis smoke failed:', formatError(error));
  }

  const testKey = await readTestKey();
  console.log('[Lighthouse] testKey present:', Boolean(testKey));

  if (!testKey) {
    console.log('[Lighthouse] gemini canary skipped: testKey missing');
    return;
  }

  await runGeminiCanary(testKey);
}

async function readTestKey(): Promise<string | undefined> {
  try {
    const value = await settings.get<string>('testKey');
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
  } catch (error) {
    console.error('[Lighthouse] Settings smoke failed:', formatError(error));
    return undefined;
  }
}

async function runGeminiCanary(apiKey: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_500);

  try {
    const response = await fetch(GEMINI_CANARY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Reply with "ok".' }] }],
        generationConfig: { maxOutputTokens: 5 },
      }),
      signal: controller.signal,
    });

    console.log('[Lighthouse] gemini canary status =', response.status);
  } catch (error) {
    console.error('[Lighthouse] Gemini canary failed:', formatError(error));
  } finally {
    clearTimeout(timeout);
  }
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readRecord(input: unknown, key: string): Record<string, unknown> | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const value = input[key];
  return isRecord(value) ? value : undefined;
}

function readString(input: unknown, key: string): string | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const value = input[key];
  return typeof value === 'string' ? value : undefined;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null;
}
