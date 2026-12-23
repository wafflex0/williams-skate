import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Embeds public/assets as base64 so the single file needs no other requests. */
const embedAssets = (): Plugin => ({
  name: 'embed-assets',
  transformIndexHtml: {
    order: 'post',
    handler: () => [{
      tag: 'script', injectTo: 'head',
      children: `window.__ASSETS=${JSON.stringify(Object.fromEntries(readdirSync('public/assets').map((f) => [f, readFileSync(`public/assets/${f}`).toString('base64')])))}`,
    }],
  },
});

// `npm run build` makes a normal static site. `npm run build -- --mode single`
// packs everything into one HTML file that is easy to share.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile(), embedAssets()] : [],
  publicDir: mode === 'single' ? false : 'public',
  build: { chunkSizeWarningLimit: 5000, outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
