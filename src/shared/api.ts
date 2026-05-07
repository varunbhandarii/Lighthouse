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
