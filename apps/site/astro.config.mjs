import { defineConfig } from 'astro/config';
import solid from '@astrojs/solid-js';

const base = process.env.BASE_PATH || '/';

export default defineConfig({
  site: process.env.SITE_URL || 'https://example.com',
  base,
  integrations: [solid()],
});
