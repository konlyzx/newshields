<script lang="ts">
  import { BADGE_DIMENSIONS } from '$lib/config/badge';
  import { getIcon, isLocalOnly } from '$content/icons';
  import { getTheme, type BadgeTheme } from '$content/themes';
  import { svglFetchSvgCached } from '$lib/utils/svgl';
  import { parseSvg, type ParsedSvg } from '$lib/utils/parse-svg';

  type Props = {
    label: string;
    title: string;
    icon: string;
    theme: string;
    customTheme?: BadgeTheme;
    scale?: number;
    class?: string;
    backgroundImage?: string | null;
  };

  let { label, title, icon, theme, customTheme, scale = 1, class: className, backgroundImage = null }: Props = $props();

  const resolvedTheme = $derived(customTheme ?? getTheme(theme));
  const local = $derived(isLocalOnly(icon));
  const fallback = $derived(getIcon(icon));
  const { width, height, padding, iconSize } = BADGE_DIMENSIONS;
  const iconX = padding;
  const iconY = (height - iconSize) / 2;
  const textX = iconX + iconSize + 28;
  const labelY = height / 2 - 8;
  const titleY = height / 2 + 18;
  const framePath = `M 16 1 H ${width - 16} L ${width - 1} 16 V ${height - 16} L ${width - 16} ${height - 1} H 16 L 1 ${height - 16} V 16 Z`;
  const brandPanelPath = `M 16 1 H 84 L 68 ${height - 1} H 16 L 1 ${height - 16} V 16 Z`;

  function quickHash(input: string): string {
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  const uid = $derived(quickHash(`${label}|${title}|${icon}|${theme}`));

  let remoteIcon = $state<ParsedSvg | null>(null);
  let remoteError = $state(false);

  $effect(() => {
    remoteIcon = null;
    remoteError = false;
    if (local) return;
    const slug = icon;
    const ctrl = new AbortController();
    svglFetchSvgCached(slug, ctrl.signal)
      .then((src) => {
        const parsed = parseSvg(src);
        if (parsed) remoteIcon = parsed;
        else remoteError = true;
      })
      .catch(() => {
        remoteError = true;
      });
    return () => ctrl.abort();
  });
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={width * scale}
  height={height * scale}
  viewBox={`0 0 ${width} ${height}`}
  role="img"
  aria-label={`${label}: ${title}`}
  class={className}
>
  <defs>
    <linearGradient id={`s-${uid}`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color={resolvedTheme.surface.from} />
      <stop offset="100%" stop-color={resolvedTheme.surface.to} />
    </linearGradient>
    {#if backgroundImage}
      <pattern id={`bg-img-${uid}`} x="0" y="0" width="100%" height="100%" patternUnits="userSpaceOnUse" preserveAspectRatio="xMidYMid slice">
        <image href={backgroundImage} x="0" y="0" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" />
      </pattern>
    {/if}
  </defs>

  <path d={framePath} fill={backgroundImage ? `url(#bg-img-${uid})` : `url(#s-${uid})`} />
  <path d={brandPanelPath} fill={resolvedTheme.accent} fill-opacity="0.12" />
  <path d={`M 84 1 L 68 ${height - 1}`} fill="none" stroke={resolvedTheme.accent} stroke-opacity="0.28" stroke-width="1" />
  <path d={framePath} fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1" />
  <rect x={iconX - 4} y={iconY - 4} width={iconSize + 8} height={iconSize + 8} rx="10" fill="#08090d" fill-opacity="0.58" stroke="#ffffff" stroke-opacity="0.08" />

  <g transform={`translate(${iconX} ${iconY})`}>
    {#if icon === 'newshields'}
      <svg width={iconSize} height={iconSize} viewBox="0 0 156 153" fill="none">
        <defs>
          <linearGradient id={`ns-g1-${uid}`} x1="65.176" y1="42.8212" x2="65.176" y2="129.606" gradientUnits="userSpaceOnUse">
            <stop stop-color="#E3E3E3"/>
            <stop offset="1" stop-color="#7D7D7D"/>
          </linearGradient>
          <linearGradient id={`ns-g2-${uid}`} x1="89.824" y1="21.4843" x2="89.824" y2="108.269" gradientUnits="userSpaceOnUse">
            <stop stop-color="#E3E3E3"/>
            <stop offset="1" stop-color="#7D7D7D"/>
          </linearGradient>
        </defs>
        <path d="M105.599 129.606L19.4054 47.8906L24.7527 42.8212L110.947 124.536L105.599 129.606ZM52.2533 129.606L19.4054 98.3439L24.7527 93.2745L57.7279 124.536L52.2533 129.606Z" fill={`url(#ns-g1-${uid})`}/>
        <path d="M49.4007 21.4843L135.595 103.199L130.247 108.269L44.0534 26.5538L49.4007 21.4843ZM102.747 21.4843L135.595 52.746L130.247 57.8155L97.2721 26.5538L102.747 21.4843Z" fill={`url(#ns-g2-${uid})`}/>
      </svg>
    {:else if local || remoteError}
      <svg
        width={iconSize}
        height={iconSize}
        viewBox={fallback.viewBox ?? '0 0 24 24'}
        fill={resolvedTheme.accent}
      >
        <path d={fallback.path} />
      </svg>
    {:else if remoteIcon}
      <svg
        width={iconSize}
        height={iconSize}
        viewBox={remoteIcon.viewBox}
        preserveAspectRatio="xMidYMid meet"
        color={resolvedTheme.accent}
      >
        {@html remoteIcon.inner}
      </svg>
    {:else}
      <rect width={iconSize} height={iconSize} rx="6" fill="rgba(255,255,255,0.06)" />
    {/if}
  </g>

  <text
    x={textX}
    y={labelY}
    fill={resolvedTheme.text.label}
    style="font-family: Inter, system-ui, sans-serif; font-weight: 500; font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase;"
  >
    {label}
  </text>
  <text
    x={textX}
    y={titleY}
    fill={resolvedTheme.text.title}
    style="font-family: Inter, system-ui, sans-serif; font-weight: 700; font-size: 22px; letter-spacing: -0.01em;"
  >
    {title}
  </text>
</svg>
