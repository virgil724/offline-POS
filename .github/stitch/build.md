Offline-first retail POS: React + TypeScript + Vite PWA, SQLite in a Web Worker, deployed to Cloudflare Workers.

- Dependencies are already installed (`npm ci`).
- Build: `npm run build` (runs `tsc -b` then `vite build`). It must pass.
- Lint: `npx eslint .`. main is not lint-clean yet. Do not add new lint errors, and do not fix unrelated existing ones.
- Unit tests: Vitest. `npm test` runs `vitest run`. If `vitest` is not in package.json yet, add it: `npm install -D vitest`, a `"test": "vitest run"` script, and tests next to the code as `src/**/*.test.ts`. Keep the default Node environment unless a test truly needs the DOM.
- New or changed logic that can run outside the browser (pricing, totals, inventory, sync and queue rules, parsers) needs Vitest tests. Test pure functions; fake the worker, SQLite and network boundaries instead of spinning them up.
- The merge gate is the build, no new lint errors, and `npm test` (when a test script exists).
- Do not run `npm run deploy` or `wrangler`.
