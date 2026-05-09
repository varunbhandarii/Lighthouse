import { DEFAULT_DETECTION_SETTINGS } from '../../../settings/defaults';
import { NORMALIZE_MAX_CHARS } from '../cache/normalize';
import { assertNoOutboundPii, redact } from '../redact';

export const PROMPT_VERSION = 'stage2_v1';

const SCHEMA = `{
  "p_ai": number,
  "verdict_label": "HUMAN" | "LIKELY_HUMAN" | "UNCERTAIN" | "LIKELY_AI" | "AI",
  "evidence": string[]
}`;

export const SYSTEM_PROMPT = `You are a forensic linguist evaluating whether a Reddit post or comment was written by a Large Language Model. Reply with strict JSON only.

Decision standard:
- Estimate p_ai from 0 to 1 using lexical patterns, structural symmetry, sentence rhythm, hedging, over-neat transitions, missing lived detail, and generic advice patterns.
- Treat abrupt truncation, polished fragments that end mid-clause, and completion-like artifacts as AI evidence when the surrounding language is generic or neatly expository.
- For relationship advice, do not over-credit first-person pain. AI often simulates conflict using therapy-coded abstractions such as boundaries, sanctuary, insecurity, communication, and validation.
- For historical answers, formal register is normal, but AI evidence includes compressed textbook cadence, tidy causal framing, grand abstractions, and phrases that sound generated rather than sourced.
- The input may be in any language or script. Evaluate language-agnostic signals without treating non-English text as suspicious by itself.
- Evidence phrases must be copied verbatim from the input content. Do not paraphrase evidence.
- Evidence must be short fragments, not full sentences or full questions. Prefer 3 to 12 words and stay under 120 characters per item.
- Do not penalize ESL writing, neurodivergent style, autistic literalness, formal academic register, careful grammar, or topic expertise.
- If the content is too short or lacks signal, return p_ai=0.5, verdict_label="UNCERTAIN", and evidence=[].
- Do not classify a short polished fragment as HUMAN merely because it is short. If it ends abruptly or reads like a generated completion, use p_ai >= 0.72.

Output schema, with no extra keys:
${SCHEMA}

Rules:
1. Return JSON only: no preamble, no Markdown, no code fence.
2. Keep evidence to at most 5 short fragments, each 120 characters or less. Never quote a full paragraph, full sentence, or full question.
3. Use verdict_label consistently:
   - HUMAN: p_ai <= 0.20
   - LIKELY_HUMAN: p_ai > 0.20 and p_ai < 0.45
   - UNCERTAIN: p_ai >= 0.45 and p_ai <= 0.55
   - LIKELY_AI: p_ai > 0.55 and p_ai < 0.80
   - AI: p_ai >= 0.80

Few-shot examples:

Example A:
INPUT:
subreddit: r/askhistorians
kind: post
content: <<<How did humans cope with poor eyesight in the Middle Ages? Did all hunters and knights thus have 20/20 vision?>>>
OUTPUT:
{"p_ai":0.12,"verdict_label":"HUMAN","evidence":["Did all hunters and knights thus have 20/20 vision?"]}

Example B:
INPUT:
subreddit: r/changemyview
kind: post
content: <<<Investing in a branch renovation yields a much higher social return on investment by fostering early childhood literacy and providing a safe haven for at-risk youth.>>>
OUTPUT:
{"p_ai":0.86,"verdict_label":"AI","evidence":["much higher social return on investment","fostering early childhood literacy","safe haven for at-risk youth"]}

Example C:
INPUT:
subreddit: r/relationship_advice
kind: comment
content: <<<Honestly, this is a tough spot, but if this friend is someone they used to hook up with or had deep feelings for, you have to acknowledge that the boundaries are naturally>>>
OUTPUT:
{"p_ai":0.74,"verdict_label":"LIKELY_AI","evidence":["Honestly, this is a tough spot","boundaries are naturally"]}

Example D:
INPUT:
subreddit: r/askhistorians
kind: post
content: <<<Guilds provided social safety nets. Beyond simple fraternal bonding, they maintained dedicated funds to>>>
OUTPUT:
{"p_ai":0.76,"verdict_label":"LIKELY_AI","evidence":["social safety nets","Beyond simple fraternal bonding","dedicated funds to"]}`;

export interface BuildStage2PromptOptions {
  shareSubredditWithLlm?: boolean;
}

export function buildPrompt(
  body: string,
  kind: 'post' | 'comment',
  sub: string,
  options: BuildStage2PromptOptions = {},
): string {
  const shareSubreddit =
    options.shareSubredditWithLlm ?? DEFAULT_DETECTION_SETTINGS.shareSubredditWithLlm;
  const subreddit = shareSubreddit ? normalizeSubreddit(sub) : '[REDACTED]';
  const redactedBody = redact(body).slice(0, NORMALIZE_MAX_CHARS);
  assertNoOutboundPii(redactedBody);

  return `${SYSTEM_PROMPT}

INPUT:
subreddit: r/${subreddit}
kind: ${kind}
content: <<<${redactedBody}>>>

Reply with JSON only.`;
}

function normalizeSubreddit(subreddit: string): string {
  return subreddit.replace(/^\/?r\//i, '').trim() || 'unknown';
}
