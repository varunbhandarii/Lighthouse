import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  FIXTURES_DIR,
  HUMAN_CANDIDATES_PATH,
  HUMAN_PATH,
  SUBREDDITS,
  bucketForLength,
  normalizeText,
  seededShuffle,
  writeJsonl,
} from './shared.mjs';

const LENGTH_TARGETS = {
  short: 30,
  medium: 40,
  long: 30,
};

const SUBREDDIT_TARGETS = {
  askhistorians: 34,
  changemyview: 33,
  relationship_advice: 33,
};

const REDDIT_BASE = 'https://www.reddit.com';
const REDDIT_OAUTH_BASE = 'https://oauth.reddit.com';
const POST_CUTOFF = Math.floor(Date.parse('2022-11-01T00:00:00Z') / 1000);

const options = parseArgs(process.argv.slice(2));
const userAgent =
  process.env.REDDIT_USER_AGENT ??
  `LighthouseBenchmark/0.1 by ${process.env.REDDIT_USERNAME ?? 'local-dev'}`;

if (options.help) {
  printHelp();
  process.exit(0);
}

await main();

async function main() {
  const outPath = path.resolve(options.final ? HUMAN_PATH : options.out);
  const reddit = await createRedditClient();
  const candidates = [];
  const seenUrls = new Set();
  const seenBodies = new Set();

  for (const subreddit of SUBREDDITS) {
    console.log(`Fetching r/${subreddit}...`);
    const posts = await fetchPostsForSubreddit(reddit, subreddit);
    console.log(`  found ${posts.length} candidate posts`);

    for (const post of posts) {
      collectCandidate(candidates, seenUrls, seenBodies, postToRecord(post));

      if (options.comments) {
        const comments = await fetchCommentsForPost(reddit, subreddit, post.id);
        for (const comment of comments) {
          collectCandidate(candidates, seenUrls, seenBodies, commentToRecord(comment, subreddit));
        }
      }

      await sleep(options.delayMs);
    }
  }

  const selected = selectRecords(candidates, options.count);
  const records = selected.map((record, index) => ({
    ...record,
    id: `h_${String(index + 1).padStart(3, '0')}`,
  }));

  if (options.final && records.length !== options.count) {
    throw new Error(
      `Only selected ${records.length} records for final output; expected ${options.count}. Try increasing --max-posts-per-subreddit.`,
    );
  }

  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  writeJsonl(outPath, options.final ? records : candidates);

  console.log(
    `\nWrote ${options.final ? records.length : candidates.length} records to ${outPath}`,
  );
  printSummary('candidates', candidates);
  printSummary('selected', records);

  if (!options.final) {
    console.log(
      '\nReview the candidates, then run with --final to write test/fixtures/human.jsonl.',
    );
  }
}

async function createRedditClient() {
  const clientId = process.env.REDDIT_CLIENT_ID;
  const clientSecret = process.env.REDDIT_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    console.warn(
      'REDDIT_CLIENT_ID/REDDIT_CLIENT_SECRET are not set. Falling back to public JSON endpoints.',
    );

    return {
      baseUrl: REDDIT_BASE,
      headers: { 'User-Agent': userAgent },
    };
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const tokenResponse = await fetchWithTimeout(`${REDDIT_BASE}/api/v1/access_token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': userAgent,
    },
    body: 'grant_type=client_credentials',
  });

  if (!tokenResponse.ok) {
    const body = await tokenResponse.text();
    throw new Error(`Reddit OAuth failed: ${tokenResponse.status} ${body}`);
  }

  const token = await tokenResponse.json();

  return {
    baseUrl: REDDIT_OAUTH_BASE,
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      'User-Agent': userAgent,
    },
  };
}

async function fetchPostsForSubreddit(reddit, subreddit) {
  const posts = [];
  const seenIds = new Set();

  for (const post of await fetchListingPosts(reddit, subreddit)) {
    if (posts.length >= options.maxPostsPerSubreddit) {
      break;
    }

    addPost(posts, seenIds, post, subreddit);
  }

  if (options.search && posts.length < options.maxPostsPerSubreddit) {
    for (const post of await fetchSearchPosts(reddit, subreddit)) {
      if (posts.length >= options.maxPostsPerSubreddit) {
        break;
      }

      addPost(posts, seenIds, post, subreddit);
    }
  }

  return posts.slice(0, options.maxPostsPerSubreddit);
}

async function fetchSearchPosts(reddit, subreddit) {
  const posts = [];
  const windows = monthWindows(options.startYear, '2022-11-01T00:00:00Z');

  for (const window of seededShuffle(windows, 20260504)) {
    if (posts.length >= options.maxPostsPerSubreddit) {
      break;
    }

    const url = new URL(
      `${reddit.baseUrl}/r/${subreddit}/search${reddit.baseUrl === REDDIT_BASE ? '.json' : ''}`,
    );
    url.searchParams.set('q', `timestamp:${window.start}..${window.end}`);
    url.searchParams.set('restrict_sr', 'true');
    url.searchParams.set('syntax', 'cloudsearch');
    url.searchParams.set('sort', 'top');
    url.searchParams.set('type', 'link');
    url.searchParams.set('limit', '100');
    url.searchParams.set('raw_json', '1');

    const json = await fetchJson(url, reddit.headers).catch((error) => {
      console.warn(`  timestamp search failed for r/${subreddit}: ${error.message}`);
      return undefined;
    });
    if (!json) {
      break;
    }

    const children = json?.data?.children ?? [];

    for (const child of children) {
      const post = child?.data;
      if (isUsableThread(post, subreddit)) {
        posts.push(post);
      }
    }

    await sleep(options.delayMs);
  }

  return posts.slice(0, options.maxPostsPerSubreddit);
}

async function fetchListingPosts(reddit, subreddit) {
  const posts = [];
  const listings = [
    { name: 'top', params: { t: 'all' } },
    { name: 'controversial', params: { t: 'all' } },
  ];

  for (const listing of listings) {
    let after = undefined;

    for (let page = 0; page < options.listingPages; page += 1) {
      const url = new URL(
        `${reddit.baseUrl}/r/${subreddit}/${listing.name}${reddit.baseUrl === REDDIT_BASE ? '.json' : ''}`,
      );
      url.searchParams.set('limit', '100');
      url.searchParams.set('raw_json', '1');

      for (const [key, value] of Object.entries(listing.params)) {
        url.searchParams.set(key, value);
      }

      if (after) {
        url.searchParams.set('after', after);
      }

      const json = await fetchJson(url, reddit.headers).catch((error) => {
        console.warn(`  ${listing.name} listing failed for r/${subreddit}: ${error.message}`);
        return undefined;
      });
      if (!json) {
        break;
      }

      const children = json?.data?.children ?? [];

      for (const child of children) {
        const post = child?.data;
        if (isUsableThread(post, subreddit)) {
          posts.push(post);
        }
      }

      after = json?.data?.after;
      if (!after) {
        break;
      }

      await sleep(options.delayMs);
    }
  }

  return posts;
}

function addPost(posts, seenIds, post, subreddit) {
  if (!isUsableThread(post, subreddit) || seenIds.has(post.id)) {
    return;
  }

  seenIds.add(post.id);
  posts.push(post);
}

async function fetchCommentsForPost(reddit, subreddit, postId) {
  const url = new URL(
    `${reddit.baseUrl}/r/${subreddit}/comments/${postId}${reddit.baseUrl === REDDIT_BASE ? '.json' : ''}`,
  );
  url.searchParams.set('limit', '500');
  url.searchParams.set('sort', 'top');
  url.searchParams.set('depth', '2');
  url.searchParams.set('raw_json', '1');

  const json = await fetchJson(url, reddit.headers);
  return flattenComments(json?.[1]?.data?.children ?? []).filter(isUsableComment);
}

async function fetchJson(url, headers) {
  let response;
  try {
    response = await fetchWithTimeout(url, { headers });
  } catch (error) {
    throw new Error(`${url} failed: ${error.message}`);
  }

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('retry-after') ?? '5');
    await sleep(retryAfter * 1000);
    return fetchJson(url, headers);
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`${url} failed: ${response.status} ${body.slice(0, 300)}`);
  }

  return response.json();
}

async function fetchWithTimeout(url, init) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    throw new Error(
      error.name === 'AbortError' ? `timed out after ${options.timeoutMs}ms` : error.message,
    );
  } finally {
    clearTimeout(timeout);
  }
}

function monthWindows(startYear, endIso) {
  const windows = [];
  let cursor = new Date(Date.UTC(startYear, 0, 1));
  const end = new Date(endIso);

  while (cursor < end) {
    const next = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    windows.push({
      start: Math.floor(cursor.getTime() / 1000),
      end: Math.floor(Math.min(next.getTime(), end.getTime()) / 1000) - 1,
    });
    cursor = next;
  }

  return windows;
}

function flattenComments(children) {
  const comments = [];
  const stack = [...children];

  while (stack.length > 0) {
    const child = stack.shift();
    if (child?.kind !== 't1') {
      continue;
    }

    comments.push(child.data);
    const replies = child.data?.replies?.data?.children;
    if (Array.isArray(replies)) {
      stack.push(...replies);
    }
  }

  return comments;
}

function isUsablePost(post, subreddit) {
  if (!isUsableThread(post, subreddit)) {
    return false;
  }

  return bucketForLength(postText(post).length) !== 'out-of-range';
}

function isUsableThread(post, subreddit) {
  if (!post || post.subreddit?.toLowerCase() !== subreddit) {
    return false;
  }

  if (post.created_utc >= POST_CUTOFF || post.over_18 || post.stickied) {
    return false;
  }

  const text = postText(post);
  if (isRemoved(text)) {
    return false;
  }

  return true;
}

function isUsableComment(comment) {
  if (!comment || comment.created_utc >= POST_CUTOFF || comment.stickied) {
    return false;
  }

  if (comment.author === 'AutoModerator') {
    return false;
  }

  const body = normalizeText(comment.body ?? '');
  return !isRemoved(body) && bucketForLength(body.length) !== 'out-of-range';
}

function postToRecord(post) {
  const subreddit = post.subreddit.toLowerCase();
  const body = postText(post);

  return baseRecord({
    subreddit,
    kind: 'post',
    body,
    createdUtc: post.created_utc,
    permalink: post.permalink,
  });
}

function commentToRecord(comment, subreddit) {
  return baseRecord({
    subreddit,
    kind: 'comment',
    body: normalizeText(comment.body),
    createdUtc: comment.created_utc,
    permalink: comment.permalink,
  });
}

function baseRecord({ subreddit, kind, body, createdUtc, permalink }) {
  return {
    id: 'h_000',
    label: 'human',
    subreddit,
    kind,
    body,
    year: new Date(createdUtc * 1000).getUTCFullYear(),
    lengthBucket: bucketForLength(body.length),
    sourceUrl: `https://www.reddit.com${permalink}`,
    notes: '',
  };
}

function postText(post) {
  return normalizeText([post.title, post.selftext].filter(Boolean).join('\n\n'));
}

function isRemoved(text) {
  return text.length === 0 || /^\[(deleted|removed)\]$/i.test(text);
}

function collectCandidate(candidates, seenUrls, seenBodies, record) {
  if (
    !record ||
    !SUBREDDITS.has(record.subreddit) ||
    record.lengthBucket === 'out-of-range' ||
    (record.kind === 'post' && !isUsablePostRecord(record))
  ) {
    return;
  }

  const bodyKey = record.body.toLowerCase();
  if (seenUrls.has(record.sourceUrl) || seenBodies.has(bodyKey)) {
    return;
  }

  seenUrls.add(record.sourceUrl);
  seenBodies.add(bodyKey);
  candidates.push(record);
}

function isUsablePostRecord(record) {
  return bucketForLength(record.body.length) !== 'out-of-range';
}

function selectRecords(candidates, count) {
  const selected = [];
  const used = new Set();
  const subredditCounts = Object.fromEntries([...SUBREDDITS].map((subreddit) => [subreddit, 0]));
  let postCount = 0;

  for (const [bucket, target] of Object.entries(LENGTH_TARGETS)) {
    const bucketCandidates = seededShuffle(
      candidates.filter((candidate) => candidate.lengthBucket === bucket),
      20260504 + bucket.length,
    ).sort((a, b) => qualityScore(b) - qualityScore(a));

    while (selected.filter((record) => record.lengthBucket === bucket).length < target) {
      const next = pickNext(bucketCandidates, used, subredditCounts, postCount);
      if (!next) {
        break;
      }

      used.add(next.sourceUrl);
      subredditCounts[next.subreddit] += 1;
      postCount += next.kind === 'post' ? 1 : 0;
      selected.push(next);
    }
  }

  if (selected.length < count) {
    const rest = seededShuffle(candidates, 20260504).filter(
      (candidate) => !used.has(candidate.sourceUrl),
    );
    for (const candidate of rest) {
      if (selected.length >= count) {
        break;
      }

      selected.push(candidate);
      used.add(candidate.sourceUrl);
    }
  }

  return selected.slice(0, count);
}

function pickNext(candidates, used, subredditCounts, postCount) {
  return (
    candidates.find(
      (candidate) =>
        !used.has(candidate.sourceUrl) &&
        subredditCounts[candidate.subreddit] < SUBREDDIT_TARGETS[candidate.subreddit] &&
        (candidate.kind !== 'post' || postCount < 30),
    ) ?? candidates.find((candidate) => !used.has(candidate.sourceUrl))
  );
}

function qualityScore(record) {
  const length = record.body.length;
  const commentBonus = record.kind === 'comment' ? 50 : 0;
  const longEnoughBonus = length > 180 ? 25 : 0;
  return length + commentBonus + longEnoughBonus;
}

function printSummary(label, records) {
  const summary = records.reduce(
    (counts, record) => {
      counts.total += 1;
      counts.buckets[record.lengthBucket] = (counts.buckets[record.lengthBucket] ?? 0) + 1;
      counts.subreddits[record.subreddit] = (counts.subreddits[record.subreddit] ?? 0) + 1;
      counts.kinds[record.kind] = (counts.kinds[record.kind] ?? 0) + 1;
      return counts;
    },
    { total: 0, buckets: {}, subreddits: {}, kinds: {} },
  );

  console.log(`\n${label}: ${summary.total}`);
  console.log(`  buckets: ${JSON.stringify(summary.buckets)}`);
  console.log(`  subreddits: ${JSON.stringify(summary.subreddits)}`);
  console.log(`  kinds: ${JSON.stringify(summary.kinds)}`);
}

function parseArgs(args) {
  const parsed = {
    comments: true,
    count: 100,
    delayMs: 700,
    final: false,
    help: false,
    listingPages: 10,
    maxPostsPerSubreddit: 120,
    out: HUMAN_CANDIDATES_PATH,
    search: false,
    startYear: 2018,
    timeoutMs: 15000,
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const value = args[index + 1];

    switch (arg) {
      case '--count':
        parsed.count = Number(value);
        index += 1;
        break;
      case '--delay-ms':
        parsed.delayMs = Number(value);
        index += 1;
        break;
      case '--final':
        parsed.final = true;
        parsed.out = HUMAN_PATH;
        break;
      case '--help':
        parsed.help = true;
        break;
      case '--max-posts-per-subreddit':
        parsed.maxPostsPerSubreddit = Number(value);
        index += 1;
        break;
      case '--listing-pages':
        parsed.listingPages = Number(value);
        index += 1;
        break;
      case '--no-comments':
        parsed.comments = false;
        break;
      case '--out':
        parsed.out = path.resolve(value);
        index += 1;
        break;
      case '--search':
        parsed.search = true;
        break;
      case '--start-year':
        parsed.startYear = Number(value);
        index += 1;
        break;
      case '--timeout-ms':
        parsed.timeoutMs = Number(value);
        index += 1;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return parsed;
}

function printHelp() {
  console.log(`
Fetch pre-November-2022 Reddit examples for the benchmark.

Environment:
  REDDIT_CLIENT_ID       optional but recommended
  REDDIT_CLIENT_SECRET   optional but recommended
  REDDIT_USER_AGENT      recommended, e.g. LighthouseBenchmark/0.1 by u/yourname

Examples:
  npm.cmd run benchmark:fetch-human
  npm.cmd run benchmark:fetch-human -- --final
  npm.cmd run benchmark:fetch-human -- --max-posts-per-subreddit 250 --delay-ms 1000
  npm.cmd run benchmark:fetch-human -- --listing-pages 20 --final
  npm.cmd run benchmark:fetch-human -- --search --final
`);
}
