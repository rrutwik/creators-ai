// Build-time only: scripts/prerender.mjs bundles this file for Node and calls listRoutes() / render().
// It is never part of the browser bundle.
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom/server";
import i18n from "./i18n";
import { LandingPage } from "./features/landing/LandingPage";
import { GuidePage } from "./features/guides/GuidePage";
import { GUIDES } from "./content/guides";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  LANDING_UPDATED,
  SITE_URL,
  buildGuideSchema,
  buildLandingSchema,
  getFaqs,
} from "./utils/seo";

export interface PrerenderedPage {
  path: string;
  url: string;
  title: string;
  description: string;
  lastmod: string;
  noindex?: boolean;
  html: string;
  schema?: unknown;
}

/** Every public, indexable route. The sitemap is generated from this same list. */
export function listRoutes(): string[] {
  return ["/", ...GUIDES.map((g) => `/guides/${g.slug}`)];
}

export function render(path: string): PrerenderedPage {
  void i18n.changeLanguage("en");

  if (path === "/") {
    const html = renderToString(
      <StaticRouter location="/">
        <LandingPage user={null} onLogout={() => {}} theme="light" setTheme={() => {}} />
      </StaticRouter>
    );
    return {
      path,
      url: `${SITE_URL}/`,
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      lastmod: LANDING_UPDATED,
      html,
      schema: buildLandingSchema(getFaqs((key) => i18n.t(key))),
    };
  }

  const guide = GUIDES.find((g) => `/guides/${g.slug}` === path);
  if (!guide) throw new Error(`prerender: no page for route ${path}`);

  const html = renderToString(
    <StaticRouter location={path}>
      <GuidePage user={null} slug={guide.slug} />
    </StaticRouter>
  );
  return {
    path,
    url: `${SITE_URL}${path}`,
    title: guide.title,
    description: guide.description,
    lastmod: guide.updated,
    html,
    schema: buildGuideSchema(guide),
  };
}

/**
 * The single-page app's fallback: an empty page that public/_redirects serves for the app's screens.
 * index.html cannot do this job because it holds the prerendered landing page. Not indexed, not in the sitemap.
 */
export function renderAppShell(): PrerenderedPage {
  return {
    path: "/app",
    url: `${SITE_URL}/app`,
    title: "CreatorsAI",
    description: DEFAULT_DESCRIPTION,
    lastmod: LANDING_UPDATED,
    noindex: true,
    html: "",
  };
}

export function renderNotFound(): PrerenderedPage {
  // The HTML is empty on purpose. Cloudflare Pages serves 404.html (with a 404 status) for every URL
  // without a page of its own; the app boots from it and renders its own NotFoundPage.
  // Google only needs the 404 status plus noindex.
  const html = "";
  return {
    path: "/404",
    url: `${SITE_URL}/404`,
    title: "Page not found - CreatorsAI",
    description: "This page does not exist. Go back to CreatorsAI to chat with AI spiritual guides.",
    lastmod: LANDING_UPDATED,
    noindex: true,
    html,
  };
}
