import { Hono } from 'hono';
import type { RequestHandler } from './$types';
import {
  renderBadgeSvg,
  sanitizeBadgeParams,
  buildCustomTheme,
  type BadgeParams
} from '$lib/server/badge-svg';
import { getTheme } from '$content/themes';
import { getBadgeRatelimiter, getClientIdentifier, type UpstashEnv } from '$lib/server/upstash';
import { getGitHubStats, formatNumber } from '$lib/server/github-stats';
import { COMPACT_BADGE_DIMENSIONS } from '$lib/config/badge';

type AppEnv = {
  Bindings: UpstashEnv;
};

const app = new Hono<AppEnv>();

app.get('/api/badge.svg', async (c) => {
  const identifier = getClientIdentifier(c.req.raw);
  const limiter = getBadgeRatelimiter(c.env);
  const result = await limiter.limit(identifier);

  if (!result.success) {
    return c.json(
      {
        error: 'rate_limited',
        message: 'Too many requests. Please slow down.',
        reset: result.reset
      },
      429,
      {
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': String(result.remaining),
        'X-RateLimit-Reset': String(result.reset)
      }
    );
  }

  const url = new URL(c.req.url);
  let params: BadgeParams = sanitizeBadgeParams({
    label: url.searchParams.get('label'),
    title: url.searchParams.get('title'),
    icon: url.searchParams.get('icon'),
    theme: url.searchParams.get('theme')
  });

  // Handle compact mode from URL parameter
  const isCompact = url.searchParams.get('compact') === 'true';

  // Handle custom theme colors from URL parameters
  const customTheme = buildCustomTheme({
    customFrom: url.searchParams.get('customFrom') ?? undefined,
    customTo: url.searchParams.get('customTo') ?? undefined,
    customBorder: url.searchParams.get('customBorder') ?? undefined,
    customGlow: url.searchParams.get('customGlow') ?? undefined,
    customAccent: url.searchParams.get('customAccent') ?? undefined,
    customLabel: url.searchParams.get('customLabel') ?? undefined,
    customTitle: url.searchParams.get('customTitle') ?? undefined
  }, getTheme(params.theme));

  // Handle GitHub metrics: inject real values if label is stars/forks/issues
  const labelLower = params.label.toLowerCase();
  if (['stars', 'forks', 'issues'].includes(labelLower)) {
    const stats = await getGitHubStats();
    let value: number;
    if (labelLower === 'stars') value = stats.stargazers_count;
    else if (labelLower === 'forks') value = stats.forks_count;
    else value = stats.open_issues_count;
    
    params.title = formatNumber(value);
  }

  const svg = await renderBadgeSvg(params, isCompact, customTheme);

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
      'X-RateLimit-Limit': String(result.limit),
      'X-RateLimit-Remaining': String(result.remaining),
      'Access-Control-Allow-Origin': '*'
    }
  });
});

export const GET: RequestHandler = async ({ request, platform }) => {
  return app.fetch(request, platform?.env ?? {});
};
