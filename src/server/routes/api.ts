import { Hono } from 'hono';
import { context, redis, reddit, settings } from '@devvit/web/server';
import { score } from '../detection/stage1/pipeline';
import { deriveRouteFromPostData, targetKindFromId } from '../ui/customPost';
import { getVerdict, putVerdict } from '../storage/verdicts';
import { isCurrentUserModerator } from '../auth/moderator';
import type {
  DecrementResponse,
  IncrementResponse,
  InitResponse,
  LighthouseInitResponse,
  VerdictResponse,
  VerdictView,
} from '../../shared/api';
import type { VerdictRecord } from '../storage/verdicts';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400,
    );
  }

  try {
    const [count, username] = await Promise.all([redis.get('count'), reddit.getCurrentUsername()]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>({ status: 'error', message: errorMessage }, 400);
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400,
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400,
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});

api.get('/lighthouse/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<LighthouseInitResponse>(
      { status: 'error', message: 'Custom post context is missing.' },
      400,
    );
  }

  try {
    const post = await reddit.getPostById(postId);
    const route = deriveRouteFromPostData(await post.getPostData());

    return c.json<LighthouseInitResponse>({
      status: 'ok',
      postId,
      route,
    });
  } catch (error) {
    return c.json<LighthouseInitResponse>(
      {
        status: 'error',
        message: safeMessage(error, 'Could not read custom post metadata.'),
      },
      400,
    );
  }
});

api.get('/lighthouse/verdict/:contentId', async (c) => {
  const contentId = c.req.param('contentId');

  try {
    const isMod = await isCurrentUserModerator();
    if (!isMod) {
      return c.json<VerdictResponse>({
        status: 'ok',
        verdict: null,
      });
    }

    const existing = await getVerdict(redis, contentId);
    if (existing) {
      const metadata = await loadContentMetadata(contentId).catch(() => undefined);
      return c.json<VerdictResponse>({
        status: 'ok',
        verdict: toVerdictView(existing, 'cached', metadata),
      });
    }

    const scored = await scoreOnDemand(contentId);
    return c.json<VerdictResponse>({
      status: 'ok',
      verdict: toVerdictView(scored, 'scored'),
    });
  } catch (error) {
    return c.json<VerdictResponse>(
      {
        status: 'error',
        message: safeMessage(error, 'Could not score this item.'),
      },
      400,
    );
  }
});

async function scoreOnDemand(contentId: string): Promise<VerdictRecord> {
  const content = await loadContentForScoring(contentId);
  const verdict = await score(content.text, {
    redis,
    settings,
    subredditName: context.subredditName,
    kind: content.kind,
  });
  const record: VerdictRecord = {
    contentId,
    authorId: content.authorId,
    authorName: content.authorName,
    pAi: verdict.pAi,
    stage: verdict.stage,
    scoreStage1: verdict.pStage1,
    scoreStage2: verdict.pStage2,
    routingReason: verdict.routingReason,
    evidence: verdict.evidence,
    weightsVersion: verdict.weightsVersion,
    promptVersion: verdict.promptVersion,
    model: verdict.model,
    costUsd: verdict.costUsd,
    ts: Date.now(),
    permalink: content.permalink,
    createdAt: content.createdAt,
    features: verdict.featureScores,
  };

  await putVerdict(redis, record);
  return record;
}

async function loadContentForScoring(contentId: string): Promise<{
  text: string;
  authorId: string;
  authorName: string;
  kind: 'post' | 'comment';
  permalink: string;
  createdAt: number;
}> {
  const kind = targetKindFromId(contentId);
  if (kind === 'comment') {
    const comment = await reddit.getCommentById(contentId as `t1_${string}`);
    return {
      text: comment.body,
      authorId: comment.authorId ?? comment.authorName ?? 'unknown',
      authorName: comment.authorName,
      kind,
      permalink: comment.permalink,
      createdAt: comment.createdAt.getTime(),
    };
  }

  if (!contentId.startsWith('t3_')) {
    throw new Error('Only Reddit post and comment IDs can be inspected.');
  }

  const post = await reddit.getPostById(contentId as `t3_${string}`);
  return {
    text: [post.title, post.body ?? ''].filter((part) => part.trim().length > 0).join('\n\n'),
    authorId: post.authorId ?? post.authorName ?? 'unknown',
    authorName: post.authorName,
    kind,
    permalink: post.permalink,
    createdAt: post.createdAt.getTime(),
  };
}

async function loadContentMetadata(contentId: string): Promise<{
  authorName: string;
  permalink: string;
  createdAt: number;
}> {
  const content = await loadContentForScoring(contentId);
  return {
    authorName: content.authorName,
    permalink: content.permalink,
    createdAt: content.createdAt,
  };
}

function toVerdictView(
  record: VerdictRecord,
  source: VerdictView['source'],
  metadata?: {
    authorName: string;
    permalink: string;
    createdAt: number;
  },
): VerdictView {
  return {
    contentId: record.contentId,
    authorId: record.authorId,
    authorName: record.authorName ?? metadata?.authorName,
    pAi: record.pAi,
    stage: record.stage,
    scoreStage1: record.scoreStage1,
    scoreStage2: record.scoreStage2,
    routingReason: record.routingReason,
    evidence: record.evidence,
    weightsVersion: record.weightsVersion,
    promptVersion: record.promptVersion,
    model: record.model,
    costUsd: record.costUsd,
    ts: record.ts,
    source,
    permalink: record.permalink ?? metadata?.permalink,
    createdAt: record.createdAt ?? metadata?.createdAt,
    features: record.features,
  };
}

function safeMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message.slice(0, 180) : fallback;
}
