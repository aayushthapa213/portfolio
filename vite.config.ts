import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // '/' for Cloudflare; the GitHub Pages preview builds with VITE_BASE=/portfolio/
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  build: {
    manifest: true,
    target: 'es2022',
    sourcemap: false,
  },
});
