import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` makes a normal static site. `npm run build -- --mode single`
// packs everything into one HTML file that is easy to share.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: { chunkSizeWarningLimit: 5000, outDir: mode === 'single' ? 'dist-single' : 'dist' },
}));
