# Monorepo Split (apps/tools + apps/studio) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (no subagent tool available; inline execution). Steps use checkbox syntax.

**Goal:** Convert the single `pdf-saas` Next.js app into an npm-workspaces monorepo with two independently deployable Next.js apps (PDF tools + Research studio) and shared packages, keeping Clerk auth working in both and losing no route.

**Architecture:** npm workspaces at root (`apps/*`, `packages/*`). Apps import shared TS sources via package names (`@wiserfiles/shared`, `@wiserfiles/ui`), compiled by `transpilePackages` in each app's `next.config.ts`. Tailwind v4 content includes `../../packages/*/src/**/*.{ts,tsx}` via `@source` directives. One root lockfile; Docker builds a selected workspace via `ARG APP`.

**Tech Stack:** Next.js 16 (App Router), React 19, TS 5, Tailwind v4, Clerk, vitest, Playwright, npm workspaces.

**Spec:** firstmate launch brief (this task) + `AGENTS.md` + `docs/design-plan.md`.

## Global Constraints

- Both apps: `@clerk/nextjs` dependency, `ClerkProvider` in layout, `proxy.ts` with `clerkMiddleware`; never break auth.
- No route/page/API dropped; full inventory maps 1:1 into one app.
- No cross-app imports (tools ⇄ studio); anything used by both lives in `packages/*`.
- `npm run build|test|typecheck|lint` pass at root (workspace runners) and per app.
- All `lib/*.test.ts` / `app/api/**/route.test.ts` move with their subject; none deleted.
- Deploy scripts keep current conventions (compose + deploy.sh/release.sh/ship.sh), adapted for two images.

## Review Focus

- Clerk sign-in/sign-up must complete on both apps (tools layout `afterSignOutUrl` must not point at a studio-only route; studio keeps `/research-studio`).
- Internal `Link href="/research-studio"` etc. inside tools-owned files must become cross-app anchors; internal `href="/tools/..."` in studio-owned files likewise.
- `transpilePackages` must include both shared packages in BOTH apps or production build fails on TS sources in node_modules.
- Tailwind must scan `packages/*/src` in both apps or shared-component classes get purged.
- db-backed studio tests (db-migrations, routes with `vi.mock("@/lib/db")`) must run with the app-local `@` alias so mocks resolve.

## Rulings (deviations from brief, ledgered)

1. `smart-intake` API → **studio**: it imports `ai-quota` → `db` (studio infra); brief's escape hatch "unless imports prove otherwise" fires. Tools workbench degrades gracefully (catch → `setSmartIntake(null)`).
2. `tools.ts` (+test), `seo-landing-pages.ts`, `workflow-recipes.ts` → **packages/shared**: pure data imported by both apps (`history`/`online` in studio; home/workbench/sitemap in tools). Sharing avoids duplicate registries.
3. `transforms/` (rasterize, helpers, pdf-lib, text-extract) → **packages/shared** (whole module): `rasterize` used by studio (`renderPdfFirstPagePreview`); `pdf-lib` imports `rasterize`; keep module intact.
4. `run-report.ts` → **tools** (only `tool-workbench` imports it — brief's ambiguity resolved by imports).
5. `exec-sandbox.ts` → **studio** (only `run-figure` route imports it).
6. `command-palette.tsx`, `pdf-preview.tsx` → **studio** (only `research-studio` imports them).
7. `share-button.tsx` → **tools** (only `tool-workbench` imports it).
8. `toast.tsx`, `offline-indicator.tsx`, `theme-toggle.tsx`, `footer-share-link.tsx` → **packages/ui**: used by both apps' layouts/chrome.
9. `site-header.tsx`, `account-controls.tsx`, `site-footer.tsx` → **per-app variants**: nav links differ per domain; cross-app links use `NEXT_PUBLIC_STUDIO_URL` / `NEXT_PUBLIC_TOOLS_URL` (default `https://pdf.idealsoftwaresolutions.com` = original domain).
10. `sitemap.ts` split per app (tools lists `/`, `/faq`, `/privacy`, `/terms`, `/tools/*`; studio lists `/research-studio`, `/online/*`). `robots.ts` copied per app with app-appropriate sitemap.
11. `github*`, `run-report`→tools per #4, `marketing-snippets` → **studio** (dashboard calls it) — brief defaults confirmed.
12. Tools layout omits `AnalyticsTracker` (analytics API lives in studio); studio layout keeps it. Ledgered: analytics of tools-domain pages stops — inherent to the partition; the brief assigns analytics to studio.

---

### Task 1: Workspace scaffolding

**Files:**
- Create: root `package.json` (rewrite), `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/ui/package.json`, `packages/ui/tsconfig.json`

**Interfaces:**
- Produces: package names `@wiserfiles/tools`, `@wiserfiles/studio`, `@wiserfiles/shared`, `@wiserfiles/ui`. Shared/ui package.json `exports` map: `{ ".": "./src/index.ts", "./*": "./src/*" }`.

- [ ] Rewrite root `package.json`: `"workspaces": ["apps/*", "packages/*"]`, private, scripts `dev`/`dev:tools`/`dev:studio`/`build`/`start`/`lint`/`test`/`typecheck` (aggregate via `-ws`), root devDeps: `typescript`, `eslint`, `eslint-config-next`, `vitest`, `@playwright/test`, `@clerk/testing`, `@napi-rs/canvas`, `@types/*` (node/react/react-dom).
- [ ] Create `packages/shared` + `packages/ui` package.json/tsconfig (strict, `moduleResolution: "bundler"`, jsx react-jsx for ui).
- [ ] `npm install` at root succeeds (workspaces symlinked).
- [ ] Commit: `chore: scaffold npm-workspaces monorepo root + package skeletons`

### Task 2: packages/shared content

**Files:**
- Move from `lib/`: `utils.ts`, `crypto.ts`, `rate-limit.ts`, `file-persistence.ts`, `file-icons.ts`, `async-status.ts`, `typo-js.d.ts`, `tools.ts`, `tools.test.ts`, `seo-landing-pages.ts`, `workflow-recipes.ts`, `transforms/` (4 files).
- Create: `packages/shared/src/index.ts`, `packages/shared/vitest.config.ts`.

- [ ] `git mv` files into `packages/shared/src/`, keep `transforms/` subdir.
- [ ] Fix internal imports: `./tools` relative stays; `@/lib/...` → relative or `@wiserfiles/shared/...`; transforms' `./helpers` etc. unchanged.
- [ ] `tools.test.ts` passes via `npx vitest run` in the package (alias-free relative imports).
- [ ] Commit: `feat(shared): move shared lib + transforms into packages/shared`

### Task 3: packages/ui content

**Files:**
- Move from `components/ui/`: badge, button, card, dialog, input, label.
- Move from `app/components/`: `toast.tsx`, `offline-indicator.tsx`, `theme-toggle.tsx`, `footer-share-link.tsx` (theme-toggle from `app/theme-toggle.tsx`).
- Create: `packages/ui/src/index.ts`.

- [ ] Move files; fix imports: `cn` from `@/lib/utils` → `@wiserfiles/shared/utils`; `./toast` stays relative; `@/app/components/toast` → local.
- [ ] Packages compile under `tsc --noEmit` (ui tsconfig includes src).
- [ ] Commit: `feat(ui): move shadcn primitives + shared chrome components into packages/ui`

### Task 4: apps/tools skeleton + full content

**Files:**
- Create: `apps/tools/package.json`, `tsconfig.json`, `next.config.ts` (`transpilePackages: ["@wiserfiles/shared","@wiserfiles/ui"]`), `postcss.config.mjs`, `proxy.ts`, `vitest.config.ts` (alias `@` → `./`), `next-env.d.ts`.
- Move: `app/about|docs|faq|privacy|terms|tools/[slug]|page.tsx|layout.tsx|loading.tsx|opengraph-image.tsx|robots.ts|sitemap.ts|manifest.ts|icon.svg` → `apps/tools/app/`.
- Move components: `tool-icon`, `mobile-tool-nav`, `tool-nav-search`, `upload-demo`, `project-session-cta`, `faq-content`, `share-button`; write tools variants of `site-header`, `account-controls`, `site-footer`; add `app/studio-links.ts` (cross-app href helper).
- Move lib: `ocr.ts`, `tool-faqs.ts`, `tool-intent-search.ts`, `workflow-pipeline.ts`, `document-preflight.ts`, `run-report.ts`.
- Move API: `ocr-pdf`(+fixtures/test), `office-to-pdf`, `pdf-to-excel`, `pdf-to-pdfa`, `pdf-to-powerpoint`, `pdf-to-word`(+test), `redact-pdf`, `repair-pdf`, `unlock-pdf`(+test), `citation-lookup`, `export-document`.
- Copy: `globals.css` (+ `@source` directives for packages), `public/` common assets + `sample.pdf`, `sw.js` (bump CACHE_NAME), `scripts/` tools subset (pdf2word*, pdf2excel, pdf2powerpoint, redact-pdf, log-binary-versions) — scripts stay at root; Dockerfile copies subsets.

- [ ] Move files with `git mv`; write tools layout (ClerkProvider `afterSignOutUrl="/"`, ToastContainer, OfflineIndicator, tools SiteHeader, MobileToolNav, tools SiteFooter, sw registration, fonts).
- [ ] Fix imports: `@/components/ui/*` → `@wiserfiles/ui/*`; shared libs → `@wiserfiles/shared/*`; `@/lib/transforms/*` → `@wiserfiles/shared/transforms/*`; `@/lib/tools` etc. → `@wiserfiles/shared/tools`; `@/app/components/*` → `@/components/*` (move under `apps/tools/components/` for tool-specific components) or `@/app/components/...` rewritten as `@/components/...`.
- [ ] Replace internal `href="/research-studio"` / `/history` / `/join` / `/contest` / `/online` / `/dashboard` Links in tools-owned files with `studioHref(...)` plain anchors.
- [ ] `npx tsc --noEmit` + `next build` in apps/tools pass; vitest tools tests pass (ocr-pdf, pdf-to-word, unlock-pdf).
- [ ] Commit: `feat(tools): move PDF tools app into apps/tools`

### Task 5: apps/studio skeleton + full content

**Files:**
- Create: same config set as tools + `proxy.ts` (original redirect logic; PUBLIC_PATHS: `/research-studio`, `/history`, `/online/`, `/join`; `/` → redirect `/research-studio` guarded by `hasClerkQueryParams`).
- Move: `app/research-studio|course|dashboard|history|join|contest|online` → `apps/studio/app/`; `app/dashboard/layout.tsx`, `app/research-studio/layout.tsx`; write studio root `layout.tsx` (ClerkProvider `afterSignOutUrl="/research-studio"`, AnalyticsTracker, ToastContainer, OfflineIndicator, studio SiteHeader, studio SiteFooter, sw, fonts); studio `robots.ts`, `sitemap.ts`, `manifest.ts`, `icon.svg`, `opengraph-image.tsx`.
- Move components: analytics, analytics-client, command-palette, pdf-preview, course-dashboard, course-groups-panel, course-materials-panel, course-panel, course-starter-projects-panel, latex-editor, learn-studio, studio-account, studio-hero-cards; write studio variants of site-header/account-controls/site-footer; `app/tools-links.ts`.
- Move lib: everything else incl. `db.ts` (+`db-migrations.test.ts`), `exec-sandbox.ts`, `clerk-query-params.ts`(+test), `ai-quota.ts`.
- Move API: all remaining routes incl. `smart-intake`, `marketing-snippets`, `health`, `assessment-windows`(+test), `student-marks-visibility`(+test), `github*`.
- Move `tests/regression/latex-figure-integrity.test.ts` → `apps/studio/tests/`.
- Copy `globals.css` (+`@source`), public common assets + `dictionaries/`, `vscode-icons/`, `marketing/`, studio `sw.js` (bump CACHE_NAME), `vendor/doctest` stays at root (Dockerfile copies).

- [ ] Move files; fix imports: ui → `@wiserfiles/ui/*`; shared → `@wiserfiles/shared/*`; `../components/*` → `@/components/*` where files moved to `apps/studio/components/`; `@/app/components/*` likewise.
- [ ] Replace internal `href="/tools/..."`, `/docs`, `/faq`, etc. in studio-owned files with `toolsHref(...)` anchors.
- [ ] `npx tsc --noEmit` + `next build` in apps/studio pass; studio vitest tests pass (needs Postgres for db-migrations; all route tests with `vi.mock("@/lib/...")` resolve via app-local alias).
- [ ] Commit: `feat(studio): move research studio app into apps/studio`

### Task 6: Root cleanup + verification plumbing

**Files:**
- Delete: root `app/`, `components/`, `lib/`, `next.config.ts`, `proxy.ts`, `postcss.config.mjs`, `vitest.config.ts`, `tsconfig.json`, `next-env.d.ts`, `public/` (moved into apps).
- Modify: `eslint.config.mjs` (ignore `**/.next/**`), `playwright.config.ts` (`PLAYWRIGHT_APP` env → webServer command `npm run dev -w @wiserfiles/<app>`), `.github/workflows/ci.yml` (per-workspace typecheck/lint/build; `npm test` at root; `PLAYWRIGHT_APP=tools` for redact job).

- [ ] Remove moved files; keep `tests/`, `scripts/`, `vendor/`, `components.json`, `docs/`.
- [ ] `npm run typecheck`, `npm run lint`, `npm run test` pass at root; `npx playwright test tests/redact-pixel.spec.ts` runs (skips without Clerk secrets).
- [ ] Commit: `chore: root cleanup, per-app vitest/playwright/CI plumbing`

### Task 7: Deploy/build scripts for two images

**Files:**
- Modify: `Dockerfile` (`ARG APP=tools`; per-app apt/pip sets; build `-w @wiserfiles/$APP`; runner copies `apps/$APP/.next` + public + workspace package.jsons), `docker-compose.yml` (services: db, tools (container_name `pdf-saas`, :3000), web=studio (:3001), sandbox; `STUDIO_IMAGE`/`TOOLS_IMAGE`), `deploy.sh` (registry mode pulls both images), `release.sh` (`TOOLS_IMAGE_REPO` + `STUDIO_IMAGE_REPO`, builds/pushes both), `ship.sh` (upsert both image vars), `env.compose.example`, `.dockerignore` (add `apps/*/node_modules`).

- [ ] Adapt scripts preserving current git/registry deploy conventions; tools service keeps the original container name/port so nginx-proxy routing is untouched.
- [ ] Commit: `chore(deploy): two-image Docker/compose/deploy/release/ship`

### Task 8: Docs + memory

**Files:** `README.md` (monorepo layout + per-app commands), `AGENTS.md` (structure rewrite + rulings), run `fm-ensure-agents-md.sh .`.

- [ ] Update docs; keep `## Maintaining this file` bar.
- [ ] Commit: `docs: monorepo structure + deploy notes`

### Task 9: Final verification + PR

- [ ] `npm install && npm run build && npm run typecheck && npm run test && npm run lint` all pass at root.
- [ ] `next build` passes in both apps (production, CI-style env).
- [ ] Full route inventory mapped (git mv history = proof; no deletions beyond moved files).
- [ ] Push `fm/pdf-split-apps`, open PR via gh-axi, append `done: PR {url}` to status file.
