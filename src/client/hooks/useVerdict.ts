import { useEffect, useState } from 'react';
import type { VerdictResponse, VerdictView } from '../../shared/api';

const verdictCache = new Map<string, VerdictView | null>();

export interface UseVerdictState {
  loading: boolean;
  verdict: VerdictView | null;
  error: string | null;
  retry: () => void;
}

interface InternalVerdictState {
  contentId: string;
  verdict: VerdictView | null;
  error: string | null;
}

export function useVerdict(contentId: string | undefined): UseVerdictState {
  const [state, setState] = useState<InternalVerdictState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    if (contentId) {
      verdictCache.delete(contentId);
    }
    setState(null);
    setAttempt((value) => value + 1);
  };

  useEffect(() => {
    if (!contentId) {
      return;
    }

    if (verdictCache.has(contentId)) {
      return;
    }

    let cancelled = false;

    fetch(`/api/lighthouse/verdict/${encodeURIComponent(contentId)}`)
      .then(async (response) => {
        const body = (await response.json()) as VerdictResponse;
        if (!response.ok || body.status !== 'ok') {
          throw new Error(body.status === 'error' ? body.message : 'Could not load verdict.');
        }

        verdictCache.set(contentId, body.verdict);
        if (!cancelled) {
          setState({ contentId, verdict: body.verdict, error: null });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : String(error);
          setState({ contentId, verdict: null, error: message });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [contentId, attempt]);

  if (!contentId) {
    return {
      loading: false,
      verdict: null,
      error: 'No content ID was provided.',
      retry,
    };
  }

  if (verdictCache.has(contentId)) {
    return {
      loading: false,
      verdict: verdictCache.get(contentId) ?? null,
      error: null,
      retry,
    };
  }

  if (state?.contentId === contentId) {
    return { loading: false, verdict: state.verdict, error: state.error, retry };
  }

  return { loading: true, verdict: null, error: null, retry };
}
