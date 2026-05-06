import { z } from 'zod';

export const Stage2VerdictLabel = z.enum(['HUMAN', 'LIKELY_HUMAN', 'UNCERTAIN', 'LIKELY_AI', 'AI']);

export const Stage2Response = z
  .object({
    p_ai: z.number().min(0).max(1),
    verdict_label: Stage2VerdictLabel,
    evidence: z.array(z.string().max(200)).max(5),
  })
  .strict();

export const STAGE2_RESPONSE_JSON_SCHEMA = {
  type: 'OBJECT',
  properties: {
    p_ai: {
      type: 'NUMBER',
      description: 'Probability from 0 to 1 that the content was written by an LLM.',
    },
    verdict_label: {
      type: 'STRING',
      enum: ['HUMAN', 'LIKELY_HUMAN', 'UNCERTAIN', 'LIKELY_AI', 'AI'],
    },
    evidence: {
      type: 'ARRAY',
      items: {
        type: 'STRING',
        maxLength: 120,
        description: 'Short verbatim phrase from the input, not a full sentence.',
      },
      maxItems: 5,
    },
  },
  required: ['p_ai', 'verdict_label', 'evidence'],
  propertyOrdering: ['p_ai', 'verdict_label', 'evidence'],
} as const;

export type Stage2VerdictLabelValue = z.infer<typeof Stage2VerdictLabel>;
export type Stage2ResponseValue = z.infer<typeof Stage2Response>;

export function parseStage2ResponseText(text: string): Stage2ResponseValue {
  return Stage2Response.parse(JSON.parse(extractJsonObject(text)));
}

export function extractJsonObject(text: string): string {
  const start = text.indexOf('{');
  if (start === -1) {
    throw new SyntaxError('Stage 2 response did not contain a JSON object');
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = inString;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === '{') {
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(start, index + 1);
      }
    }
  }

  throw new SyntaxError('Stage 2 response contained an incomplete JSON object');
}
