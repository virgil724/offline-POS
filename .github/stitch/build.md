Offline-first retail POS: React + TypeScript + Vite PWA, SQLite in a Web Worker, deployed to Cloudflare Workers.

- Dependencies are already installed (`npm ci`).
- Build: `npm run build` (runs `tsc -b` then `vite build`). It must pass.
- Lint: `npx eslint .`. main is not lint-clean yet. Do not add new lint errors, and do not fix unrelated existing ones.
- There is no unit-test suite. If you add logic that is easy to unit-test, keep the test small and self-contained, and do not add a test framework just for it.
- Do not run `npm run deploy` or `wrangler`.
