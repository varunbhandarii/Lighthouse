const MAX_HASH_CHARS = 8 * 1024;
const URL_RE = /\bhttps?:\/\/\S+/gi;
const SUB_RE = /(^|[^\w])\/?r\/[A-Za-z0-9_]{2,21}\b/g;
const USER_RE = /(^|[^\w])\/?u\/[A-Za-z0-9_-]{3,20}\b/g;
const REDACTION_TOKEN_RE = /\[(?:url|sub|user|email)\]/gi;
const MARKDOWN_FORMATTING_RE = /[*_~`]/g;
const WHITESPACE_RE = /\s+/g;

export function normalize(input: string): string {
  return input
    .slice(0, MAX_HASH_CHARS)
    .toLowerCase()
    .replace(URL_RE, ' ')
    .replace(SUB_RE, '$1 ')
    .replace(USER_RE, '$1 ')
    .replace(REDACTION_TOKEN_RE, ' ')
    .replace(MARKDOWN_FORMATTING_RE, '')
    .replace(WHITESPACE_RE, ' ')
    .trim();
}

export const NORMALIZE_MAX_CHARS = MAX_HASH_CHARS;
