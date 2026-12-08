import { useEffect, useState } from 'react';

// The model sends text in uneven lumps. Each frame reveals this fraction of what is waiting, so a lump
// flows in over a few hundred milliseconds without ever falling far behind.
const CATCH_UP_FRAMES = 12;

/** Returns `text`, with anything added after the first render revealed gradually. */
export function useSmoothText(text: string) {
  const [shown, setShown] = useState(text.length);

  useEffect(() => {
    if (shown >= text.length) return;
    const frame = requestAnimationFrame(() => {
      setShown((count) => Math.min(text.length, count + Math.ceil((text.length - count) / CATCH_UP_FRAMES)));
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, text]);

  return text.slice(0, shown);
}
