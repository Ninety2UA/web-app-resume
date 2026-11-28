/// <reference types="vitest/config" />
// Tests run through Astro's own Vite config, so a module or an island compiles the way the site build compiles it.
// Unit tests import from src/; built tests (*.built.test.ts) read the prerendered output that `npm run build` writes.
import { getViteConfig } from 'astro/config';

export default getViteConfig({
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
  },
});
