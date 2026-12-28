# Notes for coding agents

- Read ARCHITECTURE.md first. Current state and open work: PROJECT_STATUS.md.
- `npm run check` must pass. After UI changes also run `npm run build && npm run test:e2e`, and `node tools/review.mjs <folder>` against a running app, then look at the screenshots.
- Next.js 16: `proxy.ts` instead of middleware, and `params`, `searchParams` and `cookies()` are async. Guides are in `node_modules/next/dist/docs`.
- TypeScript stays at 6.0 and ESLint at 9 until `eslint-config-next` supports newer versions.
- The product name lives in `packages/core/src/product.ts`.
- Controls never handle missing data. The engine does.
- Request code reaches tenant data only through `requireTenant().run`. Adding a file that calls `getDb()` breaks a test on purpose.
- The Graph client is GET only. Scripts are generated, never run.
- Demo and live must not mix. Only `server/demo.ts` imports `@guardian/demo`.
- No `lineHeight` in `pdf.tsx`.
- Copy: short, plain English, no em dashes, no exclamation marks. "Licence" as a noun.
- Never commit secrets or data from a real tenant. Do not push, publish or deploy without approval.
- Licence: Apache-2.0. New dependencies must be compatible with it.
