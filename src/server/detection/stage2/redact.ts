const URL_RE = /\bhttps?:\/\/\S+/gi;
const SUB_RE = /(^|[^\w])\/?r\/[A-Za-z0-9_]{2,21}\b/g;
const USER_RE = /(^|[^\w])\/?u\/[A-Za-z0-9_-]{3,20}\b/g;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g;

const URL_GUARD_RE = /\bhttps?:\/\/\S+/i;
const REDDIT_REF_GUARD_RE = /(^|[^\w])\/?[ru]\//i;

export function redact(input: string): string {
  return input
    .replace(URL_RE, '[URL]')
    .replace(SUB_RE, '$1[SUB]')
    .replace(USER_RE, '$1[USER]')
    .replace(EMAIL_RE, '[EMAIL]');
}

export function assertNoOutboundPii(input: string): void {
  if (URL_GUARD_RE.test(input) || REDDIT_REF_GUARD_RE.test(input) || EMAIL_RE.test(input)) {
    throw new Error('Redacted Stage 2 body still contains outbound PII markers');
  }
}
