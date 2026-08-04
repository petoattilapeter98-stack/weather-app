# Phase 0 Research: Tata 7-Day Weather Forecast Page

**Date**: 2026-07-31 | **Plan**: [plan.md](./plan.md)

All open questions were resolved with a documented best guess rather than escalated as
clarifications, per the user's standing preference. Every decision below is reversible and
recorded so it can be overruled cheaply.

---

## R1: Weather data source

**Decision**: Open-Meteo Forecast API — `https://api.open-meteo.com/v1/forecast`, called directly
from the browser.

**Rationale**: It is the only mainstream forecast API that needs **no API key**, which is decisive
here. A static site has nowhere to hide a secret; any keyed provider would force either a
committed key in public JavaScript or a server-side proxy, and a proxy would break Constitution
Principle II (static, client-side) and Principle IV (cheapest hosting). Open-Meteo is free for
non-commercial use up to ~10,000 calls/day, returns exactly the daily fields needed, and accepts
an IANA timezone so day boundaries land in Tata's local time rather than the visitor's.

**Verified live on 2026-07-31**:

- A 7-day daily forecast for Tata returns `HTTP 200` with `weather_code`,
  `temperature_2m_max`, `temperature_2m_min`, and an ISO `time` array.
- CORS headers are permissive: `access-control-allow-origin: *`,
  `access-control-allow-methods: GET, POST, OPTIONS`. Browser-side fetch works with no proxy.

**Alternatives considered**:

| Option | Why rejected |
|--------|--------------|
| OpenWeatherMap | Requires an API key. On a static site the key would be public in the JS bundle and trivially abusable. |
| WeatherAPI.com / Tomorrow.io | Same key problem, plus stricter free-tier limits. |
| Met.no Locationforecast | Free and key-less, but requires a descriptive `User-Agent` header identifying the app — browsers forbid setting `User-Agent` via `fetch`, so it is unusable client-side. |
| Hungarian Met Service (OMSZ) | Authoritative for Hungary, but no documented public JSON API with CORS. |

---

## R2: Coordinates and timezone for Tata

**Decision**: Hardcode `latitude=47.65289`, `longitude=18.31838`, `timezone=Europe/Budapest`.

**Rationale**: The location is fixed (FR-002), so resolving it at runtime would spend a network
round trip on a constant. These values came from Open-Meteo's own geocoding API on 2026-07-31
(GeoNames id `3044083`, Tata, Komárom-Esztergom, Hungary, population 23,217) — using the
provider's own coordinates avoids any mismatch in their grid lookup. Passing
`timezone=Europe/Budapest` makes the API return day buckets aligned to Tata's local calendar,
which satisfies the day-boundary edge case for visitors in other timezones without any
client-side date arithmetic.

**Guard against**: "Tata" is ambiguous — the same query also matches Tata in Morocco and Uganda.
Hardcoding the Hungarian coordinates removes that risk permanently.

---

## R3: Mapping WMO weather codes to sprites

**Decision**: Map the WMO code space onto **eight** sprite categories: `clear`, `partly-cloudy`,
`cloudy`, `fog`, `rain`, `snow`, `thunderstorm`, and `unknown` (the FR-011 fallback).

| WMO codes | Category | English label |
|-----------|----------|---------------|
| 0 | `clear` | Clear sky |
| 1, 2 | `partly-cloudy` | Mainly clear / Partly cloudy |
| 3 | `cloudy` | Overcast |
| 45, 48 | `fog` | Fog |
| 51, 53, 55, 56, 57 | `rain` | Drizzle (freezing drizzle for 56/57) |
| 61, 63, 65, 66, 67, 80, 81, 82 | `rain` | Rain / Rain showers |
| 71, 73, 75, 77, 85, 86 | `snow` | Snow / Snow showers |
| 95, 96, 99 | `thunderstorm` | Thunderstorm |
| anything else | `unknown` | Unknown |

**Rationale**: Eight categories is the smallest set where every sprite is unmistakable at a
glance, which is what SC-003 actually measures. Drawing 20+ near-identical sprites for every WMO
gradation would violate Principle V and make sprites *less* distinguishable, not more — a
"moderate drizzle" sprite versus a "light drizzle" sprite is a distinction nobody can read from
pixel art. The finer gradation is preserved in the **text label**, so no information is lost:
FR-006 is satisfied by the sprite categories, and the label carries the detail.

**Alternatives considered**: One sprite per WMO code (rejected — ~28 assets, indistinguishable,
high effort); four coarse categories (rejected — fog and thunderstorm are visually and
practically distinct enough to deserve their own art).

---

## R4: Pixel-art rendering technique

**Decision**: Hand-authored **SVG sprites drawn on a coarse pixel grid** (`<rect>` blocks on a
16×16 or 24×24 `viewBox`), styled with `image-rendering: pixelated`.

**Rationale**: SVG built from grid-aligned rectangles gives genuinely crisp pixel edges at *any*
display size — the blocks scale as vector geometry, so there is no resolution to outgrow and no
`@2x`/`@3x` asset matrix for high-DPI phones. Each sprite is roughly 1–2 KB of text, compresses
well, is diffable in git, and can be recoloured from CSS custom properties to match the palette.
`image-rendering: pixelated` is set as a belt-and-braces guard so any rasterization step keeps
hard edges (VS-002).

**Alternatives considered**: PNG sprites (rejected — needs multiple DPI variants, binary diffs,
and blurs when upscaled unless carefully handled); CSS `box-shadow` pixel art (rejected —
notoriously unmaintainable, enormous CSS, poor accessibility); an icon font (rejected — a whole
font pipeline for eight glyphs).

---

## R5: Typography

**Decision**: Self-host **Press Start 2P** (SIL Open Font License) for the page title and day
headings; use the system monospace stack (`ui-monospace, SFMono-Regular, Menlo, Consolas,
monospace`) for dates and temperatures.

**Rationale**: VS-004 asks for a pixel or monospace typeface. Press Start 2P nails the 8-bit
identity but is genuinely hard to read at small sizes and has very wide metrics — setting
temperatures in it would fight VS-006 (legibility must not lose to decoration) and SC-004
(no horizontal scrolling at 320 px). Splitting the roles gets the retro identity where it counts
and keeps the data readable. Self-hosting rather than loading from a font CDN means the page
makes zero third-party requests, which is faster, more private, and avoids a dependency that
could disappear.

**Alternatives considered**: Press Start 2P everywhere (rejected — unreadable numbers, overflows
narrow screens); system monospace only (rejected — technically satisfies VS-004 but loses the
pixel-art identity that is the whole point of the design); Silkscreen (a reasonable alternative,
kept in reserve if Press Start 2P proves too wide even for headings).

---

## R6: Caching and the "last updated" stamp

**Decision**: Cache the normalized forecast in `localStorage` under one key with a **30-minute
TTL**, storing the fetch timestamp alongside it. On load: use fresh cache if present, otherwise
fetch. Render the stored timestamp as the FR-013 "last updated" indicator.

**Rationale**: Constitution Principle IV explicitly requires external API calls to be "sparing and
cacheable" — the forecast API is the one recurring cost surface in this architecture. A 30-minute
TTL caps a visitor at ~2 calls per hour while staying far fresher than the 24-hour staleness bound
in SC-006. The cache doubles as the source of the last-updated stamp, so FR-013 costs nothing
extra. Daily forecasts simply do not change faster than half-hourly, so a shorter TTL would buy
no accuracy.

**Failure handling**: A corrupt, unparseable, or schema-mismatched cache entry is discarded and
treated as a cache miss. `localStorage` being unavailable (private browsing, disabled storage) is
caught and degrades to always-fetch — never an error shown to the visitor.

**Alternatives considered**: No cache (rejected — every reload hits the API, working against
Principle IV); `sessionStorage` (rejected — cleared per tab, so it barely reduces calls); a
service worker (rejected — real complexity for an MVP, and offline support is explicitly a
degraded-message case in the spec, not an offline-first requirement).

---

## R7: Testing approach

**Decision**: Node's built-in test runner (`node --test`) over the pure logic modules. **Zero test
dependencies.** DOM behaviour is validated through the manual scenarios in
[quickstart.md](./quickstart.md).

**Rationale**: Principle V pushes hard toward the plainest thing that works. Vitest plus jsdom
would add a dependency tree and a config file to test roughly 150 lines of pure functions. Node
18+ ships a capable test runner, so the code that actually carries risk — WMO mapping, date and
temperature formatting, response normalization against partial or malformed payloads, cache TTL
expiry — is covered with no install step at all. Rendering is kept deliberately thin so that
skipping automated DOM tests costs little; if `render.js` grows real branching later, that is the
moment to reconsider jsdom.

**Alternatives considered**: Vitest + jsdom (rejected for now — dependency cost outweighs the
benefit at this size); Playwright (rejected — heavy for an MVP, and its value would be in
visual regression, which is better served by eyeballing the pixel art); no tests at all (rejected
— the WMO mapping table is exactly the kind of lookup that silently rots).

---

## R8: Local development server

**Decision**: `python3 -m http.server 8000 --directory public` (already present in the dev
container), with `npx serve public` noted as an alternative.

**Rationale**: ES modules require an HTTP origin — opening `index.html` via `file://` triggers CORS
errors on module imports. A zero-install one-liner keeps the barrier to running the site at
nothing, consistent with having no build step.

---

## R9: Forecast model selection

**Added 2026-08-04**, amending R1. R1 chose the *provider*; it did not choose a **model**, which
left the request on Open-Meteo's `best_match` default. That default turned out to be the worst
available option for this location, so the model is now pinned explicitly.

**Decision**: pass `models=gfs_seamless`.

**Rationale**: `best_match` carries a large warm bias overnight at Tata. Measured 2026-08-04
against 36 hourly METAR observations from Budapest Ferihegy (LHBP, 47.437/19.256) — the nearest
station reporting real observations — with each model queried at the station's own coordinates so
the comparison is like-for-like:

| model | overnight bias | overnight abs err | all-hours abs err | `uv_index` |
|-------|---------------|-------------------|-------------------|------------|
| `best_match` (the old default) | **+2.9 °C** | **3.0 °C** | 2.3 °C | available |
| `icon_seamless` | +0.6 °C | 1.3 °C | 1.1 °C | **all null** |
| `ecmwf_ifs025` | +1.6 °C | 1.7 °C | 1.2 °C | **all null** |
| `gfs_seamless` | +1.6 °C | 2.1 °C | 1.7 °C | available |
| `metno_seamless` | +2.2 °C | 2.2 °C | 1.5 °C | available |

`best_match` is the least accurate of the five and its error concentrates overnight, which is
where it was first noticed: on 2026-08-04 it reported 30–31 °C for 00:00–04:00 at Tata while all
seven models Open-Meteo exposes for this location gave 23–30 °C, a value **above every one of its
own candidate models**. At 06:00 it gave 25.2 °C against an observed 19 °C.

**Why not the most accurate model.** `icon_seamless` scores best but returns `uv_index` as null
for every hour, because UV is not model-derived — Open-Meteo sources it separately (CAMS) and only
attaches it to some model responses. Pinning ICON or ECMWF would silently blank the "UV index" row
in both the daily (002 FR-007) and hourly (003 FR-007) detail panels, permanently rendering `–`.
The graceful-degradation rules mean nothing would break; the value would just quietly stop
existing. Trading a documented requirement for 0.8 °C is the wrong trade.

`gfs_seamless` is therefore the best model that still returns **every field the app requests**. It
cuts overnight absolute error by a third versus `best_match` (3.0 → 2.1 °C) and removes the
implausible overnight plateau entirely.

**Confidence and limits**: the sample is 36 hours at one station over two nights. That is enough
to separate `best_match` from the rest — it was the warmest at every single overnight hour — but
**not** enough to rank `gfs_seamless` against `ecmwf_ifs025` or `metno_seamless`, which are within
noise of each other. Do not re-litigate that ordering on this evidence; gather more if it matters.

**Alternatives considered**:

| Option | Why rejected |
|--------|--------------|
| Keep `best_match` | Measurably the least accurate option available, and the reason this feature was reported as buggy. |
| `icon_seamless` / `ecmwf_ifs025` | Most accurate, but return `uv_index` as all-null — a silent regression against 002 FR-007 and 003 FR-007. |
| `models=icon_seamless,gfs_seamless` (read weather from ICON, UV from GFS) | Best accuracy *and* full field coverage in a single request, but Open-Meteo suffixes every array per model (`temperature_2m_icon_seamless`), so the normalizer and all three contracts would need reworking. Real complexity against Principle V for 0.8 °C. Kept in reserve if accuracy ever matters more than simplicity. |
| A second request just for `uv_index` | Doubles the request count against Constitution IV and FR-014, to recover one row. |

---

## Open items deliberately deferred

- **Hungarian translation** — out of scope for this feature per the spec; the copy is structured
  so a future language layer is straightforward.
- **Automated visual regression of sprites** — deferred until the sprite set stabilizes.
- **AWS deployment** — out of scope for this repository by Constitution Principle III. `public/`
  is shaped as a clean upload root so that work is easy when it is opened up.
