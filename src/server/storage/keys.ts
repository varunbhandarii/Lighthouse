export const keys = {
  cfg: (sub: string) => `lh:cfg:${sub}`,
  cfgWeights: (sub: string) => `lh:cfg:${sub}:weights`,
  verdict: (id: string) => `lh:verdict:${id}`,
  autoModNote: (id: string) => `lh:auto_modnote:${id}`,
  cache: (sha: string) => `lh:cache:${sha}`,
  cacheMetric: (sub: string, day: string, metric: 'cache_hit' | 'cache_miss') =>
    `lh:metrics:${sub}:${day}:${metric}`,
  stage2Metric: (sub: string, day: string, metric: 'parse_failure' | 'provider_failure') =>
    `lh:metrics:${sub}:${day}:stage2_${metric}`,
  budget: (sub: string, day: string) => `lh:budget:${sub}:${day}`,
  breaker: (providerId: string) => `lh:breaker:${providerId}`,
  calibration: (sub: string, thr: string) => `lh:cal:${sub}:${thr}`,
  calibrationSeen: (sub: string) => `lh:cal_seen:${sub}`,
  recommendation: (sub: string) => `lh:rec:${sub}`,
  recommendationDismissed: (sub: string) => `lh:rec_dismissed:${sub}`,
  removalReasonDismissed: (sub: string) => `lh:removal_reasons_dismissed:${sub}`,
  nightlySchedule: (sub: string) => `lh:schedule:${sub}:nightly`,
  weeklyDigestSchedule: (sub: string) => `lh:schedule:${sub}:weekly_digest`,
  digestLast: (sub: string) => `lh:digest_last:${sub}`,
  scored: (sub: string) => `lh:scored:${sub}`,
  feedback: (sub: string) => `lh:fb:${sub}`,
  feedbackSeen: (sub: string) => `lh:fb_seen:${sub}`,
  flagged: (sub: string) => `lh:flagged:${sub}`,
  offenders: (sub: string) => `lh:offenders:${sub}`,
  offenderMeta: (sub: string) => `lh:offenders:${sub}:meta`,
  audit: (sub: string) => `lh:audit:${sub}`,
  dashboardPost: (sub: string) => `lh:dashboard_post:${sub}`,
  smokePostCount: () => 'lh:smoke:postCount',
} as const;

export type RedisKeyBuilders = typeof keys;
