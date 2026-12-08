// Sentry, loaded after the page instead of with it.
//
// Importing @sentry/react statically put roughly 880 KB of source (core, session replay, browser utils) into the
// main bundle, all of which had to download and run before the page could paint. This module keeps the same
// capture* API the rest of the app already uses, but pulls Sentry in with a dynamic import once the page has
// loaded. Anything captured before that is queued and sent once Sentry is ready, so no error is dropped.
//
// Not captured: errors thrown in the short window before the page's load event (nothing is listening yet).
//
// Chat is private: no personal data, no console output, and session replay keeps its default of masking all text.

type SentryModule = typeof import("@sentry/react");

const DSN = "https://6b2849f870a9dff3b140c21831846a83@o4507185345527808.ingest.us.sentry.io/4509979759083520";
// Share of page loads that are traced for performance, and of sessions that are replayed.
const TRACE_SAMPLE_RATE = 0.1;
const REPLAY_SAMPLE_RATE = 0.1;
// Load once the browser is idle, but no later than this...
const IDLE_TIMEOUT_MS = 4000;
// ...and after this long where it cannot tell when it is idle.
const FALLBACK_DELAY_MS = 1500;

let sentry: SentryModule | null = null;
let loading: Promise<void> | null = null;
const queue: Array<(s: SentryModule) => void> = [];

function initSentry(): Promise<void> {
  // Local development stays out of the production project.
  if (import.meta.env.DEV) return Promise.resolve();
  loading ??= import("@sentry/react").then((mod) => {
    mod.init({
      dsn: DSN,
      environment: import.meta.env.MODE,
      integrations: [mod.browserTracingIntegration(), mod.replayIntegration()],
      sendDefaultPii: false,
      replaysSessionSampleRate: REPLAY_SAMPLE_RATE,
      replaysOnErrorSampleRate: 1.0,
      tracesSampleRate: TRACE_SAMPLE_RATE,
    });
    sentry = mod;
    queue.splice(0).forEach((fn) => fn(mod));
  });
  return loading;
}

/** Start loading Sentry once the page has finished loading (and the browser is idle, when it can tell). */
export function initSentryWhenIdle() {
  const start = () => {
    const kick = () => void initSentry();
    if ("requestIdleCallback" in window) {
      (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(kick, { timeout: IDLE_TIMEOUT_MS });
    } else {
      setTimeout(kick, FALLBACK_DELAY_MS);
    }
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

function run(fn: (s: SentryModule) => void) {
  if (sentry) {
    fn(sentry);
    return;
  }
  if (import.meta.env.DEV) return;
  queue.push(fn);
  void initSentry(); // an error happened: do not wait for idle
}

export const captureException = (...args: Parameters<SentryModule["captureException"]>) =>
  run((s) => void s.captureException(...args));

export const captureEvent = (...args: Parameters<SentryModule["captureEvent"]>) =>
  run((s) => void s.captureEvent(...args));

export const captureMessage = (...args: Parameters<SentryModule["captureMessage"]>) =>
  run((s) => void s.captureMessage(...args));
