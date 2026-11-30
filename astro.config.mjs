// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://afcleiria.pt',
  trailingSlash: 'ignore',
  // Gera agenda.html em vez de agenda/index.html: o Cloudflare serve /agenda sem redirecionar.
  build: { format: 'file' },
  i18n: {
    defaultLocale: 'pt',
    locales: ['pt', 'en'],
    routing: { prefixDefaultLocale: false },
  },
  integrations: [
    sitemap({
      i18n: { defaultLocale: 'pt', locales: { pt: 'pt-PT', en: 'en' } },
    }),
  ],
});
