# Tata Weather

A seven-day weather forecast for **Tata, Hungary**, drawn in retro pixel art.
The page opens on what it is doing outside right now — temperature, condition,
feels-like, wind and humidity, stamped with the time that reading was taken, and
a line telling you how that temperature compares with the same hour yesterday,
because "3° colder than at this time yesterday" is a frame of reference you
already have and "14°" is not.
Below that, pick any day to see its detail — feels-like temperatures, rain,
wind, UV, and sunrise/sunset — in a table below the forecast bar. Below that,
an hour-by-hour strip shows how the day unfolds; pick an hour for its full nine
values. The hour you are looking at follows you when you switch days, so
comparing "Saturday at 16:00" with "Sunday at 16:00" is one click per day.

The panel at the top is the only part of the page describing the present rather
than predicting it, and it says so: its values are measurements, everything
below it is forecast, and it will tell you plainly when its reading has stopped
being current rather than letting a cached observation pass for "now".

One static page. No framework, no bundler, no build step, and zero dependencies —
what you edit in `public/` is exactly what gets deployed.

## Run it

```bash
npm run serve
```

Then open <http://localhost:8000>.

That is just `python3 -m http.server 8000 --directory public`; any static file
server works. Do **not** open `public/index.html` via `file://` — ES module
imports are blocked on the `file:` scheme and the page will not boot.

## Test it

```bash
npm test
```

Runs `node --test tests/*.test.js` over the pure logic modules: WMO code mapping, date
and temperature formatting, forecast normalisation against partial and
malformed payloads, and cache expiry. No install step — Node 18+ is all you
need.

## How it works

The browser calls [Open-Meteo](https://open-meteo.com/) directly. That API
needs no key and sends permissive CORS headers, which is what lets this be a
pure static site with no backend and nowhere for a secret to leak. The response
is normalised into exactly seven days, cached in `localStorage` for 30 minutes,
and rendered as pixel-art sprites chosen from the day's WMO weather code.

Each day's detail values, all 168 hourly records, and the current conditions
ride along in that same request, so switching between days or hours costs no
network call at all — the whole week is already in memory by the time the page
has painted. Adding the hourly fields took the response from about 1.5 KB to
about 11 KB; the current block added a further 468 bytes. The request count has
been one throughout.

The current reading is quantised by the source to 15-minute steps, so it is
already up to a quarter of an hour old when it arrives, before the 30-minute
cache adds anything. That is why the panel states the observation's own
timestamp rather than the time the page loaded, and why the "no longer current"
notice fires at 30 minutes rather than sooner — below that, it would be
describing perfectly ordinary data.

```text
public/                 the deployable artifact — upload this directory as-is
├── index.html          the page, plus the ten sprites as inline <symbol> defs
├── styles/             reset, retro theme (palette + pixel font), layout
├── scripts/
│   ├── weather-codes.js  WMO code -> sprite category + label   (pure)
│   ├── format.js         date / temperature / wind / time strings  (pure)
│   ├── selection.js      which day is selected, incl. rollover   (pure)
│   ├── hours.js          which hour is chosen, incl. carry-over  (pure)
│   ├── current.js        observation age, staleness, night sprite  (pure)
│   ├── weather-api.js    fetch + normalise the forecast
│   ├── cache.js          localStorage with a 30-minute TTL
│   ├── render.js         DOM for the loading / ready / error states
│   └── main.js           orchestration
└── assets/             pixel font (OFL) and favicon

tests/                  node --test over the pure modules
```

The split that matters: **pure modules** (`weather-codes`, `format`, `hours`,
`selection`, `current`, and `normalizeForecast`) hold all the logic worth testing
and touch neither the DOM nor the network, so they run under plain `node --test`
with no DOM shim. The impure modules stay deliberately thin.

Two of the ten sprites are night variants, used only by the current-conditions
panel and only for a clear or partly-cloudy sky. Rain, snow, fog, overcast and
thunder look the same after dark; a sun at 22:00 does not, and the panel renders
its sprite large enough that it would be the one place you noticed.

## Specification

Design documents live in `specs/`, one directory per feature — the spec, the
implementation plan, research decisions with rejected alternatives, the data
model, the API and module contracts, and a quickstart of validation scenarios.

- [`001-tata-weather-forecast/`](specs/001-tata-weather-forecast/) — the
  seven-day pixel-art page
- [`002-daily-forecast-detail/`](specs/002-daily-forecast-detail/) — the
  selected-day detail table
- [`003-hourly-forecast-detail/`](specs/003-hourly-forecast-detail/) — the
  hour-by-hour strip and chosen-hour panel
- [`004-current-conditions-panel/`](specs/004-current-conditions-panel/) — the
  "right now" panel and its freshness disclosure
- [`005-yesterday-comparison/`](specs/005-yesterday-comparison/) — the
  "compared to yesterday" line, and the seven-day window it must not move

Project principles are in
[`.specify/memory/constitution.md`](.specify/memory/constitution.md). The load-bearing
ones: stay static and client-side, keep it cheap to host, prefer the plainest
thing that works, and keep cloud infrastructure out of this repository.

## Credits

Weather data by [Open-Meteo](https://open-meteo.com/) (free for
non-commercial use). Typeface is
[Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) by CodeMan38,
self-hosted under the SIL Open Font License — see
[`public/assets/fonts/OFL.txt`](public/assets/fonts/OFL.txt).

