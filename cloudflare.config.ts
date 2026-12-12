import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'meshcore-game-arcade',
    compatibilityDate: '2026-12-12',
    observability: { enabled: true, traces: { enabled: true }, redactQueryString: true },
  },
});
