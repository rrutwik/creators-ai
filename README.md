# CreatorsAI

Web app (installable PWA) for chatting with AI spiritual guides, in English, Hindi, Gujarati and Marathi.
React 19 + Vite, served by Cloudflare Pages. The API is the `backend` repo, at `https://backend-api.techkarmic.com`.

## Commands

Node 22.12 or newer (`.nvmrc`).

```
npm install
npm run dev      # http://localhost:3001
npm run lint
npm run build    # lint, type check, build, then prerender the public pages into dist/
npm run preview
```

`VITE_API_BASE_URL` points the app at another backend, such as a local one. Without it the app, local
development included, uses production.

## Deploy

Pushing to `main` deploys to production. GitHub Actions runs `npm run build` on every push and pull request;
Cloudflare Pages runs the same command, so a lint or type error stops the deploy.

Set `SENTRY_AUTH_TOKEN` in Cloudflare Pages to upload source maps to Sentry. They are deleted after the
upload and are not built without the token.

## Where things are

| Path | What |
|---|---|
| `src/features/` | Screens: landing, guides, login, chat, settings, admin |
| `src/services/api.ts` | API calls, session cookies, token refresh |
| `src/services/chatStream.ts` | Streaming replies; event names mirror the backend's `utils/sse.ts` |
| `src/locales/` | Text. A new string goes in all four files |
| `scripts/prerender.mjs` | Writes the public pages, `404.html`, `app.html` and the sitemap |
| `public/_redirects` | App screens served by `app.html`. A new screen in `App.tsx` needs a line |
| `public/_headers` | Security and cache headers. A new third-party host goes in the policy |

The admin screen at `/admin/chatbot` appears for users the API marks `is_admin`.
