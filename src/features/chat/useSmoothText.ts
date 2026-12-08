import { useEffect, useState } from 'react';

// The model sends text in fast, uneven lumps; it is shown at this steady pace instead. Raise it for quicker text.
const CHARS_PER_SECOND = 60;
const MS_PER_SECOND = 1000;

/** Returns `text`, with anything added after the first render revealed gradually, until `finish` shows the rest at once. */
export function useSmoothText(text: string, finish: boolean) {
  const [shown, setShown] = useState(text.length);

  // Stored, not just returned, so the effect does not start over if `finish` turns off again.
  if (finish && shown < text.length) setShown(text.length);

  const behind = shown < text.length;

  useEffect(() => {
    if (!behind) return;
    // Timed by the clock, not by frames, so 60 Hz and 120 Hz screens show the same pace.
    let previous = performance.now();
    let due = 0;
    let frame = requestAnimationFrame(function reveal(now) {
      due += (Math.max(0, now - previous) * CHARS_PER_SECOND) / MS_PER_SECOND;
      previous = now;
      const count = Math.floor(due);
      due -= count;
      if (count > 0) setShown((current) => Math.min(text.length, current + count));
      frame = requestAnimationFrame(reveal);
    });
    return () => cancelAnimationFrame(frame);
  }, [behind, text.length]);

  return text.slice(0, shown);
}
