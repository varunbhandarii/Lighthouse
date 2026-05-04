const FENCED_CODE_BLOCK = /```[\s\S]*?```/g;
const INLINE_CODE = /`[^`\n]*`/g;
const MARKDOWN_IMAGE = /!\[([^\]]*)\]\([^)]+\)/g;
const MARKDOWN_LINK = /\[([^\]]+)\]\([^)]+\)/g;
const BLOCKQUOTE_PREFIX = /^(?:[^\S\r\n]*>+[^\S\r\n]*)+/gm;
const WORD_PATTERN = /[a-z0-9]+(?:'[a-z0-9]+)?/gi;

export function normalize(text: string): string {
  return text
    .replace(FENCED_CODE_BLOCK, ' ')
    .replace(INLINE_CODE, ' ')
    .replace(MARKDOWN_IMAGE, '$1')
    .replace(MARKDOWN_LINK, '$1')
    .replace(BLOCKQUOTE_PREFIX, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function words(text: string): string[] {
  return Array.from(normalize(text).matchAll(WORD_PATTERN), (match) => match[0].toLowerCase());
}

export function sentences(text: string): string[] {
  const cleaned = normalize(text).replace(/\s+/g, ' ');
  if (cleaned.length === 0) {
    return [];
  }

  const result: string[] = [];
  let start = 0;

  for (let index = 0; index < cleaned.length; index += 1) {
    const char = cleaned[index];
    if (char !== '.' && char !== '!' && char !== '?') {
      continue;
    }

    if (char === '.' && isDecimalPoint(cleaned, index)) {
      continue;
    }

    if (char === '.' && isEllipsisPoint(cleaned, index)) {
      index = skipEllipsis(cleaned, index);
    }

    const next = cleaned[index + 1];
    if (next !== undefined && !/\s/.test(next)) {
      continue;
    }

    const sentence = cleaned.slice(start, index + 1).trim();
    if (sentence.length > 0) {
      result.push(sentence);
    }

    start = index + 1;
  }

  const trailing = cleaned.slice(start).trim();
  if (trailing.length > 0) {
    result.push(trailing);
  }

  return result;
}

export function paragraphs(text: string): string[] {
  return normalize(text)
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

function isDecimalPoint(text: string, index: number): boolean {
  return /\d/.test(text[index - 1] ?? '') && /\d/.test(text[index + 1] ?? '');
}

function isEllipsisPoint(text: string, index: number): boolean {
  return text[index + 1] === '.' || text[index - 1] === '.';
}

function skipEllipsis(text: string, index: number): number {
  let cursor = index;
  while (text[cursor + 1] === '.') {
    cursor += 1;
  }

  return cursor;
}
