import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * drei's glTF loader carries a CDN address for the Draco decoder, even when Draco is off (as it is here).
 * Nothing may come from a CDN, so the address is removed from the build. `npm run size` checks.
 */
const noDracoCdn: Plugin = {
  name: 'no-draco-cdn',
  transform(code, id) {
    if (!id.includes('@react-three/drei') && !id.includes('@react-three_drei')) return null;
    if (!code.includes('https://www.gstatic.com/')) return null;
    return { code: code.replace(/https:\/\/www\.gstatic\.com\/[^'"`]*/g, '/draco-not-bundled/'), map: null };
  },
};

export default defineConfig({
  // '/' for Cloudflare; the GitHub Pages preview builds with VITE_BASE=/portfolio/
  base: process.env.VITE_BASE ?? '/',
  plugins: [noDracoCdn, react(), tailwindcss()],
  build: {
    manifest: true,
    target: 'es2022',
    sourcemap: false,
  },
});
