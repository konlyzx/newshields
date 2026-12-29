<script lang="ts">
  import icons from './iconsax-icons.json';

  let {
    name,
    size = 16,
    class: className = ''
  }: {
    name: string;
    size?: number;
    class?: string;
  } = $props();

  const iconsByName = icons as Record<string, string>;
  const markup = $derived(
    (iconsByName[name] ?? '')
      .replace('width="24" height="24"', `width="${size}" height="${size}"`)
      .replace('<svg ', `<svg class="${className}" aria-hidden="true" `)
      .replaceAll('white', 'currentColor')
  );
</script>

{@html markup}
