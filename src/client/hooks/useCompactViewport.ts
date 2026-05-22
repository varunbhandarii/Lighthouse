import { useEffect, useState } from 'react';

export function useCompactViewport(maxWidth = 720): boolean {
  const query = `(max-width: ${maxWidth}px)`;
  const [compact, setCompact] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(query).matches,
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const media = window.matchMedia(query);
    const sync = () => setCompact(media.matches);

    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [query]);

  return compact;
}
