<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { page } from '$app/stores';
  import { toast } from 'svelte-sonner';
  import Icon from '$lib/components/ui/Icon.svelte';
  import BadgeSvg from '$lib/components/core/BadgeSvg.svelte';
  import { allThemes, type ThemeId, type BadgeTheme } from '$content/themes';
  import { BADGE_LIMITS } from '$lib/config/badge';
  import { buildBadgeMarkdown, buildBadgeUrl } from '$lib/utils/badge-url';
  import { copyToClipboard } from '$lib/utils/clipboard';
  import { highlightMarkdown } from '$lib/utils/highlight';
  import {
    svglList,
    svglSearch,
    svglRoute,
    svglSlug,
    type SvglIcon
  } from '$lib/utils/svgl';
  import { cn } from '$lib/utils/style';
  import { getIcon } from '$content/icons';
  import { fetchGitHubStars, formatStars } from '$lib/utils/github-stars';

  let starCount = $state(0);

  let label = $state<string>(BADGE_LIMITS.defaultLabel);
  let title = $state<string>(BADGE_LIMITS.defaultTitle);
  let icon = $state<string>(BADGE_LIMITS.defaultIcon);
  let theme = $state<ThemeId>(BADGE_LIMITS.defaultTheme as ThemeId);

  /* ============== Custom theme state ============== */
  type CustomThemeMode = 'preset' | 'custom' | 'image';
  let themeMode = $state<CustomThemeMode>('preset');
  let customFrom = $state('#1A0B2E');
  let customTo = $state('#0B132B');
  let customAccent = $state('#8B5CF6');
  let customGlow = $state('#8B5CF6');
  let customTextLabel = $state('#C4B5FD');
  let customTextTitle = $state('#FFFFFF');
  let customBg = $state<string | null>(null);
  let fileInputEl: HTMLInputElement | null = $state(null);

  function handleImageUpload(e: Event): void {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      customBg = ev.target?.result as string;
      try { localStorage.setItem('newshields:customBg', customBg); } catch { /**/ }
    };
    reader.readAsDataURL(file);
  }

  const PRESET_THEMES = allThemes;

  const customThemeObj = $derived.by<BadgeTheme | undefined>(() => {
    if (themeMode !== 'custom') return undefined;
    return {
      id: 'custom',
      name: 'Custom',
      description: 'User-defined gradient',
      surface: { from: customFrom, to: customTo },
      border: customAccent,
      glow: customGlow,
      text: { label: customTextLabel, title: customTextTitle },
      accent: customAccent,
      swatch: `linear-gradient(135deg, ${customFrom} 0%, ${customTo} 100%)`
    };
  });

  let stageScale = $state<number>(1.4);
  let previewLayout = $state<'wide' | 'window' | 'mobile' | 'grid'>('wide');
  const SCALE_MIN = 0.5;
  const SCALE_MAX = 2.6;

  /* ============== Drag/pan state ============== */
  let panMode = $state(false);
  let dragOffsetX = $state(0);
  let dragOffsetY = $state(0);
  let isDragging = $state(false);
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginX = 0;
  let dragOriginY = 0;

  function onStageMouseDown(e: MouseEvent): void {
    if (!panMode) return;
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragOriginX = dragOffsetX;
    dragOriginY = dragOffsetY;
  }
  function onDragMove(e: MouseEvent | TouchEvent): void {
    if (!isDragging) return;
    const point = 'touches' in e ? e.touches[0] : e;
    dragOffsetX = dragOriginX + (point.clientX - dragStartX);
    dragOffsetY = dragOriginY + (point.clientY - dragStartY);
  }
  function onDragEnd(): void {
    isDragging = false;
  }

  let iconQuery = $state('');
  let iconResults = $state<SvglIcon[]>([]);
  let iconPopular = $state<SvglIcon[]>([]);
  let iconLoading = $state(false);
  let selectedBrand = $state('all');
  let brandMenuOpen = $state(false);

  const BRAND_FILTERS = [
    { id: 'all', label: 'All brands', query: '' },
    { id: 'google', label: 'Google', query: 'Google' },
    { id: 'microsoft', label: 'Microsoft', query: 'Microsoft' },
    { id: 'apple', label: 'Apple', query: 'Apple' },
    { id: 'meta', label: 'Meta', query: 'Meta' },
    { id: 'amazon', label: 'Amazon', query: 'Amazon' },
    { id: 'vercel', label: 'Vercel', query: 'Vercel' },
    { id: 'cloudflare', label: 'Cloudflare', query: 'Cloudflare' }
  ];
  const selectedBrandLabel = $derived(BRAND_FILTERS.find((item) => item.id === selectedBrand)?.label ?? 'All brands');

  function chooseBrand(id: string, query: string): void {
    selectedBrand = id;
    brandMenuOpen = false;
    favOnly = false;
    iconQuery = query;
  }

  type Favorite = {
    slug: string;
    title: string;
    route: string | { dark: string; light: string };
  };
  let favorites = $state<Favorite[]>([]);
  let favoritesReady = $state(false);
  const favSlugs = $derived(new Set(favorites.map((f) => f.slug)));
  let favOnly = $state(false);

  let outputTab = $state<'markdown' | 'url' | 'api'>('markdown');
  let highlighted = $state<string>('');

  let openContent = $state(true);
  let openTheme = $state(true);
  let openIcon = $state(true);
  let openOutput = $state(true);

  const origin = $derived($page.url.origin);
  const params = $derived({ label, title, icon, theme });
  const customUrlParams = $derived(themeMode === 'custom' ? {
    customFrom, customTo, customBorder: customAccent, customGlow,
    customAccent, customLabel: customTextLabel, customTitle: customTextTitle
  } : undefined);
  const markdown = $derived(buildBadgeMarkdown(origin, params, customUrlParams));
  const directUrl = $derived(buildBadgeUrl(origin, params, customUrlParams));
  const apiUrl = $derived.by(() => {
    const u = new URL(`${origin}/api/badge.svg`);
    u.searchParams.set('label', label);
    u.searchParams.set('title', title);
    u.searchParams.set('icon', icon);
    u.searchParams.set('theme', theme);
    if (customUrlParams) {
      for (const [k, v] of Object.entries(customUrlParams)) {
        if (v) u.searchParams.set(k, v);
      }
    }
    return u.toString();
  });

  $effect(() => {
    const code = markdown;
    highlightMarkdown(code)
      .then((html) => (highlighted = html))
      .catch(() => (highlighted = `<pre>${code}</pre>`));
  });

  onMount(async () => {
    try {
      const raw = localStorage.getItem('newshields:favorites');
      if (raw) favorites = JSON.parse(raw) as Favorite[];
    } catch {
    }
    favoritesReady = true;

    fetchGitHubStars().then((n) => (starCount = n));

    try {
      iconLoading = true;
      const svglIcons = await svglList({ limit: 24 });
      // Add New Shields icon at the beginning
      const newshieldsIcon: SvglIcon = {
        id: 900000,
        title: 'New Shields',
        category: 'generic',
        route: '/api/icon.svg?slug=newshields',
        url: ''
      };
      iconPopular = [newshieldsIcon, ...svglIcons];
    } catch {
    } finally {
      iconLoading = false;
    }
  });

  $effect(() => {
    if (!favoritesReady) return;
    try {
      localStorage.setItem('newshields:favorites', JSON.stringify(favorites));
    } catch {
    }
  });

  /* ============== Icon search debounce ============== */
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  let searchCtrl: AbortController | null = null;

  $effect(() => {
    const q = iconQuery.trim();
    untrack(() => {
      if (searchTimer) clearTimeout(searchTimer);
      searchCtrl?.abort();

      if (!q) {
        iconResults = [];
        iconLoading = false;
        return;
      }
      iconLoading = true;
      searchTimer = setTimeout(async () => {
        const ctrl = new AbortController();
        searchCtrl = ctrl;
        try {
          // Search SVGL icons
          const r = await svglSearch(q, ctrl.signal);
          // Check if query matches New Shields
          const matchesNewshields = 'new shields'.includes(q.toLowerCase()) || 'newshields'.includes(q.toLowerCase());
          const newshieldsResult: SvglIcon[] = matchesNewshields ? [{
            id: 900000,
            title: 'New Shields',
            category: 'generic',
            route: '/api/icon.svg?slug=newshields',
            url: ''
          }] : [];
          if (!ctrl.signal.aborted) {
            iconResults = [...newshieldsResult, ...r].slice(0, 100);
          }
        } catch {
        } finally {
          if (!ctrl.signal.aborted) iconLoading = false;
        }
      }, 200);
    });
  });

  const iconList = $derived.by<SvglIcon[]>(() => {
    if (favOnly) {
      return favorites.map((f, i) => ({
        id: 1_000_000 + i,
        title: f.title,
        category: 'Favorites',
        route: f.route,
        url: ''
      }));
    }
    if (iconQuery.trim()) return iconResults;
    return iconPopular;
  });

  function setIconAndTitle(i: SvglIcon): void {
    if (typeof i.route === 'string' && i.route.includes('/api/icon.svg?slug=')) {
      const match = i.route.match(/slug=([^&]+)/);
      icon = match ? match[1] : svglSlug(i);
    } else {
      icon = svglSlug(i);
    }
    title = i.title;
  }
  function selectIconOnly(i: SvglIcon): void {
    if (typeof i.route === 'string' && i.route.includes('/api/icon.svg?slug=')) {
      const match = i.route.match(/slug=([^&]+)/);
      icon = match ? match[1] : svglSlug(i);
    } else {
      icon = svglSlug(i);
    }
  }
  function toggleFavorite(i: SvglIcon): void {
    const slug = svglSlug(i);
    if (favSlugs.has(slug)) {
      favorites = favorites.filter((f) => f.slug !== slug);
    } else {
      favorites = [
        ...favorites,
        { slug, title: i.title, route: i.route as Favorite['route'] }
      ];
    }
  }

  async function copy(value: string, what: string): Promise<void> {
    const ok = await copyToClipboard(value);
    if (ok) toast.success(`${what} copied`, { duration: 1200 });
    else toast.error(`Could not copy ${what.toLowerCase()}`);
  }

  function reset(): void {
    label = BADGE_LIMITS.defaultLabel;
    title = BADGE_LIMITS.defaultTitle;
    icon = BADGE_LIMITS.defaultIcon;
    theme = BADGE_LIMITS.defaultTheme as ThemeId;
    themeMode = 'preset';
    stageScale = 1.4;
    previewLayout = 'wide';
    dragOffsetX = 0;
    dragOffsetY = 0;
    panMode = false;
    toast.info('Reset to defaults');
  }

  const SURPRISE_POOL: ReadonlyArray<{ slug: string; title: string }> = [
    { slug: 'svelte', title: 'Svelte' },
    { slug: 'react', title: 'React' },
    { slug: 'typescript', title: 'TypeScript' },
    { slug: 'tailwindcss', title: 'Tailwind CSS' },
    { slug: 'cloudflare', title: 'Cloudflare' },
    { slug: 'vercel', title: 'Vercel' },
    { slug: 'docker', title: 'Docker' },
    { slug: 'nextjs', title: 'Next.js' },
    { slug: 'astro', title: 'Astro' },
    { slug: 'bun', title: 'Bun' },
    { slug: 'rust', title: 'Rust' },
    { slug: 'go', title: 'Go' },
    { slug: 'python', title: 'Python' },
    { slug: 'nodejs', title: 'Node.js' },
    { slug: 'figma', title: 'Figma' },
    { slug: 'postgresql', title: 'PostgreSQL' },
    { slug: 'supabase', title: 'Supabase' },
    { slug: 'pocketbase', title: 'PocketBase' },
    { slug: 'prisma', title: 'Prisma' },
    { slug: 'planetscale', title: 'PlanetScale' },
    { slug: 'vite', title: 'Vite' },
    { slug: 'vitest', title: 'Vitest' },
    { slug: 'turborepo', title: 'Turborepo' },
    { slug: 'aws', title: 'AWS' },
    { slug: 'github', title: 'GitHub' },
    { slug: 'linear', title: 'Linear' },
    { slug: 'notion', title: 'Notion' },
    { slug: 'openai', title: 'OpenAI' },
    { slug: 'stripe', title: 'Stripe' },
    { slug: 'redis', title: 'Redis' },
    { slug: 'mongodb', title: 'MongoDB' },
    { slug: 'graphql', title: 'GraphQL' },
    { slug: 'drizzle', title: 'Drizzle' },
    { slug: 'nuxtjs', title: 'Nuxt' },
    { slug: 'angular', title: 'Angular' },
    { slug: 'vue', title: 'Vue' },
    { slug: 'solidjs', title: 'SolidJS' },
    { slug: 'deno', title: 'Deno' },
    { slug: 'elixir', title: 'Elixir' },
    { slug: 'swift', title: 'Swift' },
    { slug: 'flutter', title: 'Flutter' },
    { slug: 'kotlin', title: 'Kotlin' }
  ];

  function randomize(): void {
    const pick = SURPRISE_POOL[Math.floor(Math.random() * SURPRISE_POOL.length)];
    const randomTheme = allThemes[Math.floor(Math.random() * allThemes.length)];
    icon = pick.slug;
    theme = randomTheme.id as ThemeId;
    title = pick.title;
    toast.success('Surprise generated');
  }

  function downloadSvg(): void {
    const svg = document.querySelector<SVGSVGElement>('#stage-canvas svg');
    if (!svg) return;
    const source = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'badge').toLowerCase().replace(/\s+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('SVG downloaded');
  }

  function zoom(delta: number): void {
    stageScale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, +(stageScale + delta).toFixed(2)));
  }
  function zoomFit(): void {
    stageScale = 1.4;
    previewLayout = 'wide';
  }

  function stepTheme(direction: -1 | 1): void {
    const index = allThemes.findIndex((item) => item.id === theme);
    theme = allThemes[(index + direction + allThemes.length) % allThemes.length].id as ThemeId;
    themeMode = 'preset';
  }

</script>

<svelte:head>
  <title>{icon} · {theme} — New Shields Editor</title>
</svelte:head>

<div class="editor-shell flex h-screen flex-col overflow-hidden bg-[#050505] text-[#f3efe8]" style="font-family: Satoshi, system-ui, sans-serif;">
  <header
    class="flex h-12 shrink-0 items-center justify-between gap-3 bg-[#050505] px-4 sm:px-6"
  >
    <div class="flex min-w-0 items-center gap-3">
      <a href="/" class="flex min-w-0 items-center gap-2.5" aria-label="New Shields editor">
        <svg class="h-7 w-7 shrink-0 text-white" viewBox="0 0 156 153" fill="none" aria-hidden="true">
          <path d="M105.599 129.606L19.4054 47.8906L24.7527 42.8212L110.947 124.536L105.599 129.606ZM52.2533 129.606L19.4054 98.3439L24.7527 93.2745L57.7279 124.536L52.2533 129.606Z" fill="currentColor" />
          <path d="M49.4007 21.4843L135.595 103.199L130.247 108.269L44.0534 26.5538L49.4007 21.4843ZM102.747 21.4843L135.595 52.746L130.247 57.8155L97.2721 26.5538L102.747 21.4843Z" fill="currentColor" />
        </svg>
        <span class="truncate text-[15px] font-semibold tracking-[-0.045em] text-white">New Shields</span>
      </a>

      <nav aria-label="Main navigation" class="hidden items-center gap-1 sm:flex">
        <span aria-hidden="true" class="px-1 text-sm text-[#777]">/</span>
        <a href="/" aria-current="page" class="rounded-[8px] px-2.5 py-2 text-xs font-medium text-white">Editor</a>
        <a href="/docs" class="rounded-[8px] px-2.5 py-2 text-xs font-medium text-[#929292] transition-colors hover:text-white">Docs</a>
      </nav>
    </div>

    <div class="flex items-center gap-1 sm:gap-1.5">
      <a
        href="https://github.com/konlyzx/newshields"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[#111] px-3 text-xs text-[#b5b5b5] transition hover:bg-[#191919] hover:text-white"
        title="GitHub"
      >
        <Icon name="github" size={16} />
        <span class="font-mono text-[11px] tracking-tight">{formatStars(starCount)}</span>
      </a>
      <button
        type="button"
        onclick={randomize}
        title="Randomize"
        class="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[#111] px-3 text-xs text-[#b5b5b5] transition hover:bg-[#191919] hover:text-white"
      >
        <Icon name="magic-star" size={14} />
        <span class="hidden md:inline">Surprise</span>
      </button>
      <button
        type="button"
        onclick={reset}
        title="Reset"
        class="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[#111] px-3 text-xs text-[#b5b5b5] transition hover:bg-[#191919] hover:text-white"
      >
        <Icon name="rotate-left" size={14} />
        <span class="hidden md:inline">Reset</span>
      </button>

      <button
        type="button"
        onclick={downloadSvg}
        class="ml-0.5 inline-flex h-9 items-center gap-2 rounded-[9px] bg-[#f4f4f4] px-4 text-xs font-semibold text-[#090909] transition hover:bg-white"
      >
        <Icon name="document-download" size={14} />
        Export
      </button>
    </div>
  </header>

  <div class="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[264px,minmax(0,1fr)] xl:grid-cols-[280px,minmax(0,1fr)]">
    <aside id="icon-library" class="hidden min-h-0 flex-col overflow-hidden bg-[#050505] md:flex" aria-label="Icon library">
      <header class="shrink-0 px-4 pb-3 pt-4">
        <div class="relative mb-3">
          <button type="button" aria-haspopup="listbox" aria-expanded={brandMenuOpen} onclick={() => (brandMenuOpen = !brandMenuOpen)} class="flex h-11 w-full items-center gap-2 rounded-[10px] bg-[#151515] px-3 text-left text-xs font-semibold text-[#e5e5e5] transition hover:bg-[#191919]">
            <Icon name="gallery" size={15} color="#a5a5a5" />
            <span class="min-w-0 flex-1 truncate">{selectedBrandLabel}</span>
            <Icon name="arrow-down-chevron" size={14} color="#858585" />
          </button>
          {#if brandMenuOpen}
            <div class="absolute left-0 right-0 top-[calc(100%+6px)] z-40 overflow-hidden rounded-[10px] bg-[#171717] p-1 shadow-[0_12px_32px_rgba(0,0,0,.55)]" role="listbox" aria-label="Filter icons by brand">
              {#each BRAND_FILTERS as brandFilter (brandFilter.id)}
                <button type="button" role="option" aria-selected={selectedBrand === brandFilter.id} onclick={() => chooseBrand(brandFilter.id, brandFilter.query)} class={cn('flex h-9 w-full items-center justify-between rounded-[7px] px-2.5 text-left text-xs transition hover:bg-[#222]', selectedBrand === brandFilter.id ? 'bg-[#202020] text-white' : 'text-[#aaa] hover:text-white')}>
                  <span>{brandFilter.label}</span>
                  {#if selectedBrand === brandFilter.id}<Icon name="tick-circle" size={14} color="#c9c9c9" />{/if}
                </button>
              {/each}
            </div>
          {/if}
        </div>
        <div class="relative">
          <Icon name="search-normal" class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8d8d8d]" />
          <input
            type="search"
            bind:value={iconQuery}
            placeholder="Search 3,000+ icons"
            aria-label="Search brand icons"
            class="h-9 w-full rounded-[9px] border-0 bg-[#111] pl-9 pr-9 text-xs text-[#f3efe8] placeholder:text-[#777] outline-none transition focus:bg-[#161616] focus:ring-1 focus:ring-white/10"
            oninput={() => { if (selectedBrand !== 'all') selectedBrand = 'all'; }}
          />
          {#if iconQuery}
            <button type="button" onclick={() => (iconQuery = '')} class="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[#a5a5a5] transition hover:bg-white/[0.08] hover:text-white" aria-label="Clear icon search">
              <Icon name="close-circle" class="h-3.5 w-3.5" />
            </button>
          {:else if iconLoading}
            <Icon name="refresh-arrow-01" class="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[#a5a5a5]" />
          {/if}
        </div>
        <div class="mt-3 flex items-center justify-between">
          <button
            type="button"
            onclick={() => (favOnly = !favOnly)}
            class={cn('inline-flex items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-[11px] transition', favOnly ? 'bg-white/[0.10] text-white' : 'text-[#a5a5a5] hover:bg-white/[0.06] hover:text-white')}
          >
            <Icon name="heart" class={cn('h-3 w-3', favOnly && 'fill-current')} />
            Favorites <span class="text-white/45">{favorites.length}</span>
          </button>
          <span class="text-[10px] text-[#8d8d8d]">SVGL</span>
        </div>
      </header>

      <div class="hide-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-1" data-lenis-prevent>
        {#if iconList.length === 0 && favOnly}
          <p class="px-3 py-8 text-center text-xs text-[#8d8d8d]">No favorites yet. Tap the heart on an icon.</p>
        {:else if iconList.length === 0 && iconQuery && !iconLoading}
          <p class="px-3 py-8 text-center text-xs text-[#8d8d8d]">No icons match “{iconQuery}”.</p>
        {:else}
          <div class="flex flex-col gap-0.5">
            {#if iconLoading && iconList.length === 0}
              {#each Array(24) as _, pi (pi)}
                <div class="h-11 animate-pulse rounded-[10px] bg-[#151515]" style={`animation-delay: ${pi * 30}ms`}></div>
              {/each}
            {/if}
            {#each iconList as i (i.id + ':' + i.title)}
              {@const slug = svglSlug(i)}
              {@const url = svglRoute(i, 'dark')}
              {@const selected = icon === slug}
              {@const isFav = favSlugs.has(slug)}
              <div class={cn('group relative flex h-11 min-w-0 items-center gap-2 rounded-[8px] transition hover:bg-[#111]', selected ? 'bg-[#111]' : '')}>
                <button type="button" onclick={() => selectIconOnly(i)} ondblclick={() => setIconAndTitle(i)} title={`${i.title} — click to use, double-click to set title too`} class="flex h-full min-w-0 flex-1 items-center gap-3 px-1 text-left">
                  <span class="flex h-[34px] w-[54px] shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-[#111]"><img src={url} alt={i.title} loading="lazy" class="h-6 w-6 object-contain" /></span>
                  <span class="min-w-0 flex-1 truncate text-xs font-medium text-[#b8b8b8]">{i.title}</span>
                </button>
                <button type="button" onclick={() => toggleFavorite(i)} aria-label={isFav ? `Remove ${i.title} from favorites` : `Add ${i.title} to favorites`} class={cn('absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#222] text-white/75 transition', isFav ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
                  <Icon name="heart" class={cn('h-3 w-3', isFav && 'fill-rose-400 text-rose-400')} />
                </button>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </aside>

  <div class="grid min-h-0 min-w-0 grid-cols-1 overflow-hidden rounded-tl-[16px] rounded-tr-[16px] bg-[#050505] lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_344px]">
    <main id="preview" class="relative mt-4 flex min-h-[60vh] min-w-0 flex-col overflow-hidden rounded-tr-[16px] bg-[#0c0c0c] lg:min-h-0">

      <div class="relative z-10 flex h-16 shrink-0 items-center justify-between px-4 sm:px-5">
        <div class="inline-flex items-center gap-0.5 rounded-[9px] bg-[#151515] p-1">
          <button type="button" onclick={() => { previewLayout = 'wide'; stageScale = 1.4; }} aria-label="Wide preview" aria-pressed={previewLayout === 'wide'} title="Wide preview" class={cn('inline-flex h-8 w-8 items-center justify-center rounded-[7px] transition', previewLayout === 'wide' ? 'bg-[#292929] text-white' : 'text-[#999] hover:bg-[#222] hover:text-white')}><Icon name="scan" class="h-4 w-4" /></button>
          <button type="button" onclick={() => { previewLayout = 'window'; stageScale = 1.2; }} aria-label="Window preview" aria-pressed={previewLayout === 'window'} title="Window preview" class={cn('inline-flex h-8 w-8 items-center justify-center rounded-[7px] transition', previewLayout === 'window' ? 'bg-[#292929] text-white' : 'text-[#999] hover:bg-[#222] hover:text-white')}><Icon name="monitor" class="h-4 w-4" /></button>
          <button type="button" onclick={() => { previewLayout = 'mobile'; stageScale = 0.88; }} aria-label="Compact preview" aria-pressed={previewLayout === 'mobile'} title="Compact preview" class={cn('inline-flex h-8 w-8 items-center justify-center rounded-[7px] transition', previewLayout === 'mobile' ? 'bg-[#292929] text-white' : 'text-[#999] hover:bg-[#222] hover:text-white')}><Icon name="mobile" class="h-4 w-4" /></button>
          <button type="button" onclick={() => { previewLayout = 'grid'; stageScale = 1.55; }} aria-label="Large preview" aria-pressed={previewLayout === 'grid'} title="Large preview" class={cn('inline-flex h-8 w-8 items-center justify-center rounded-[7px] transition', previewLayout === 'grid' ? 'bg-[#292929] text-white' : 'text-[#999] hover:bg-[#222] hover:text-white')}><Icon name="grid-2" class="h-4 w-4" /></button>
        </div>
        <div class="inline-flex items-center gap-0.5 rounded-[8px] bg-[#151515] p-1">
          <button type="button" onclick={() => zoom(-0.2)} aria-label="Zoom out" class="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#aaa] transition hover:bg-[#242424] hover:text-white"><Icon name="search-zoom-out" class="h-3.5 w-3.5" /></button>
          <button type="button" onclick={zoomFit} class="inline-flex h-7 min-w-[3.25rem] items-center justify-center rounded-[6px] px-2 font-mono text-[10px] tabular-nums text-[#bbb] transition hover:bg-[#242424] hover:text-white">{Math.round(stageScale * 100)}%</button>
          <button type="button" onclick={() => zoom(0.2)} aria-label="Zoom in" class="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#aaa] transition hover:bg-[#242424] hover:text-white"><Icon name="search-zoom-in" class="h-3.5 w-3.5" /></button>
          <span class="mx-0.5 h-4 w-px bg-white/10"></span>
          <button type="button" onclick={() => (panMode = !panMode)} aria-pressed={panMode} aria-label={panMode ? 'Disable pan mode' : 'Enable pan mode'} title="Pan preview" class={cn('inline-flex h-7 w-7 items-center justify-center rounded-[6px] transition', panMode ? 'bg-[#292929] text-white' : 'text-[#aaa] hover:bg-[#242424] hover:text-white')}><Icon name="mouse" class="h-3.5 w-3.5" /></button>
          <button type="button" onclick={downloadSvg} aria-label="Download SVG" title="Download SVG" class="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#aaa] transition hover:bg-[#242424] hover:text-white"><Icon name="document-download" class="h-3.5 w-3.5" /></button>
        </div>
      </div>

      <div
        id="stage-canvas"
        class="relative z-10 mx-3 mb-3 mt-0 flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[13px] bg-[#0c0c0c] px-4 py-6 sm:px-8 xl:mx-4"
        role="presentation"
        style={panMode ? (isDragging ? 'cursor: grabbing;' : 'cursor: grab;') : ''}
        onmousedown={onStageMouseDown}
        onmousemove={onDragMove}
        onmouseup={onDragEnd}
        onmouseleave={onDragEnd}
        ontouchmove={onDragMove}
        ontouchend={onDragEnd}
      >
        <div
          class="relative will-change-transform"
          style={`transform: translate(${dragOffsetX}px, ${dragOffsetY}px) scale(${stageScale}); transition: ${isDragging ? 'none' : 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)'}; filter: drop-shadow(0 4px 16px rgba(0,0,0,0.5));`}
        >
          <BadgeSvg
            {label}
            {title}
            {icon}
            {theme}
            customTheme={customThemeObj}
            scale={1}
            backgroundImage={themeMode === 'image' ? customBg : null}
          />
        </div>

      </div>
    </main>

    <aside
      id="customize"
      class="relative flex min-h-0 flex-col bg-[#050505] xl:w-[344px]"
    >
      <header class="shrink-0 px-4 pb-3 pt-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="text-[15px] font-semibold tracking-tight text-[#f0f0f0]">Badge</h2>
            <p class="mt-1 text-[11px] text-[#8d8d8d]">Customize and export your badge.</p>
            <a href="/docs" class="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#bdbdbd] transition hover:text-white">Open in docs <span aria-hidden="true">↗</span></a>
          </div>
          <div class="flex items-center gap-1">
            <button type="button" onclick={() => stepTheme(-1)} aria-label="Previous theme" class="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#888] transition hover:bg-[#171717] hover:text-white"><Icon name="arrow-left-01" class="h-4 w-4" /></button>
            <button type="button" onclick={() => stepTheme(1)} aria-label="Next theme" class="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[#888] transition hover:bg-[#171717] hover:text-white"><Icon name="arrow-right-01" class="h-4 w-4" /></button>
          </div>
        </div>
        <div class="relative md:hidden">
          <Icon name="search-normal" class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input
            type="search"
            bind:value={iconQuery}
            placeholder="Search 3,000+ brand icons…"
            aria-label="Search brand icons"
            class="h-10 w-full rounded-[9px] border-0 bg-[#111] pl-9 pr-9 text-xs text-white placeholder:text-white/35 transition focus:bg-[#171717] focus:outline-none focus:ring-1 focus:ring-white/10"
          />
          {#if iconQuery}
            <button type="button" onclick={() => (iconQuery = '')} class="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-white/40 transition hover:bg-white/10 hover:text-white" aria-label="Clear icon search">
              <Icon name="close-circle" class="h-3.5 w-3.5" />
            </button>
          {:else if iconLoading}
            <Icon name="refresh-arrow-01" class="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-white/40" />
          {/if}
        </div>
      </header>
      <div
        class="settings-scroll hide-scrollbar flex-1 overflow-y-auto px-3 pb-6 pt-2"
        data-lenis-prevent
      >
        <section id="content-panel" class="rounded-[18px] bg-[#151515] px-2 py-1">
          <button
            type="button"
            onclick={() => (openContent = !openContent)}
            class="flex w-full items-center justify-between rounded-md px-2 py-2 text-left"
          >
            <span class="flex items-center gap-2">
              <Icon name="text" class="h-3.5 w-3.5 text-white/55" />
              <span class="text-[13px] font-medium text-white">Customize</span>
            </span>
            <Icon name="arrow-down-chevron"
              class={cn(
                'h-3.5 w-3.5 text-white/40 transition-transform',
                !openContent && '-rotate-90'
              )}
            />
          </button>
          <div class="overflow-hidden transition-all duration-200" style={openContent ? 'max-height: 400px; opacity: 1;' : 'max-height: 0; opacity: 0;'}>
            <div class="space-y-2.5 px-2 pb-3 pt-1">
              <div class="space-y-1">
                <label
                  for="ed-label"
                  class="text-[11px] font-medium tracking-tight text-white/60"
                >
                  Label
                </label>
                <input
                  id="ed-label"
                  type="text"
                  bind:value={label}
                  maxlength={BADGE_LIMITS.labelMaxLength}
                  placeholder="Powered by"
                  class="h-10 w-full rounded-[8px] border-0 bg-[#0d0d0d] px-3 text-[13px] text-white placeholder:text-white/30 transition-colors focus:bg-[#111] focus:outline-none focus:ring-1 focus:ring-white/10"
                />
                <div class="flex justify-end">
                  <span class="font-mono text-[9px] text-white/30">
                    {label.length}/{BADGE_LIMITS.labelMaxLength}
                  </span>
                </div>
              </div>
              <div class="space-y-1">
                <label
                  for="ed-title"
                  class="text-[11px] font-medium tracking-tight text-white/60"
                >
                  Title
                </label>
                <input
                  id="ed-title"
                  type="text"
                  bind:value={title}
                  maxlength={BADGE_LIMITS.titleMaxLength}
                  placeholder="Svelte 5"
                  class="h-10 w-full rounded-[8px] border-0 bg-[#0d0d0d] px-3 text-[13px] text-white placeholder:text-white/30 transition-colors focus:bg-[#111] focus:outline-none focus:ring-1 focus:ring-white/10"
                />
                <div class="flex justify-end">
                  <span class="font-mono text-[9px] text-white/30">
                    {title.length}/{BADGE_LIMITS.titleMaxLength}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="presets-panel" class="rounded-[18px] bg-[#151515] px-2 py-1">
          <button
            type="button"
            onclick={() => (openTheme = !openTheme)}
            class="flex w-full items-center justify-between rounded-md px-2 py-2 text-left"
          >
            <span class="flex items-center gap-2">
              <Icon name="colorfilter" class="h-3.5 w-3.5 text-white/55" />
              <span class="text-[13px] font-medium text-white">Presets</span>
            </span>
            <span class="flex items-center gap-2">
              <span class="font-mono text-[10px] uppercase tracking-widest text-white/40">
                {theme}
              </span>
              <Icon name="arrow-down-chevron"
                class={cn(
                  'h-3.5 w-3.5 text-white/40 transition-transform',
                  !openTheme && '-rotate-90'
                )}
              />
            </span>
          </button>
          <div class="overflow-hidden transition-all duration-200" style={openTheme ? 'max-height: 600px; opacity: 1;' : 'max-height: 0; opacity: 0;'}>
            <div class="px-2 pb-3 pt-1 space-y-2">
              <div class="grid grid-cols-2 gap-1.5 rounded-[12px] bg-[#0b0b0b] p-2">
                {#each PRESET_THEMES as t (t.id)}
                  {@const active = themeMode === 'preset' && theme === t.id}
                  <button
                    type="button"
                    onclick={() => { theme = t.id as ThemeId; themeMode = 'preset'; }}
                    aria-label={`Apply ${t.name} theme`}
                    aria-pressed={active}
                    class={cn(
                      'flex min-h-[58px] min-w-0 flex-col items-start justify-center gap-1.5 rounded-[8px] px-2.5 py-2 text-left transition-colors',
                      active ? 'bg-[#1d1d1d] text-white' : 'text-[#b5b5b5] hover:bg-[#171717] hover:text-white'
                    )}
                  >
                    <span class="flex w-full min-w-0 items-center justify-between gap-1.5">
                      <span class="truncate text-[10px] font-medium">{t.name}</span>
                      {#if active}<Icon name="tick-circle" class="h-3 w-3 shrink-0 text-white/65" />{/if}
                    </span>
                    <span class="inline-flex max-w-full overflow-hidden rounded-[4px] font-mono text-[8px] leading-[16px] shadow-sm">
                      <span class="bg-[#080808] px-1.5 text-white/55">new</span>
                      <span class="px-1.5 font-semibold text-white" style={`background: ${t.swatch}`}>shields</span>
                    </span>
                  </button>
                {/each}
              </div>

              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onclick={() => (themeMode = 'custom')}
                  aria-pressed={themeMode === 'custom'}
                  class={cn(
                    'flex items-center gap-2 rounded-[8px] bg-[#101010] px-3 py-2.5 text-left transition-all hover:bg-[#1b1b1b]',
                    themeMode === 'custom'
                      ? 'text-white'
                      : 'text-white/65 hover:text-white'
                  )}
                >
                  <Icon name="setting-2" class="h-3.5 w-3.5 shrink-0" />
                  <span class="text-[11px] font-medium">Custom</span>
                </button>

                <button
                  type="button"
                  onclick={() => { themeMode = 'image'; fileInputEl?.click(); }}
                  aria-pressed={themeMode === 'image'}
                  class={cn(
                    'flex items-center gap-2 rounded-[8px] bg-[#101010] px-3 py-2.5 text-left transition-all hover:bg-[#1b1b1b]',
                    themeMode === 'image'
                      ? 'text-white'
                      : 'text-white/65 hover:text-white'
                  )}
                >
                  <Icon name="document-upload" class="h-3.5 w-3.5 shrink-0" />
                  <span class="text-[11px] font-medium">Image</span>
                </button>
                <input
                  bind:this={fileInputEl}
                  type="file"
                  accept="image/*"
                  class="hidden"
                  onchange={handleImageUpload}
                />
              </div>

              {#if themeMode === 'custom'}
                <div class="space-y-2 rounded-lg bg-white/[0.03] p-2.5">
                  <div class="flex items-center gap-2">
                    <span class="w-14 font-mono text-[9px] uppercase tracking-widest text-white/40">From</span>
                    <input type="color" bind:value={customFrom} class="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" />
                    <span class="font-mono text-[10px] text-white/50">{customFrom}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="w-14 font-mono text-[9px] uppercase tracking-widest text-white/40">To</span>
                    <input type="color" bind:value={customTo} class="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" />
                    <span class="font-mono text-[10px] text-white/50">{customTo}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="w-14 font-mono text-[9px] uppercase tracking-widest text-white/40">Accent</span>
                    <input type="color" bind:value={customAccent} class="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" />
                    <span class="font-mono text-[10px] text-white/50">{customAccent}</span>
                  </div>
                  <div class="my-1.5 h-px bg-white/[0.06]"></div>
                  <div class="flex items-center gap-2">
                    <span class="w-14 font-mono text-[9px] uppercase tracking-widest text-white/40">Label</span>
                    <input type="color" bind:value={customTextLabel} class="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" />
                    <span class="font-mono text-[10px] text-white/50">{customTextLabel}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="w-14 font-mono text-[9px] uppercase tracking-widest text-white/40">Title</span>
                    <input type="color" bind:value={customTextTitle} class="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" />
                    <span class="font-mono text-[10px] text-white/50">{customTextTitle}</span>
                  </div>
                </div>
              {/if}

              {#if themeMode === 'image' && customBg}
                <div class="relative overflow-hidden rounded-lg" style="aspect-ratio: 3/1;">
                  <img src={customBg} alt="Custom background" class="h-full w-full object-cover" />
                  <button
                    type="button"
                    onclick={() => { customBg = null; themeMode = 'preset'; }}
                    class="absolute right-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white/80 transition hover:bg-black/80"
                  >
                    <Icon name="close-circle" class="h-3 w-3" />
                  </button>
                </div>
              {/if}
            </div>
          </div>
        </section>

        <section class="rounded-[12px] bg-[#151515] px-2 py-1 md:hidden">
          <button
            type="button"
            onclick={() => (openIcon = !openIcon)}
            class="flex w-full items-center justify-between rounded-md px-2 py-2 text-left"
          >
            <span class="flex items-center gap-2">
              <Icon name="gallery" class="h-3.5 w-3.5 text-white/55" />
              <span class="text-[13px] font-medium text-white">Icon</span>
            </span>
            <span class="flex items-center gap-2">
              <span class="font-mono text-[10px] uppercase tracking-widest text-white/40">
                {icon}
              </span>
              <Icon name="arrow-down-chevron"
                class={cn(
                  'h-3.5 w-3.5 text-white/40 transition-transform',
                  !openIcon && '-rotate-90'
                )}
              />
            </span>
          </button>

          <div class="overflow-hidden transition-all duration-200" style={openIcon ? 'max-height: 900px; opacity: 1;' : 'max-height: 0; opacity: 0;'}>
            <div class="space-y-2 px-2 pb-3 pt-1">
              <div class="flex items-center justify-between text-[10px]">
                <button
                  type="button"
                  onclick={() => (favOnly = !favOnly)}
                  class={cn(
                    'inline-flex items-center gap-1 rounded px-1.5 py-1 font-mono uppercase tracking-widest transition',
                    favOnly
                      ? 'bg-rose-500/20 text-rose-200'
                      : 'text-white/55 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <Icon name="heart" class={cn('h-2.5 w-2.5', favOnly && 'fill-current')} />
                  Favorites · {favorites.length}
                </button>
                <span class="font-mono uppercase tracking-widest text-white/30">
                  {iconList.length} shown
                </span>
              </div>

              <div class="rounded-md bg-black/20 p-1.5">
                {#if iconList.length === 0 && favOnly}
                  <p class="px-2 py-6 text-center text-[11px] text-white/40">
                    No favorites yet — tap the heart on any icon.
                  </p>
                {:else if iconList.length === 0 && iconQuery && !iconLoading}
                  <p class="px-2 py-6 text-center text-[11px] text-white/40">
                    No icons match "{iconQuery}".
                  </p>
                {:else}
                  <div class="grid max-h-56 grid-cols-6 gap-1 overflow-y-auto pr-1">
                    {#if iconLoading && iconList.length === 0}
                      {#each Array(24) as _, pi (pi)}
                        <div class="aspect-square animate-pulse rounded-md bg-white/[0.05]" style={`animation-delay: ${pi * 30}ms`}></div>
                      {/each}
                    {/if}
                    {#each iconList as i (i.id + ':' + i.title)}
                      {@const slug = svglSlug(i)}
                      {@const url = svglRoute(i, 'dark')}
                      {@const selected = icon === slug}
                      {@const isFav = favSlugs.has(slug)}
                      <div
                        class={cn(
                          'group relative flex aspect-square items-center justify-center rounded-md bg-white/[0.02] transition hover:bg-white/[0.05]',
                          selected
                            ? 'bg-white/[0.08]'
                            : ''
                        )}
                      >
                        <button
                          type="button"
                          onclick={() => selectIconOnly(i)}
                          ondblclick={() => setIconAndTitle(i)}
                          title={`${i.title} — click to use, double-click to set title too`}
                          class="flex h-full w-full items-center justify-center p-1.5"
                        >
                          <img
                            src={url}
                            alt={i.title}
                            loading="lazy"
                            class="h-5 w-5 object-contain"
                          />
                        </button>
                        <button
                          type="button"
                          onclick={() => toggleFavorite(i)}
                          aria-label={isFav ? 'Unfavorite' : 'Favorite'}
                          class={cn(
                            'absolute -right-0.5 -top-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#222] text-white/80 transition',
                            isFav ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                          )}
                        >
                          <Icon name="heart" class={cn('h-2.5 w-2.5', isFav && 'fill-rose-400 text-rose-400')} />
                        </button>
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>

              <p class="px-1 text-[10px] leading-relaxed text-white/35">
                Click to set the icon · double-click to also use the brand name as title.
              </p>
            </div>
          </div>
        </section>

        <section id="output" class="rounded-[16px] bg-[#151515] px-2 py-1">
          <button
            type="button"
            onclick={() => (openOutput = !openOutput)}
            class="flex w-full items-center justify-between rounded-md px-2 py-2 text-left"
          >
            <span class="flex items-center gap-2">
              <Icon name="code-1" class="h-3.5 w-3.5 text-white/55" />
              <span class="text-[13px] font-medium text-white">Export</span>
            </span>
            <Icon name="arrow-down-chevron"
              class={cn(
                'h-3.5 w-3.5 text-white/40 transition-transform',
                !openOutput && '-rotate-90'
              )}
            />
          </button>
          <div class="overflow-hidden transition-all duration-200" style={openOutput ? 'max-height: 500px; opacity: 1;' : 'max-height: 0; opacity: 0;'}>
            <div class="px-2 pb-4 pt-1">
              <div class="overflow-hidden rounded-lg bg-[#0d0d0d]">
                <div class="flex items-stretch bg-[#080808] p-1">
                  {#each [
                    { id: 'markdown' as const, label: 'Markdown', icon: 'code-1' },
                    { id: 'url' as const, label: 'URL', icon: 'link-2' },
                    { id: 'api' as const, label: 'API', icon: 'global' }
                  ] as t (t.id)}
                    {@const iconName = t.icon}
                    <button
                      type="button"
                      onclick={() => (outputTab = t.id)}
                      class={cn(
                        'inline-flex flex-1 items-center justify-center gap-1.5 rounded-[7px] px-3 py-2 font-mono text-[10px] uppercase tracking-widest transition',
                        outputTab === t.id
                          ? 'bg-[#202020] text-white'
                          : 'text-[#929292] hover:bg-[#171717] hover:text-white'
                      )}
                    >
                      <Icon name={iconName} size={12} />
                      {t.label}
                    </button>
                  {/each}
                </div>
                {#if outputTab === 'markdown'}
                  <div class="min-w-0 overflow-hidden p-3 text-xs leading-relaxed">
                    {#if highlighted}
                      {@html highlighted}
                    {:else}
                      <pre class="whitespace-pre-wrap break-all text-white/70">{markdown}</pre>
                    {/if}
                  </div>
                  <div class="flex items-center justify-end px-3 py-2">
                    <button
                      type="button"
                      onclick={() => copy(markdown, 'Markdown')}
                      class="inline-flex items-center gap-1.5 rounded-[7px] bg-[#202020] px-2.5 py-1.5 text-[10px] font-medium text-[#ccc] transition hover:bg-[#292929] hover:text-white"
                    >
                      <Icon name="copy" class="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                {:else if outputTab === 'url'}
                  <div class="break-all p-3 font-mono text-xs text-white/75">
                    {directUrl}
                  </div>
                  <div class="flex items-center justify-end px-3 py-2">
                    <button
                      type="button"
                      onclick={() => copy(directUrl, 'URL')}
                      class="inline-flex items-center gap-1.5 rounded-[7px] bg-[#202020] px-2.5 py-1.5 text-[10px] font-medium text-[#ccc] transition hover:bg-[#292929] hover:text-white"
                    >
                      <Icon name="copy" class="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                {:else}
                  <div class="break-all p-3 font-mono text-xs text-white/75">
                    {apiUrl}
                  </div>
                  <div class="flex items-center justify-end px-3 py-2">
                    <button
                      type="button"
                      onclick={() => copy(apiUrl, 'API URL')}
                      class="inline-flex items-center gap-1.5 rounded-[7px] bg-[#202020] px-2.5 py-1.5 text-[10px] font-medium text-[#ccc] transition hover:bg-[#292929] hover:text-white"
                    >
                      <Icon name="copy" class="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                {/if}
              </div>
            </div>
          </div>
        </section>
      </div>
    </aside>
  </div>
  </div>
</div>

<style>
  :global(.settings-scroll) {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  :global(.hide-scrollbar) {
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  :global(.hide-scrollbar::-webkit-scrollbar) {
    display: none;
  }
  :global(#presets-panel) { order: 1; }
  :global(#content-panel) { order: 2; }
  :global(#output) { order: 3; }
  :global(pre.shiki) {
    background: transparent !important;
    padding: 0 !important;
    margin: 0 !important;
    white-space: pre-wrap !important;
    overflow-wrap: anywhere;
    word-break: break-word;
    overflow-x: hidden;
  }
  :global(pre.shiki code) {
    white-space: inherit !important;
    overflow-wrap: anywhere;
  }
</style>
