export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
  username: string;
};

export type IncrementResponse = {
  type: 'increment';
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: 'decrement';
  postId: string;
  count: number;
};

export type LighthouseRoute =
  | {
      kind: 'panel';
      targetId: string;
      targetKind: 'post' | 'comment';
    }
  | {
      kind: 'dashboard';
    };

export type LighthouseInitResponse =
  | {
      status: 'ok';
      route: LighthouseRoute;
      postId: string;
    }
  | {
      status: 'error';
      message: string;
    };

export type VerdictView = {
  contentId: string;
  authorId: string;
  authorName?: string;
  kind?: 'post' | 'comment';
  excerpt?: string;
  pAi: number;
  stage: string;
  scoreStage1: number;
  scoreStage2?: number;
  routingReason?: string;
  evidence: string[];
  weightsVersion: string;
  promptVersion?: string;
  model?: string;
  costUsd?: number;
  ts: number;
  source: 'cached' | 'scored';
  permalink?: string;
  createdAt?: number;
  features?: FeatureScoreView[];
};

export type FeatureScoreView = {
  id: string;
  label: string;
  score: number;
  raw: number;
  weight: number;
  contribution: number;
};

export type VerdictResponse =
  | {
      status: 'ok';
      verdict: VerdictView | null;
    }
  | {
      status: 'error';
      message: string;
    };

export type ModeratorFeedback = 'YES' | 'NO' | 'UNSURE';
export type DashboardRangeDays = 7 | 30 | 90;

export type PanelActionResponse =
  | {
      status: 'ok';
      message: string;
      duplicate?: boolean;
    }
  | {
      status: 'error';
      message: string;
    };

export type DashboardResponse =
  | {
      status: 'ok';
      subredditName: string;
      activeThreshold: number;
      rangeDays: DashboardRangeDays;
      recommendation: DashboardRecommendationView | null;
      removalReasonPrompt: RemovalReasonPromptView | null;
      removalReasonManageUrl: string;
      cards: HeadlineCardView[];
      chart: DailyFlagCountView[];
      offenders: OffenderView[];
      recent: RecentDetectionView[];
      health: SystemHealthView;
    }
  | {
      status: 'error';
      message: string;
    };

export type DashboardRecommendationView = {
  recommended: number;
  current: number;
  reason: 'RAISE_THRESHOLD' | 'LOWER_THRESHOLD';
  evidenceCount: number;
  precision: number;
  lowerBound95: number;
  upperBound95: number;
  computedAt: number;
  dismissed: boolean;
  autoApplied?: {
    from: number;
    to: number;
    appliedAt: number;
  };
  manuallyApplied?: {
    from: number;
    to: number;
    appliedAt: number;
    moderator: string;
  };
};

export type DashboardActionResponse =
  | {
      status: 'ok';
      message: string;
    }
  | {
      status: 'error';
      message: string;
    };

export type RemovalReasonPromptView = {
  templates: Array<{
    title: string;
    message: string;
  }>;
};

export type HeadlineCardView = {
  id: 'scored30d' | 'flagged30d' | 'confirmedAi' | 'budgetToday';
  label: string;
  value: number;
  prevValue: number;
  format: 'count' | 'currency';
  windowDays?: DashboardRangeDays;
  comparisonLabel?: string;
};

export type DailyFlagCountView = {
  date: string;
  confirmedAi: number;
  awaitingFeedback: number;
};

export type OffenderView = {
  authorId: string;
  username: string;
  count: number;
  windowDays: DashboardRangeDays;
  lastFlagAt: number;
  lastContentId: string;
  profileUrl: string;
};

export type RecentDetectionView = {
  contentId: string;
  kind: 'post' | 'comment';
  excerpt: string;
  pAi: number;
  ageMs: number;
  permalink?: string;
  authorName?: string;
  voted: boolean;
};

export type SystemHealthView = {
  provider: string;
  providerStatus: 'Healthy' | 'Breaker open' | 'Half-open';
  breakerState: string;
  lastCallAgeMs?: number;
  p95LatencyMs?: number;
  calibrationVersion: string;
  calibrationEvents: number;
  recommendedThreshold?: number;
  lastNightlyAt?: number;
  nextNightlyAt?: number;
  appVersion: string;
  auditTail: AuditEntryView[];
};

export type AuditEntryView = {
  type: string;
  ts: number;
  actor?: string;
  contentId?: string;
};

export type RemovalReasonView = {
  id: string;
  title: string;
  message: string;
  aiRelated: boolean;
};

export type RemovalReasonsResponse =
  | {
      status: 'ok';
      subredditName: string;
      reasons: RemovalReasonView[];
      defaultReasonId: string;
      manageUrl: string;
    }
  | {
      status: 'error';
      message: string;
    };

export type LighthouseSettingsEditableView = {
  llmProvider: string;
  enableStage2: boolean;
  thresholdLow: number;
  thresholdHigh: number;
  flagThreshold: number;
  autoModNoteAt: number;
  minBodyLength: number;
  dailyBudgetUSD: number;
  scopePosts: boolean;
  scopeComments: boolean;
  ignoreModerators: boolean;
  ignoreContributors: boolean;
  calibrationAuto: boolean;
  weeklyDigestEnabled: boolean;
};

export type LighthouseProviderOptionView = {
  label: string;
  value: string;
  model: string;
};

export type LighthouseSettingsResponse =
  | {
      status: 'ok';
      subredditName: string;
      values: LighthouseSettingsEditableView;
      providerOptions: LighthouseProviderOptionView[];
      hasLlmApiKey: boolean;
      keySource: 'devvit_secret' | 'missing';
      settingsUrl: string;
      errors: string[];
      notices: string[];
    }
  | {
      status: 'error';
      message: string;
    };

export type LighthouseSettingsUpdateResponse =
  | {
      status: 'ok';
      message: string;
      values: LighthouseSettingsEditableView;
      errors: string[];
    }
  | {
      status: 'error';
      message: string;
      errors?: string[];
    };

export type LighthouseSettingsTestResponse =
  | {
      status: 'ok';
      message: string;
      provider: string;
      model: string;
      latencyMs: number;
      costUsd: number;
    }
  | {
      status: 'error';
      message: string;
    };
