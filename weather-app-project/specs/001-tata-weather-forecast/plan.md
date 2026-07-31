# Implementation Plan: Tata 7-Day Weather Forecast Page

**Branch**: `001-tata-weather-forecast` | **Date**: 2026-07-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-tata-weather-forecast/spec.md`

## Summary

A single static HTML page that shows the next 7 days of weather for the fixed location Tata,
Hungary, rendered in retro pixel art. Forecast data is fetched directly from the browser against
Open-Meteo's free, key-less, CORS-enabled forecast API; there is no backend, no build step, and
no framework. Weather conditions arrive as WMO codes, are mapped to eight sprite categories, and
each day renders a chunky pixel-art SVG sprite alongside its weekday, date, and Celsius high/low.
A 30-minute `localStorage` cache keeps API calls sparing and supplies the "last updated" stamp.
The deployable artifact is the `public/` directory copied verbatim — exactly what the cheapest
AWS static hosting expects.

## Technical Context

**Language/Version**: HTML5, CSS3, JavaScript ES2022 (native ES modules). Node.js 18+ for the
test runner only — never at runtime.

**Primary Dependencies**: None at runtime. No framework, no bundler, no CSS toolchain, no npm
packages shipped to the browser. Sole external service: the Open-Meteo Forecast API
(`https://api.open-meteo.com/v1/forecast`) — free, no API key, no attribution requirement beyond
a courtesy credit, CORS `access-control-allow-origin: *` (verified 2026-07-31).

**Storage**: `localStorage`, holding one cached forecast payload with a 30-minute TTL. No server
storage, no database, no cookies.

**Testing**: Node's built-in test runner (`node --test`) against the pure logic modules — zero
test dependencies. DOM rendering is verified through the manual scenarios in
[quickstart.md](./quickstart.md).

**Target Platform**: Modern evergreen browsers (Chrome, Firefox, Safari, Edge — last 2 versions)
on desktop and mobile. Served as static files from any object store + CDN.

**Project Type**: Static single-page website (client-side only).

**Performance Goals**: Full 7-day forecast visible within 3 seconds on broadband (SC-002); total
page weight under 150 KB including sprites and font; no layout shift after data arrives.

**Constraints**: Must remain deployable as plain static files with no server runtime
(Constitution II). No horizontal scrolling from 320 px to 1920 px (SC-004, FR-012). Sprites must
render with hard pixel edges at any scale (VS-002). No analytics, trackers, or third-party
requests other than the forecast API.

**Scale/Scope**: One page, one fixed location, 7 days, 8 sprite categories, ~6 small JS modules.
Traffic is expected to be negligible — well inside Open-Meteo's free non-commercial tier
(10,000 calls/day), especially with client-side caching.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Initial | Post-Design |
|-----------|------|---------|-------------|
| I. Minimal Viable First | Is every planned piece needed for the smallest useful slice? | ✅ PASS — scope is exactly US1–US3; no location search, no hourly data, no settings. | ✅ PASS — design added nothing speculative. |
| II. Static-Site, Client-Side | Does the feature run with zero server-side runtime? | ✅ PASS — plain files; forecast fetched browser-side from a CORS-enabled public API. | ✅ PASS — verified the API returns `access-control-allow-origin: *`, so no proxy is required. |
| III. Application Code Only | Does the plan avoid IaC, deploy scripts, and cloud SDKs? | ✅ PASS — no infra artifacts planned. | ✅ PASS — `public/` is merely *shaped* for later static upload; nothing AWS-specific is added. |
| IV. Cost-Conscious by Design | Does it avoid paid compute and call external APIs sparingly? | ✅ PASS — no compute; free key-less API. | ✅ PASS — 30-minute `localStorage` TTL keeps calls to ~2/hour per visitor. |
| V. Simplicity Over Abstraction | Is this the plainest thing that works? | ✅ PASS — no framework, no bundler, no runtime dependencies. | ✅ PASS — chose `node --test` over Vitest/jsdom specifically to keep dependency count at zero. |

**Result: PASS.** No violations; the Complexity Tracking table below is intentionally empty.

Two notes recorded for transparency rather than as violations:

- A `package.json` is introduced solely to declare `"type": "module"` and two scripts (`test`,
  `serve`). It has **no dependencies** and is not shipped to the browser.
- One binary asset (a self-hosted pixel webfont, OFL-licensed) is committed. Self-hosting is
  chosen over a font CDN so the page makes no third-party requests and stays fast and private.

## Project Structure

### Documentation (this feature)

```text
specs/001-tata-weather-forecast/
├── plan.md              # This file
├── research.md          # Phase 0 output — decisions and rationale
├── data-model.md        # Phase 1 output — entities and validation rules
├── quickstart.md        # Phase 1 output — run and validate the feature
├── contracts/
│   ├── open-meteo-forecast.md   # External API contract we depend on
│   └── internal-modules.md      # Internal module boundaries
├── checklists/
│   └── requirements.md  # Spec quality checklist (all passing)
└── tasks.md             # Phase 2 output (/speckit-tasks — NOT created here)
```

### Source Code (repository root)

```text
public/                          # THE deployable artifact — upload this directory as-is
├── index.html                   # The single page; semantic skeleton + inline sprite <symbol> defs
├── styles/
│   ├── reset.css                # Minimal reset
│   ├── theme.css                # Retro palette tokens, pixel font face, dithering utilities
│   └── layout.css               # Responsive 7-day grid, day card, loading/error states
├── scripts/
│   ├── main.js                  # Entry point: orchestrates cache → fetch → render
│   ├── weather-api.js           # Open-Meteo request + response normalization
│   ├── weather-codes.js         # WMO code → sprite category + English label (pure)
│   ├── format.js                # Weekday/date/temperature formatting (pure)
│   ├── cache.js                 # localStorage read/write with 30-minute TTL
│   └── render.js                # DOM construction for forecast, loading, and error states
├── assets/
│   ├── sprites/                 # 8 pixel-art SVGs: clear, partly-cloudy, cloudy, fog,
│   │   └── *.svg                #   rain, snow, thunderstorm, unknown (fallback)
│   └── fonts/
│       └── press-start-2p.woff2 # Self-hosted pixel font (OFL)
└── favicon.svg

tests/
├── weather-codes.test.js        # Every WMO code maps to a category; unknown falls back
├── format.test.js               # Weekday/date/temperature formatting incl. negatives
├── weather-api.test.js          # Response normalization, partial data, malformed payloads
└── cache.test.js                # TTL expiry, corrupt entries, absent storage

package.json                     # "type": "module" + test/serve scripts. Zero dependencies.
README.md                        # What it is, how to run, how to test
```

**Structure Decision**: Single static project. `public/` is both the source and the deployable
output — there is no build step, so what you edit is what gets uploaded. This keeps a future
`aws s3 sync public/ …` trivial without putting any infrastructure concern in this repo
(Constitution III). `tests/` sits outside `public/` so test files are never deployed. The JS is
split into small modules along a single seam: **pure logic** (`weather-codes`, `format`,
`weather-api` normalization) is unit-tested, while **DOM and I/O** (`render`, `cache`, `main`)
stay thin and are covered by the quickstart scenarios.

## Complexity Tracking

> No Constitution Check violations. Nothing to justify.
