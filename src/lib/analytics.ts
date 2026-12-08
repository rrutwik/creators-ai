import ReactGA from 'react-ga4';

const GA_MEASUREMENT_ID = 'G-ZQ6YKQY8JC';

// Guard + queue to avoid race conditions when GA is not yet initialized
let gaInitialized = false;
const gaQueue: Array<() => void> = [];
const runOrQueue = (fn: () => void) => {
  if (gaInitialized) fn();
  else gaQueue.push(fn);
};

export const initGA = () => {
  if (gaInitialized) return;
  try {
    ReactGA.initialize(GA_MEASUREMENT_ID);
    gaInitialized = true;
    ReactGA.send('pageview');
    gaQueue.splice(0).forEach((fn) => fn());
  } catch (e) {
    console.error('Failed to initialize GA:', e);
  }
};

export interface AnalyticsUser {
  id?: string;
  language?: string;
  credits?: number;
}

// Google Analytics must not receive names or email addresses.
export const setUser = (u: AnalyticsUser) => {
  runOrQueue(() => {
    ReactGA.gtag('config', GA_MEASUREMENT_ID, {
      user_id: u.id ?? 'unknown',
    });
    // user_properties
    ReactGA.gtag('set', 'user_properties', {
      language: u.language,
      credits: u.credits ?? 0,
    });
  });
};

export const trackLogin = (method: string = 'google') => {
  runOrQueue(() => ReactGA.event('login', { method }));
};

export const clearUser = () => {
  runOrQueue(() => {
    ReactGA.gtag('config', GA_MEASUREMENT_ID, { user_id: undefined });
    ReactGA.gtag('set', 'user_properties', {
      language: undefined,
      credits: undefined,
    });
  });
};

export const trackLogout = () => {
  runOrQueue(() => ReactGA.event('logout'));
};

export const trackLanguageChange = (language: string) => {
  runOrQueue(() => ReactGA.event('language_change', { language }));
};

export const trackThemeChange = (theme: 'light' | 'dark') => {
  runOrQueue(() => ReactGA.event('theme_change', { theme }));
};
