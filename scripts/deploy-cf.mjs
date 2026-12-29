import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;

// Backup current config
const defaultConfig = readFileSync(`${ROOT}svelte.config.js`, 'utf-8');
const cfConfig = readFileSync(`${ROOT}svelte.config.cloudflare.js`, 'utf-8');

// Swap to Cloudflare adapter
writeFileSync(`${ROOT}svelte.config.js`, cfConfig);

try {
  console.log('\n--- Building for Cloudflare Pages ---\n');
  execSync('npx vite build', { cwd: ROOT, stdio: 'inherit' });

  console.log('\n--- Deploying to Cloudflare Pages ---\n');
  execSync('npx wrangler pages deploy .svelte-kit/cloudflare', { cwd: ROOT, stdio: 'inherit' });
} finally {
  // Always restore Vercel config
  writeFileSync(`${ROOT}svelte.config.js`, defaultConfig);
}
