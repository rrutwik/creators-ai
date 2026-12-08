// The Meta (Facebook) Pixel, for the home page only: it must never watch the chats or the guide pages.

const PIXEL_ID = '749222448006827';
const SCRIPT_URL = 'https://connect.facebook.net/en_US/fbevents.js';
// Loaded a little after the page, so it never competes with the first paint.
const LOAD_DELAY_MS = 1500;

interface Fbq {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
}

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

function load() {
  if (window.fbq) {
    window.fbq('track', 'PageView');
    return;
  }
  // Meta's standard loader, written out: calls are queued until their script arrives.
  const fbq: Fbq = Object.assign(
    (...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    },
    { queue: [] as unknown[][], loaded: true, version: '2.0' },
  ) as Fbq;
  fbq.push = fbq;
  // Otherwise it reports every later screen of this single-page app, and reads clicks on them.
  fbq.disablePushState = true;
  window.fbq = window._fbq = fbq;

  const script = document.createElement('script');
  script.async = true;
  script.src = SCRIPT_URL;
  document.head.appendChild(script);

  fbq('set', 'autoConfig', false, PIXEL_ID);
  fbq('init', PIXEL_ID);
  fbq('track', 'PageView');
}

/** Records a visit to the home page. Returns a function that cancels it, for an early departure. */
export function trackHomeVisit() {
  const timer = window.setTimeout(load, LOAD_DELAY_MS);
  return () => window.clearTimeout(timer);
}
