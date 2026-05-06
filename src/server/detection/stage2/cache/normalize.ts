const MAX_HASH_CHARS = 8 * 1024;
const URL_RE = /\bhttps?:\/\/\S+/gi;
const SUB_RE = /\b(?:\/?r\/)[A-Za-z0-9_]{2,21}\b/g;
const USER_RE = /\b(?:\/?u\/)[A-Za-z0-9_-]{3,20}\b/g;
const MARKDOWN_FORMATTING_RE = /[*_~`]/g;
const WHITESPACE_RE = /\s+/g;

export function normalize(input: string): string {
  return input
    .slice(0, MAX_HASH_CHARS)
    .toLowerCase()
    .replace(URL_RE, ' ')
    .replace(SUB_RE, ' ')
    .replace(USER_RE, ' ')
    .replace(MARKDOWN_FORMATTING_RE, '')
    .replace(WHITESPACE_RE, ' ')
    .trim();
}

export const NORMALIZE_MAX_CHARS = MAX_HASH_CHARS;
