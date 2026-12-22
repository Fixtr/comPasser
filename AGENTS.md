# ComPasser Repository Guidelines

This file is the single source of truth for working on ComPasser. Keep `GEMINI.md` and `CLAUDE.md` as thin pointers to this file.

## Product Direction & Roadmap

ComPasser is an anchor-centered AI travel itinerary planner built with Vite, Ionic React, Firebase, Cloudflare Pages, and Capacitor (iOS/Android).

Work progresses in this priority order:
1. **New Brand Design System**: Replace the legacy strict monochrome/flat/radius-0 look with a travel-friendly, colorful brand design system (`src/styles/tokens.css` and updated style contract tests).
2. **Core Flow UX/UI Redesign + Ionic React Migration**: Redesign planner, itinerary, and profile screens using the new design system while migrating UI to React.
3. **AI Itinerary & Place Recommendation Quality**: Continue hardening prompt quality, place verification, and realistic transit routing (in parallel with step 2).
4. **Map, Route Visualization & On-Trip Experience**: Improve map interaction, daily route framing, and live trip-day assistance.
5. **Mobile App (Capacitor) & Offline/PWA**: Polish native iOS/Android feel, offline snapshots, and store readiness.
6. **Sharing, Community & Growth**: Expand trip sharing, public routes, and retention/monetization features.

## Architecture & Module Organization

- **UI Direction (Gradual Ionic React Consolidation)**:
  - The app shell is Ionic React (`ionic-shell.html` + `src/prototype/ionic-shell.jsx`), serving web (Cloudflare Pages) and Capacitor (iOS/Android).
  - Write **new UI** as React components inside Ionic React.
  - Legacy domain UIs in `src/domains/*/ui/` are Web Components; migrate them to React incrementally when redesigning or substantially modifying a screen, rather than doing a big-bang rewrite.
  - Keep Capacitor (iOS/Android) compatibility for all mobile-facing changes.
- **Domain Separation**: Feature code lives in `src/domains/{auth,planner,itinerary,map,profile}/`, split into `services/` (pure logic, mostly `.mjs` for Node tests) and `ui/`. Shared helpers live in `src/utils/`, `src/ui/`, `src/app/`, and `src/styles/`. Backend callables and shared pure validators live in `functions/`.
- **Domain Invariants**: Before changing complex business logic (auth deletion, planner constraints, itinerary fitting/hours, map routing/quotas, offline snapshots), read the relevant `src/domains/<domain>/COMMAND_GUIDE.md`.

## Data Integrity & Security

- Adhere to `docs/Schema.md`. Never arbitrarily break the Anchor Event structure (`isFixed`, `flexible`) or persisted itinerary/recommendation schemas.
- User constraints (start/end locations, times, fixed anchors) always override AI suggestions and are enforced deterministically on the client (`planner-constraints.mjs`) and validated on the server (`functions/planner-request-validation.mjs`).
- Keep AI prompts and the Gemini API key strictly in `functions/` and Firebase Secret Manager. Never ship prompts or secrets to the browser.
- Never commit `.env` files, credentials, or Android signing keys. Automated tests must stay isolated from production Firebase (use stubs or local emulators).

## Design System & Screen Transitions

- **Design Tokens**: Define and consume shared design tokens in `src/styles/tokens.css`. The legacy strict monochrome / `border-radius: 0` / no-shadow rules are **deprecated** in favor of the new travel brand design system. When introducing new tokens or visual styles, update `test/frame-style-contract.test.mjs` and verify `html2canvas-pro` image export still renders cleanly.
- **UI Screen Transitions**:
  - Route/tab transitions are handled centrally by `src/prototype/screen-transition.js` with `IonRouterOutlet animated={false}`. Do not add per-page route animations.
  - In-page stage changes use `useStageTransition(stage)` (React) or `animateScreen(element, true)` (`src/ui/screen-motion.js`) with a stable semantic stage key. Do not remount pages just to replay animation.
  - Respect the shared 220ms motion policy and `prefers-reduced-motion`. Preserve focus (or move focus via `focusHeading` when a route/step drops it), scroll, and input drafts.
- **i18n**: Route all user-facing strings (ko/en) through `src/utils/i18n.js`.

## Coding Style, Workflow & Testing

- Follow surrounding style: 2-space indentation, semicolons, single-quoted JS strings, `kebab-case` filenames, `camelCase` functions/variables, `PascalCase` components/classes.
- **No `blueprint.md` chore**: Do not maintain or update a monolithic `blueprint.md` on every task (legacy history is archived at `docs/history/blueprint-legacy.md`).
- **Lint (Anti-Slop)**: After modifying JS/JSX in `src/`, `functions/`, `scripts/`, or `test/`, run `npm run lint` and fix all errors (including `anti-slop/*`). Do not disable rules or edit `.oxlintrc.json` without asking the user.
- **Testing**: Add regression coverage for behavior changes. Run relevant unit/browser/emulator tests during work, and run `npm run check` before requesting review or deploying. See `docs/TESTING.md` for test isolation details.

## Commands (Node.js 24, JDK 21+)

- `npm ci && npm ci --prefix functions`: install frontend and backend dependencies.
- `npm run dev` / `npm run build` / `npm run preview`: Vite dev server / production bundle (`dist/`) / local preview.
- `npm run lint`: Oxlint with anti-slop rules.
- `npm test`: Node built-in unit and contract tests (`test/*.test.mjs`).
- `npm run test:browser`: Playwright smoke suite (`npm run test:browser:install` on first run).
- `npm run test:ionic` / `npm run test:ionic:pwa`: Ionic screen tests / PWA offline tests (PWA overwrites `dist/`).
- `npm run test:emulator`: Firebase Auth/Firestore emulator and security-rule tests.
- `npm run check`: Full verification pipeline (lint, unit, build, all 3 browser suites, emulator).
- `npm run cap:sync`: Build and sync native Android/iOS projects.
- `npm run deploy:functions`: Deploy Firebase Cloud Functions.

## Commits & PRs

- Use `feat:`, `fix:`, `refactor:`, or `docs:` prefixes with concise imperative descriptions.
- Do not add `Co-Authored-By` or AI-generated attribution lines to commits or pull requests.
