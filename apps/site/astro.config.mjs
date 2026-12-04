import { defineConfig } from 'astro/config';
import solid from '@astrojs/solid-js';

const base = process.env.BASE_PATH || '/';

export default defineConfig({
  site: process.env.SITE_URL || 'https://example.com',
  base,
  integrations: [solid()],
  vite: {
    // Pin the tsconfig so rolldown does not discover one per file. Discovery
    // walks up to the workspace root tsconfig, which extends the generated,
    // gitignored `apps/harness/.nsh/tsconfig.json`; a fresh Pages checkout has
    // none, so the build fails to load it (withastro/astro#18404).
    tsconfig: 'tsconfig.json',
  },
});
