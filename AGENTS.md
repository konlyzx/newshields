# New Shields — AGENTS.md

**Stack**: SvelteKit 5 + Svelte 5 runes ($state/$derived/$effect/$props) · TypeScript · Tailwind CSS · Hono (sub-routers in API endpoints) · pnpm

## Commands

| Command | What it does |
|---------|-------------|
| `pnpm dev` | Dev server on **port 3000**, host `0.0.0.0` |
| `pnpm build` | Production build (Vite) |
| `pnpm preview` | Preview the production build on port 3000 |
| `pnpm check` | **Only verification**: `svelte-kit sync && svelte-check --tsconfig ./tsconfig.json` |
| `pnpm deploy` | `node scripts/deploy-cf.mjs` — swaps `svelte.config.js` to Cloudflare adapter, builds, deploys, then restores Vercel config |

No tests, no linter, no formatter in this repo. Two tracked lockfiles: `pnpm-lock.yaml` and `bun.lock`.

## Architecture

- **Routes**: `/` (home/catalog), `/create` (live builder), `/docs` (API docs)
- **API**: `/api/badge.svg` (Hono handler inside SvelteKit, `src/routes/api/badge.svg/+server.ts`), `/api/icon.svg` (local icon serving)
- **Layout**: `prerender = false`, `ssr = true`
- **Import alias**: `$content/` → `src/content/` (themes, icons, badges config)
- **Badge rendering**: `src/lib/server/badge-svg.ts` — tries remote SVGL icon first, falls back to local geometric path
- **Rate limiting**: Upstash Redis (60 req/min/IP), **no-ops when env vars missing** — no error
- **Custom theme API**: `/api/badge.svg` accepts `customFrom`, `customTo`, `customBorder`, `customGlow`, `customAccent`, `customLabel`, `customTitle` hex params — if any is present they override the chosen preset theme
- **Icon color**: Server-side remote SVGs use `color="${accent}"` so `currentColor` resolves to the badge accent; local fallback icons use `fill="${accent}"`

## Env / Config

| Env var | Purpose |
|---------|---------|
| `UPSTASH_REDIS_REST_URL` | Rate-limiting backend |
| `UPSTASH_REDIS_REST_TOKEN` | Rate-limiting auth |
| `GITHUB_TOKEN` | GitHub API token for stars/forks/issues metrics |

Production deploy target: Vercel (`@sveltejs/adapter-vercel`). Cloudflare Pages (`wrangler.jsonc`) used for `pnpm deploy`.

## Style notes

- Use `$content/` alias for themes, icons, badges (not relative paths)
- Badge content config lives in `src/content/badges.ts` (icon slug, theme, layout span)
- Theme definitions in `src/content/themes.ts` (8 presets: aurora, sunset, midnight, forest, ocean, ember, graphite, plasma)
- Icon definitions in `src/content/icons.ts` (local fallback icons) + SVGL API for 3000+ brand icons
- Use `svelte-sonner` for toasts (`import { toast } from 'svelte-sonner'`)
