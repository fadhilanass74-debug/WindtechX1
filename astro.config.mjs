import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://windtech.cm',
  trailingSlash: 'ignore',

  // Les pages sont pre-generees en HTML. Seules les routes qui declarent
  // `prerender = false` (les endpoints /api) tournent cote serveur : c'est la
  // que vit la cle API, hors de portee du navigateur.
  output: 'static',
  adapter: vercel(),

  integrations: [sitemap({ filter: (p) => !p.includes('/api/') })],
  vite: { plugins: [tailwindcss()] },
});
